import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";

import { AI_CONSENT_REFUSAL, aiConsentGiven, aiConsentProviders, aiConsentRequired, aiConsentVersion, aiConsentView } from "@/lib/ai-consent";

vi.mock("@/lib/api-route", () => ({ apiError: (status: number, message: string) => Object.assign(new Error(message), { status }) }));

const accepted = (version: string) => ({ version, accepted_at: "2026-12-31T08:00:00Z", withdrawn_at: null });

describe("IP2 — cui i se cere acordul pentru AI", () => {
  it("aplicația Android de azi merge neschimbată: 2.0.1 și mai vechi nu sunt întrebate", () => {
    for (const version of ["2.0.1", "2.0.1+1789278002", "2.0.0", "2.0", "1.0.0", "1.9.9"]) expect(aiConsentRequired("android", version)).toBe(false);
    // Site-ul și o cerere fără versiune rămân ca până acum.
    expect(aiConsentRequired(null, null)).toBe(false);
    expect(aiConsentRequired("android", "ceva")).toBe(false);
  });

  it("versiunile noi și orice iPhone sunt întrebate", () => {
    for (const version of ["2.0.2", "2.0.2+1789278003", "2.0.3", "2.0.4", "2.0.4+1789278004", "2.1.0", "3.0"]) expect(aiConsentRequired("android", version)).toBe(true);
    expect(aiConsentRequired("ios", "2.0.2")).toBe(true);
    expect(aiConsentRequired("ios", null)).toBe(true);
    expect(aiConsentRequired("web", "2.0.2")).toBe(true);
    const app = JSON.parse(readFileSync("expo/app.json", "utf8")) as { expo: { version: string } };
    expect(aiConsentRequired("android", app.expo.version)).toBe(true);
  });
});

describe("IP2 — poarta de pe server", () => {
  it("fără accept, o versiune nouă este refuzată înainte de orice apel la AI", async () => {
    const { aiConsentGate } = await import("@/lib/ai-consent.server");
    const headers = { platform: "ios", appVersion: "2.0.2" };
    expect(await aiConsentGate(headers, { museOn: async () => false, row: async () => null })).toEqual({ allowed: false, message: AI_CONSENT_REFUSAL });
    expect(await aiConsentGate(headers, { museOn: async () => false, row: async () => ({ ...accepted("2026-12-31"), withdrawn_at: "2026-12-31T09:00:00Z" }) })).toMatchObject({ allowed: false });
    expect(await aiConsentGate(headers, { museOn: async () => false, row: async () => accepted(aiConsentVersion(false)) })).toEqual({ allowed: true });
  });

  it("aplicația instalată trece fără nicio citire în plus", async () => {
    const { aiConsentGate } = await import("@/lib/ai-consent.server");
    const never = async () => {
      throw new Error("nu trebuie citit");
    };
    expect(await aiConsentGate({ platform: "android", appVersion: "2.0.1+1789278002" }, { museOn: never, row: never })).toEqual({ allowed: true });
    expect(await aiConsentGate({ platform: null, appVersion: null }, { museOn: never, row: never })).toEqual({ allowed: true });
  });

  it("un furnizor nou cere un acord nou: acceptul dat pe textul vechi nu mai trece", async () => {
    const { aiConsentGate } = await import("@/lib/ai-consent.server");
    const row = async () => accepted(aiConsentVersion(false));
    expect(aiConsentVersion(true)).not.toBe(aiConsentVersion(false));
    expect(await aiConsentGate({ platform: "ios", appVersion: "2.0.2" }, { museOn: async () => true, row })).toMatchObject({ allowed: false });
    expect(aiConsentGiven(await row(), aiConsentVersion(true))).toBe(false);
  });

  it("fiecare operație a telefonului care trimite date la AI are poarta ca prim pas", () => {
    const routes: [string, string][] = [
      ["ai.ts", "correctMobileListingText"],
      ["properties.$id.autofill.ts", "proposeMobileAutofill"],
      ["properties.$id.texts.ts", "proposeMobilePropertyDescription"],
      ["properties.$id.check.ts", "suggestMobileListing"],
      ["leads.$id.ai.ts", "analyzeMobileLead"],
      ["habi.ts", "sendMobileHabiMessage"],
      ["contacts.$id.summary.ts", "summarizeMobileContact"],
      ["call-note.ts", "analyzeMobileCallNote"],
      ["contract-form.identity-scan.ts", "scanMobileContractIdentity"],
      ["contract-form.create.ts", "createMobileContract"],
      ["acp.$id.review.ts", "reviewMobileAcpComparables"],
      ["match-alerts.$id.draft.ts", "prepareMobileMatchAlertDraft"],
      ["owner-listings.$id.approach.ts", "draftMobileOwnerApproach"],
      ["argus.listings.$id.approach.ts", "draftMobileArgusApproach"],
      ["studio.ts", "startMobileStudio"],
      ["floor-plans.ts", "startMobileFloorPlan"],
    ];
    for (const [file, operation] of routes) {
      const source = readFileSync(`src/routes/api/public/mobile/${file}`, "utf8");
      const body = source.slice(source.indexOf(`name: "${operation}"`));
      const handler = body.slice(body.indexOf("handler: async"));
      const firstStep = handler.slice(handler.indexOf("=> {") + 4).trim().split("\n").filter((line) => !line.trim().startsWith("//"))[0] ?? "";
      expect({ operation, gated: firstStep.includes("assertMobileAiConsent(request, supabase, userId)") }).toEqual({ operation, gated: true });
    }
    const stream = readFileSync("src/routes/api/public/habi/stream.ts", "utf8");
    expect(stream.indexOf("aiConsentGate(")).toBeGreaterThan(0);
    expect(stream.indexOf("aiConsentGate(")).toBeLessThan(stream.indexOf("return habiStreamResponse("));
  });
});

