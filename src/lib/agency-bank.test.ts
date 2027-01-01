// RZ1: contul bancar al agenției — formularul și locurile din cod care îl pot atinge. Date inventate.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { AGENCY_BANK_ANCHOR, AGENCY_BANK_NOTE, AGENCY_BANK_SETTINGS_LINK, AGENCY_BANK_TITLE, agencyBankChanged, agencyBankForm, agencyBankPayload, agencyBankRefusal } from "./agency-bank";
import { IBAN_INVALID_MESSAGE } from "./iban";

const VALID = "RO49AAAA1B31007593840000";
function files(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name.startsWith(".")) continue;
    const path = join(dir, name);
    if (statSync(path).isDirectory()) files(path, out);
    else if (/\.(ts|tsx|sql)$/.test(name)) out.push(path);
  }
  return out;
}

describe("RZ1 formularul contului bancar", () => {
  it("textele și legătura directă către grup", () => {
    expect(AGENCY_BANK_TITLE).toBe("Cont bancar pentru rezervări");
    expect(AGENCY_BANK_NOTE).toBe("Apare pe contractul de rezervare, când suma se plătește prin transfer bancar.");
    expect(AGENCY_BANK_SETTINGS_LINK).toEqual({ to: "/app/settings", search: { tab: "agency" }, hash: "cont-bancar" });
    expect(readFileSync("src/components/app/AgencyBankAccountCard.tsx", "utf8")).toContain("id={AGENCY_BANK_ANCHOR}");
    expect(AGENCY_BANK_ANCHOR).toBe("cont-bancar");
  });

  it("IBAN-ul cu spații se trimite normalizat, iar cel salvat se afișează în grupe", () => {
    expect(agencyBankPayload({ iban: " ro49 aaaa 1b31 0075 9384 0000 ", bankName: "  Banca   Exemplu " })).toEqual({ iban: VALID, bankName: "Banca Exemplu" });
    expect(agencyBankForm({ iban: VALID, bankName: "Banca Exemplu" })).toEqual({ iban: "RO49 AAAA 1B31 0075 9384 0000", bankName: "Banca Exemplu" });
  });

  it("IBAN-ul gol se salvează ca lipsă și nu este o eroare", () => {
    expect(agencyBankRefusal({ iban: "   ", bankName: "Banca Exemplu" })).toBeNull();
    expect(agencyBankPayload({ iban: "  ", bankName: " " })).toEqual({ iban: null, bankName: null });
    expect(agencyBankForm(null)).toEqual({ iban: "", bankName: "" });
  });

  it("IBAN-ul greșit sau străin oprește salvarea cu mesajul fix", () => {
    expect(agencyBankRefusal({ iban: "RO49AAAA1B31007593840001", bankName: "" })).toBe(IBAN_INVALID_MESSAGE);
    expect(agencyBankRefusal({ iban: "GB00ZZZZ00000011112222", bankName: "" })).toBe(IBAN_INVALID_MESSAGE);
    expect(agencyBankRefusal({ iban: VALID, bankName: "x".repeat(121) })).toContain("120");
  });

  it("butonul de salvare se activează numai la o schimbare reală", () => {
    const saved = { iban: VALID, bankName: "Banca Exemplu" };
    expect(agencyBankChanged(agencyBankForm(saved), saved)).toBe(false);
    expect(agencyBankChanged({ iban: "ro49aaaa1b31007593840000", bankName: "Banca Exemplu" }, saved)).toBe(false);
    expect(agencyBankChanged({ iban: "", bankName: "Banca Exemplu" }, saved)).toBe(true);
    expect(agencyBankChanged({ iban: "", bankName: "" }, null)).toBe(false);
  });
});

describe("RZ1 IBAN-ul nu ajunge în afara ecranului de setări", () => {
  const ALLOWED = new Set([
    "src/lib/agency-bank.ts",
    "src/lib/agency-bank.test.ts",
    "src/lib/agency-bank-db.test.ts",
    "src/components/app/AgencyBankAccountCard.tsx",
    // RZ2A: contractul de rezervare citește contul pe server, numai pentru agenția contractului.
    "src/lib/contracts/reservation.server.ts",
    "src/integrations/supabase/types.ts",
    "drizzle/migrations/0494_rz1_organization_bank_account.sql",
  ]);
  const all = [...files("src"), ...files("expo"), ...files("drizzle/migrations"), ...files("scripts")];

  it("tabelul și operația de salvare sunt folosite numai de grupul din Setări", () => {
    const users = all.filter((path) => /organization_bank_accounts|set_organization_bank_account/.test(readFileSync(path, "utf8")));
    expect(users.filter((path) => !ALLOWED.has(path))).toEqual([]);
    expect(users).toContain("src/components/app/AgencyBankAccountCard.tsx");
  });

  it("paginile publice, feedurile, Partner API, portalurile, llms.txt, AI-ul și aplicația de telefon nu pomenesc IBAN-ul", () => {
    const zones = ["src/routes/api/", "src/lib/partner-api/", "src/lib/site-feed/", "src/lib/portals/", "src/lib/ai/", "src/lib/marketing/", "src/components/marketing/", "expo/"];
    const publicRoutes = all.filter((path) => path.startsWith("src/routes/") && !path.startsWith("src/routes/_authenticated"));
    const checked = [...new Set([...all.filter((path) => zones.some((zone) => path.startsWith(zone))), ...publicRoutes])].filter((path) => !/\.test\.tsx?$/.test(path));
    expect(checked.length).toBeGreaterThan(200);
    expect(checked.filter((path) => /\biban\b|bank_name|bankName/i.test(readFileSync(path, "utf8")))).toEqual([]);
  });

  it("datele agenției nu au coloană de IBAN: citirile cu toate coloanele nu îl pot include", () => {
    const types = readFileSync("src/integrations/supabase/types.ts", "utf8");
    const start = types.indexOf("      organizations: {");
    const row = types.slice(start, types.indexOf("Insert:", start));
    expect(start).toBeGreaterThan(0);
    expect(row).toContain("legal_representative");
    expect(row).not.toMatch(/iban|bank/i);
  });
});
