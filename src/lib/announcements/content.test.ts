import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  ANNOUNCEMENT_LOGO_URL, ANNOUNCEMENT_PALETTE, announcementBodyHtml, announcementErrors, bucharestLocalToIso,
  isNewsCategory, isoToBucharestLocal, renderAnnouncementEmail, unsubscribeOneClickUrl, unsubscribePageUrl,
} from "./content";

const TOKEN = "ab".repeat(32);
const base = { subject: "Portal nou: Exemplu.ro", body: "## Ce e nou\n\nAm integrat **Exemplu.ro**.\n\n- publicare\n- retragere\n\nDetalii [aici](https://habitoo.ro/integrari).", buttonLabel: "Deschide", buttonUrl: "https://crm.habitoo.ro/app" };

describe("textul comunicării", () => {
  it("produce titluri, liste, bold și linkuri", () => {
    const html = announcementBodyHtml(base.body);
    expect(html).toContain(">Ce e nou</h2>");
    expect(html).toContain("<strong>Exemplu.ro</strong>");
    expect(html.match(/<li /g)).toHaveLength(2);
    expect(html).toContain('<a href="https://habitoo.ro/integrari"');
  });
  it("scapă orice HTML introdus și nu acceptă linkuri care nu sunt http(s)", () => {
    const html = announcementBodyHtml('<script>alert(1)</script> [x](javascript:alert(1)) <img src=x onerror="a">');
    expect(html).not.toContain("<script");
    expect(html).not.toContain("<img");
    expect(html).not.toContain('href="javascript');
  });
  it("validează subiectul, textul și butonul", () => {
    expect(announcementErrors({ category: "features", ...base })).toEqual([]);
    expect(announcementErrors({ category: "features", subject: " ", body: "", buttonLabel: "x", buttonUrl: "" })).toEqual(["Subiectul e obligatoriu.", "Textul e obligatoriu.", "Butonul are text, dar nu are link."]);
    expect(announcementErrors({ category: "features", ...base, buttonUrl: "ftp://x" })).toContain("Linkul butonului trebuie să înceapă cu http:// sau https://.");
  });
});

describe("emailul", () => {
  it("noutățile au link de dezabonare și antetele pentru un clic, per destinatar", () => {
    for (const category of ["features", "portals"]) {
      const m = renderAnnouncementEmail({ category, ...base }, { token: TOKEN });
      expect(isNewsCategory(category)).toBe(true);
      expect(m.html).toContain(unsubscribePageUrl(TOKEN));
      expect(m.text).toContain(unsubscribePageUrl(TOKEN));
      expect(m.headers).toEqual({ "List-Unsubscribe": `<${unsubscribeOneClickUrl(TOKEN)}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" });
    }
  });
  it("mesajele de serviciu nu au niciodată dezabonare, nici cu un cod valid", () => {
    for (const category of ["maintenance", "important"]) {
      const m = renderAnnouncementEmail({ category, ...base }, { token: TOKEN });
      expect(m.html).not.toContain("dezabon");
      expect(m.text).not.toContain("dezabon");
      expect(m.headers).toEqual({});
    }
  });
  it("fără cod valid nu apare niciun link de dezabonare", () => {
    const m = renderAnnouncementEmail({ category: "features", ...base }, { token: "x" });
    expect(m.html).not.toContain("dezabonare-noutati");
    expect(m.headers).toEqual({});
  });
  it("e în română, cu antetul Habitoo, subiectul, butonul și eticheta categoriei", () => {
    const m = renderAnnouncementEmail({ category: "maintenance", ...base });
    expect(m.html).toContain('<html lang="ro"');
    expect(m.html).toContain(ANNOUNCEMENT_LOGO_URL);
    expect(m.html).toContain("MENTENANȚĂ · HABITOO CRM");
    expect(m.html).toContain("Portal nou: Exemplu.ro</h1>");
    expect(m.html).toContain('href="https://crm.habitoo.ro/app"');
    expect(m.html).toContain("Echipa Habitoo");
    expect(renderAnnouncementEmail({ category: "maintenance", ...base }, { test: true }).subject).toBe("[TEST] Portal nou: Exemplu.ro");
  });
  it("folosește logoul și culorile emailurilor Habitoo existente", () => {
    const habitoo = readFileSync("src/lib/email-templates/habitoo-email.tsx", "utf8");
    const layout = readFileSync("src/lib/email-templates/layout.tsx", "utf8");
    expect(habitoo).toContain(`"${ANNOUNCEMENT_LOGO_URL}"`);
    for (const c of [ANNOUNCEMENT_PALETTE.navy, ANNOUNCEMENT_PALETTE.gold, ANNOUNCEMENT_PALETTE.ink, ANNOUNCEMENT_PALETTE.muted, ANNOUNCEMENT_PALETTE.line]) expect(layout).toContain(c);
  });
});

describe("programarea în ora României", () => {
  it("iarna e UTC+2, vara UTC+3, și conversia e reversibilă", () => {
    expect(bucharestLocalToIso("2026-12-20T09:30")).toBe("2026-12-20T07:30:00.000Z");
    expect(bucharestLocalToIso("2026-07-01T09:30")).toBe("2026-07-01T06:30:00.000Z");
    expect(isoToBucharestLocal("2026-12-20T07:30:00.000Z")).toBe("2026-12-20T09:30");
    expect(isoToBucharestLocal("2026-07-01T06:30:00.000Z")).toBe("2026-07-01T09:30");
    expect(bucharestLocalToIso("mâine")).toBeNull();
  });
});