describe("IP2 — textul acordului", () => {
  it("numește furnizorii folosiți azi și pe Meta numai când Muse este pornit", () => {
    expect(aiConsentProviders(false).map((p) => p.name)).toEqual(["Google (Gemini)", "Mistral AI", "fal (fal.ai)"]);
    expect(aiConsentProviders(true).map((p) => p.name)).toEqual(["Meta (Muse)", "Google (Gemini)", "Mistral AI", "fal (fal.ai)"]);
    // Numele din text sunt gazdele apelate de cod.
    expect(readFileSync("src/lib/ai/providers/gemini.server.ts", "utf8")).toContain("generativelanguage");
    expect(readFileSync("src/lib/ai/providers/mistral.server.ts", "utf8")).toContain("api.mistral");
    expect(readFileSync("src/lib/ai/media/providers.server.ts", "utf8")).toMatch(/fal\.run/);
  });

  it("spune ce pleacă, cine primește, pentru ce și ce se întâmplă fără accept, fără promisiuni nedovedite", () => {
    const view = aiConsentView({ row: null, museOn: false, required: true, privacyUrl: "https://www.habitoo.ro/politica-de-confidentialitate" });
    expect(view).toMatchObject({ accepted: false, accept: "Accept", decline: "Nu acum", version: aiConsentVersion(false), privacyUrl: "https://www.habitoo.ro/politica-de-confidentialitate" });
    expect(view.sections.map((s) => s.title)).toEqual(["Ce date pleacă", "Pentru ce", "Dacă nu accepți"]);
    const said = [view.title, view.intro, ...view.sections.flatMap((s) => s.lines), ...view.providers.map((p) => p.receives)].join(" ");
    expect(said).toContain("Contractul se poate completa de mână");
    expect(said).not.toMatch(/antren|Uniunea Europeană|\bUE\b|nu (sunt|este) (păstrat|stocat)/i);
  });

  it("arată data acceptului și cere din nou când textul s-a schimbat", () => {
    const base = { museOn: false, required: true, privacyUrl: "x" };
    expect(aiConsentView({ ...base, row: accepted(aiConsentVersion(false)) })).toMatchObject({ accepted: true, status: "Ai acceptat pe 31 decembrie 2026." });
    expect(aiConsentView({ ...base, museOn: true, row: accepted(aiConsentVersion(false)) })).toMatchObject({ accepted: false, status: "Lista celor care primesc date s-a schimbat. Citește din nou și alege." });
  });
});
