import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { AI_CONSENT_NEEDED, AiConsentNeededError, aiConsentAllows, isAiConsentNeeded, passAiConsent } from "./ai-consent";
import { problemText } from "./problems";

const read = (...parts: string[]) => readFileSync(join(import.meta.dir, "..", ...parts), "utf8");
const state = (accepted: boolean, required = true) => ({ required, accepted, version: "2026-12-31" });

test("IP2: fără acord nu pleacă nicio cerere la AI", async () => {
  let sent = 0;
  const request = async () => {
    sent += 1;
    return "răspuns";
  };
  const run = (agreed: boolean) => passAiConsent({ known: () => null, read: async () => state(false), ask: async () => agreed }).then(request);
  await expect(run(false)).rejects.toBeInstanceOf(AiConsentNeededError);
  expect(sent).toBe(0);
  expect(await run(true)).toBe("răspuns");
  expect(sent).toBe(1);
});

test("IP2: cu acordul dat, ecranul nu mai apare; când acordul nu poate fi citit, nu pleacă nimic", async () => {
  let asked = 0;
  const ask = async () => {
    asked += 1;
    return true;
  };
  await passAiConsent({ known: () => state(true), read: async () => state(false), ask });
  await passAiConsent({ known: () => null, read: async () => state(true), ask });
  expect(asked).toBe(0);
  await expect(passAiConsent({ known: () => null, read: async () => Promise.reject(new TypeError("fără rețea")), ask })).rejects.toBeInstanceOf(TypeError);
  expect(asked).toBe(0);
});

test("IP2: acordul retras pe alt dispozitiv se cere din nou la următoarea citire", () => {
  expect(aiConsentAllows(state(true))).toBe(true);
  expect(aiConsentAllows(state(false))).toBe(false);
  expect(aiConsentAllows(null)).toBe(false);
  // O aplicație pe care CRM-ul nu o întreabă (de dinainte de acord) trece.
  expect(aiConsentAllows(state(false, false))).toBe(true);
});

test("IP2: „Nu acum” se spune pe ecran cu o propoziție, nu cu o eroare tehnică", () => {
  const refused = new AiConsentNeededError();
  expect(isAiConsentNeeded(refused)).toBe(true);
  expect(isAiConsentNeeded(new Error("altceva"))).toBe(false);
  expect(problemText(refused, "Nu a mers.")).toBe(AI_CONSENT_NEEDED);
});

// Fiecare operație care trimite date la un model AI și locul din `store.tsx` unde pornește.
const AI_OPERATIONS = [
  "correctMobileListingText",
  "proposeMobilePropertyDescription",
  "proposeMobileAutofill",
  "suggestMobileListing",
  "analyzeMobileLead",
  "summarizeMobileContact",
  "analyzeMobileCallNote",
  "sendMobileHabiMessage",
  "prepareMobileMatchAlertDraft",
  "draftMobileOwnerApproach",
  "draftMobileArgusApproach",
  "reviewMobileAcpComparables",
  "scanMobileContractIdentity",
  "createMobileContract",
  "startMobileStudio",
  "startMobileFloorPlan",
  "generateMobileOwnerReport",
  "rewriteMobilePromotionText",
];

test("IP2: fiecare funcție cu AI din aplicație trece prin poarta de acord înainte de cerere", () => {
  const store = read("lib", "store.tsx");
  // Corpul fiecărei funcții din store: de la `const nume = useCallback` până la următoarea.
  const bodies = store.split(/\n  const (?=\w+ = useCallback)/);
  for (const operation of AI_OPERATIONS) {
    const calls = bodies.filter((body) => new RegExp(`\\b${operation}\\(`).test(body));
    expect({ operation, found: calls.length > 0 }).toEqual({ operation, found: true });
    for (const body of calls) {
      const gate = body.indexOf("requireAiConsent()");
      expect({ operation, gated: gate >= 0 && gate < body.search(new RegExp(`\\b${operation}\\(`)) }).toEqual({ operation, gated: true });
    }
  }
  // Răspunsul în direct al lui Habi: poarta stă înaintea deschiderii fluxului.
  const stream = store.slice(store.indexOf("const streamHabi = useCallback"));
  expect(stream.indexOf("await requireAiConsent();")).toBeLessThan(stream.indexOf("openHabiStream({"));
  expect(stream.indexOf("await requireAiConsent();")).toBeGreaterThan(0);
});

test("IP2: fotografia pentru Studio AI și Floor Planner nu pleacă de pe telefon înainte de acord", () => {
  const store = read("lib", "store.tsx");
  for (const [name, upload] of [["startStudio", "startMobileStudioUpload()"], ["startFloorPlan", "startMobileFloorPlanUpload()"]] as const) {
    const body = store.slice(store.indexOf(`const ${name} = useCallback`));
    expect(body.indexOf("await requireAiConsent();")).toBeGreaterThan(0);
    expect(body.indexOf("await requireAiConsent();")).toBeLessThan(body.indexOf(upload));
  }
});

test("IP2: ecranul are „Accept”, „Nu acum” și linkul politicii, toate scrise de CRM; acordul se retrage din Cont", () => {
  const screen = read("app", "ai-consent.tsx");
  for (const piece of ["view.accept", "view.decline", "view.withdraw", "view.privacyUrl", "view.providers.map", "view.sections"]) expect(screen).toContain(piece);
  // Numele furnizorilor nu sunt scrise în aplicație: vin din răspunsul CRM-ului.
  for (const file of [screen, read("lib", "ai-consent.ts"), read("lib", "ai-consent-gate.ts")]) expect(file).not.toMatch(/Gemini|Mistral|fal\.ai|Meta\b/);
  const account = read("app", "account.tsx");
  expect(account).toContain('router.push("/ai-consent")');
  expect(read("app", "_layout.tsx")).toContain('<Stack.Screen name="ai-consent"');
  // Orice ieșire de pe ecran fără „Accept” oprește funcția care aștepta.
  expect(screen).toContain("settleAiConsent(false)");
});

test("IP2: răspunsul în direct al lui Habi își spune versiunea și platforma, ca serverul să aplice aceeași regulă", () => {
  const phone = read("lib", "habi-stream-phone.ts");
  expect(phone).toContain('"App-Version": appVersion()');
  expect(phone).toContain('"App-Platform": Platform.OS');
});
