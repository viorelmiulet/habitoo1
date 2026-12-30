// TR3 — progresul turului cu Habi din aplicația de telefon. Numai date inventate.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { MobileHabiTour, MobileHabiTourMark } from "./api-schemas/mobile-habi-tour";
import { TOUR_ID, TOUR_PROGRESS_IDS } from "./habi-tour/tour";
import { MOBILE_TOUR_ID, MOBILE_TOUR_PARTS, mobileTourPartId, mobileTourState, mobileTourWrite } from "./mobile-habi-tour";

const route = readFileSync(join(__dirname, "..", "routes", "api", "public", "mobile", "habi-tour.ts"), "utf8");

describe("progresul turului de pe telefon", () => {
  it("este separat de cel de pe site", () => {
    expect(MOBILE_TOUR_ID).toBe("tur-telefon");
    expect(MOBILE_TOUR_ID).not.toBe(TOUR_ID);
    for (const id of TOUR_PROGRESS_IDS) expect(id.startsWith(MOBILE_TOUR_ID)).toBe(false);
    // Turul văzut pe site, până la capăt, nu spune nimic despre telefon.
    const web = TOUR_PROGRESS_IDS.map((guide_id) => ({ guide_id, status: "completed" }));
    expect(mobileTourState(true, web)).toEqual({ offer: true, done: [] });
  });

  it("pornește singur o singură dată și numai dacă ghidurile automate nu sunt oprite", () => {
    expect(mobileTourState(true, [])).toEqual({ offer: true, done: [] });
    expect(mobileTourState(false, [])).toEqual({ offer: false, done: [] });
    expect(mobileTourState(true, [{ guide_id: "tur-telefon", status: "started" }]).offer).toBe(false);
    expect(mobileTourState(true, [{ guide_id: "tur-telefon", status: "skipped" }]).offer).toBe(false);
  });

  it("ține minte părțile văzute până la capăt, în ordinea din model", () => {
    const rows = [
      { guide_id: "tur-telefon", status: "started" },
      { guide_id: "tur-telefon:cont", status: "completed" },
      { guide_id: "tur-telefon:pornire", status: "completed" },
      { guide_id: "tur-telefon:piata", status: "skipped" },
      { guide_id: "tur-telefon:altceva", status: "completed" },
    ];
    expect(mobileTourState(true, rows)).toEqual({ offer: false, done: ["pornire", "cont"] });
    expect(MOBILE_TOUR_PARTS.map(mobileTourPartId)).toEqual(["tur-telefon:pornire", "tur-telefon:proprietati", "tur-telefon:organizare", "tur-telefon:piata", "tur-telefon:cont"]);
  });

  it("un semn scrie numai rândul turului de pe telefon", () => {
    expect(mobileTourWrite({ mark: "started" })).toEqual({ claim: true });
    expect(mobileTourWrite({ mark: "later" })).toEqual({ id: "tur-telefon", completed: false });
    expect(mobileTourWrite({ mark: "part", part: "organizare" })).toEqual({ id: "tur-telefon:organizare", completed: true });
    expect(mobileTourWrite({ mark: "part" })).toBeNull();
  });
});

describe("operațiile pentru telefon", () => {
  it("primesc numai valori din listă", () => {
    expect(MobileHabiTourMark.safeParse({ mark: "part", part: "cont" }).success).toBe(true);
    expect(MobileHabiTourMark.safeParse({ mark: "started" }).success).toBe(true);
    expect(MobileHabiTourMark.safeParse({ mark: "part", part: "vanzari" }).success).toBe(false);
    expect(MobileHabiTourMark.safeParse({ mark: "sters" }).success).toBe(false);
    expect(MobileHabiTourMark.safeParse({ mark: "later", userId: "altcineva" }).success).toBe(false);
    expect(MobileHabiTour.parse({ offer: true, done: ["pornire", "o-parte-noua"], altceva: 1 })).toEqual({ offer: true, done: ["pornire", "o-parte-noua"] });
  });

  it("sunt două operații noi, cu clientul celui conectat și fără client cu drepturi depline", () => {
    expect(route).toContain('name: "getMobileHabiTour"');
    expect(route).toContain('name: "markMobileHabiTour"');
    expect(route).not.toContain("supabaseAdmin");
    expect(route).not.toContain("public: true");
    expect(route).toContain('.eq("user_id", userId)');
    // Aceleași funcții din baza de date ca turul de pe site: fără migrare.
    expect(route).toContain('rpc("claim_onboarding_guide"');
    expect(route).toContain('rpc("finish_onboarding_guide"');
  });

  it("nicio operație folosită de aplicațiile instalate nu a fost atinsă", () => {
    const contract = JSON.parse(readFileSync(join(__dirname, "..", "..", "expo", "lib", "api-contract.json"), "utf8")) as { operations: { name: string }[] | Record<string, unknown> };
    const names = Array.isArray(contract.operations) ? contract.operations.map((operation) => operation.name) : Object.keys(contract.operations);
    expect(names).toContain("getMobileHabiTour");
    expect(names).toContain("markMobileHabiTour");
    expect(names).toContain("getMobileProfile");
    expect(names).toContain("saveMobileHabiLook");
  });
});
