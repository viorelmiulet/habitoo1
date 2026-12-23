import { expect, test } from "bun:test";

import { daySummary, greeting, HOME_SHORTCUTS, newLeadsLabel, newMatchesLabel, unreadChatsLabel, waitingRows } from "./home";
import { TABS } from "./tabs";

const at = (hour: number, minute: number) => new Date(2026, 11, 23, hour, minute);

test("the greeting follows the hour", () => {
  expect(greeting(at(5, 0), "Andrei")).toBe("Bună dimineața, Andrei");
  expect(greeting(at(11, 59), "Andrei")).toBe("Bună dimineața, Andrei");
  expect(greeting(at(12, 0), "Andrei")).toBe("Bună ziua, Andrei");
  expect(greeting(at(17, 59), "Andrei")).toBe("Bună ziua, Andrei");
  expect(greeting(at(18, 0), "Andrei")).toBe("Bună seara, Andrei");
  expect(greeting(at(4, 59), "Andrei")).toBe("Bună seara, Andrei");
});

test("without a name the greeting has no comma and no name", () => {
  expect(greeting(at(9, 0))).toBe("Bună dimineața");
  expect(greeting(at(9, 0), null)).toBe("Bună dimineața");
  expect(greeting(at(13, 0), "")).toBe("Bună ziua");
  expect(greeting(at(20, 0), "   ")).toBe("Bună seara");
});

test("only the first name is used", () => {
  expect(greeting(at(9, 0), "Ana Maria Exemplu")).toBe("Bună dimineața, Ana");
  expect(greeting(at(13, 0), "  Ana   Exemplu ")).toBe("Bună ziua, Ana");
});

test("the shortcuts are Habi, WhatsApp, Calendar, in this order", () => {
  expect(HOME_SHORTCUTS.map((s) => s.label)).toEqual(["Habi", "WhatsApp", "Calendar"]);
  expect(HOME_SHORTCUTS.map((s) => s.pathname)).toEqual(["/habi", "/whatsapp", "/calendar"]);
  expect(HOME_SHORTCUTS[0]?.params).toEqual({ home: "1" });
  expect(HOME_SHORTCUTS.filter((s) => s.badge).map((s) => s.label)).toEqual(["WhatsApp"]);
  for (const s of HOME_SHORTCUTS) expect(s.icon.length).toBeGreaterThan(0);
});

test("the first tab is Acasă, with a house; Proprietăți has a building", () => {
  expect(TABS[0].name).toBe("index");
  expect(TABS[0].title).toBe("Acasă");
  expect(TABS[0].sf.default).toBe("house");
  expect(TABS[0].md).toBe("home");
  expect(TABS[0].web).toBe("home");
  expect(TABS[1].title).toBe("Proprietăți");
  expect(TABS[1].sf.default).toBe("building.2");
  expect(TABS[1].md).toBe("apartment");
  expect(TABS[1].web).toBe("apartment");
});

test("the sentence about the day, in its four cases", () => {
  expect(daySummary(3, "11:30")).toBe("Ai 3 lead-uri noi și o vizionare la 11:30.");
  expect(daySummary(3, null)).toBe("Ai 3 lead-uri noi.");
  expect(daySummary(0, "11:30")).toBe("Ai o vizionare la 11:30.");
  expect(daySummary(0, null)).toBe("Nu ai nimic urgent acum.");
  expect(daySummary(1, "09:05")).toBe("Ai un lead nou și o vizionare la 09:05.");
  expect(daySummary(20, null)).toBe("Ai 20 de lead-uri noi.");
});

test("numbers follow the Romanian rule", () => {
  const forms = (label: (n: number) => string) => [1, 2, 19, 20, 21, 100, 101, 119, 120].map(label);
  expect(forms(newLeadsLabel)).toEqual([
    "un lead nou", "2 lead-uri noi", "19 lead-uri noi", "20 de lead-uri noi", "21 de lead-uri noi",
    "100 de lead-uri noi", "101 lead-uri noi", "119 lead-uri noi", "120 de lead-uri noi",
  ]);
  expect(forms(newMatchesLabel)).toEqual([
    "o potrivire nouă", "2 potriviri noi", "19 potriviri noi", "20 de potriviri noi", "21 de potriviri noi",
    "100 de potriviri noi", "101 potriviri noi", "119 potriviri noi", "120 de potriviri noi",
  ]);
  expect(forms(unreadChatsLabel)).toEqual([
    "o conversație necitită", "2 conversații necitite", "19 conversații necitite", "20 de conversații necitite", "21 de conversații necitite",
    "100 de conversații necitite", "101 conversații necitite", "119 conversații necitite", "120 de conversații necitite",
  ]);
});

test("the waiting rows: all three, in order", () => {
  const now = at(10, 0);
  const rows = waitingRows({ newLeads: 3, oldestNewLeadAt: at(9, 48).toISOString(), whatsapp: 2, whatsappConnected: true, newMatches: 3 }, now);
  expect(rows.map((r) => r.key)).toEqual(["leads", "whatsapp", "matches"]);
  expect(rows.map((r) => r.title)).toEqual(["3 lead-uri noi", "2 conversații necitite", "3 potriviri noi"]);
  expect(rows.map((r) => r.subtitle)).toEqual(["cel mai vechi a venit acum 12 min", "pe WhatsApp", "pentru cererile clienților tăi"]);
  expect(rows.map((r) => r.pathname)).toEqual(["/leads", "/whatsapp", "/clients"]);
  expect(rows.map((r) => r.icon)).toEqual(["person.badge.plus", "message", "sparkles"]);
  expect(rows.map((r) => r.tone)).toEqual(["copper", "green", "teal"]);
});

test("the waiting rows: only one, or none", () => {
  const now = at(10, 0);
  expect(waitingRows({ newLeads: 0, oldestNewLeadAt: null, whatsapp: 0, whatsappConnected: true, newMatches: 1 }, now).map((r) => r.title)).toEqual(["o potrivire nouă"]);
  expect(waitingRows({ newLeads: 1, oldestNewLeadAt: null, whatsapp: 0, whatsappConnected: false, newMatches: 0 }, now)).toMatchObject([{ key: "leads", title: "un lead nou", subtitle: null }]);
  expect(waitingRows({ newLeads: 0, oldestNewLeadAt: null, whatsapp: 0, whatsappConnected: true, newMatches: 0 }, now)).toEqual([]);
});

test("the WhatsApp row needs a connected number", () => {
  const now = at(10, 0);
  expect(waitingRows({ whatsapp: 5, whatsappConnected: false }, now)).toEqual([]);
  expect(waitingRows({ whatsapp: 5 }, now)).toEqual([]);
  expect(waitingRows({ whatsapp: 5, whatsappConnected: true }, now).map((r) => r.key)).toEqual(["whatsapp"]);
});

test("missing values count as zero", () => {
  const now = at(10, 0);
  expect(waitingRows({}, now)).toEqual([]);
  expect(waitingRows({ newLeads: null, oldestNewLeadAt: undefined, whatsapp: undefined, whatsappConnected: true, newMatches: null }, now)).toEqual([]);
  expect(waitingRows({ newLeads: 2, oldestNewLeadAt: "ieri" }, now)).toMatchObject([{ title: "2 lead-uri noi", subtitle: null }]);
  expect(daySummary(undefined, null)).toBe("Nu ai nimic urgent acum.");
  expect(daySummary(null, "11:30")).toBe("Ai o vizionare la 11:30.");
  expect(daySummary(Number.NaN, undefined)).toBe("Nu ai nimic urgent acum.");
});
