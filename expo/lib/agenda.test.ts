import { describe, expect, it } from "bun:test";

import { dayMarks, durationLabel, isOverdue, mailLink, matchSummary, monthRange, nextQuarter, whatsappLink } from "./agenda";

describe("calendar și activități", () => {
  it("o activitate planificată a cărei oră a trecut este restanță; cele finalizate sau anulate nu", () => {
    const now = new Date("2026-12-21T10:00:00Z");
    expect(isOverdue({ status: "planned", at: "2026-12-21T09:59:00.000Z" }, now)).toBe(true);
    expect(isOverdue({ status: "planned", at: "2026-12-21T10:01:00.000Z" }, now)).toBe(false);
    expect(isOverdue({ status: "done", at: "2026-12-20T09:00:00.000Z" }, now)).toBe(false);
    expect(isOverdue({ status: "cancelled", at: "2026-12-20T09:00:00.000Z" }, now)).toBe(false);
  });

  it("zilele din calendar arată câte activități au, fără cele anulate", () => {
    const at = new Date(2026, 11, 21, 10).toISOString();
    const marks = dayMarks([{ at, status: "planned" }, { at, status: "done" }, { at, status: "cancelled" }, { at: new Date(2026, 11, 22, 9).toISOString(), status: "planned" }]);
    expect(marks["2026-12-21"]).toEqual({ level: 2, label: "2 activități" });
    expect(marks["2026-12-22"]).toEqual({ level: 1, label: "o activitate" });
    expect(dayMarks([{ at, status: "cancelled" }])).toEqual({});
  });

  it("luna începe în prima zi și se termină în prima zi a lunii următoare", () => {
    const { from, to } = monthRange(2026, 11);
    expect(new Date(from).getDate()).toBe(1);
    expect(new Date(to).getMonth()).toBe(0);
    expect(new Date(to).getFullYear()).toBe(2027);
  });

  it("o activitate nouă pornește la următorul sfert de oră", () => {
    expect(nextQuarter(new Date(2026, 11, 21, 9, 40, 12)).getMinutes()).toBe(45);
    const top = nextQuarter(new Date(2026, 11, 21, 9, 52));
    expect([top.getHours(), top.getMinutes()]).toEqual([10, 0]);
  });

  it("durata se citește în minute și ore", () => {
    expect(durationLabel(30)).toBe("30 min");
    expect(durationLabel(60)).toBe("1 h");
    expect(durationLabel(90)).toBe("1 h 30 min");
  });
});

describe("potriviri", () => {
  it("mesajul pleacă pe WhatsApp cu numărul în format internațional, ca pe site", () => {
    expect(whatsappLink("0722 123 456", "Bună ziua")).toBe("https://wa.me/40722123456?text=Bun%C4%83%20ziua");
    expect(whatsappLink("0040722123456", "a")).toBe("https://wa.me/40722123456?text=a");
    expect(whatsappLink("123", "a")).toBeNull();
    expect(whatsappLink(null, "a")).toBeNull();
  });

  it("emailul se deschide doar pentru o adresă", () => {
    expect(mailLink("ana@exemplu.ro", "Ofertă", "Bună")).toBe("mailto:ana%40exemplu.ro?subject=Ofert%C4%83&body=Bun%C4%83");
    expect(mailLink("fara-adresa", "a", "b")).toBeNull();
  });

  it("explică ce se potrivește și ce lipsește", () => {
    expect(matchSummary(["Buget", "Zonă"], ["Număr camere"])).toBe("Îndeplinite: Buget, Zonă. Lipsă: Număr camere.");
    expect(matchSummary([], [])).toBe("");
  });
});
