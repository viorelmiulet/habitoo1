// HA4 — „Completează cu AI” în pași: verificările de logică, un pas eșuat cu celelalte păstrate, reluarea,
// răspunsul tăiat, textul existent, alegerea agentului și cererea trimisă de aplicația de telefon.
// Model simulat, date inventate; nicio bază de date și niciun apel real.
import { describe, expect, it, vi } from "vitest";

vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: {} }));

import { AutofillProposal as MobileAutofillProposal } from "@/lib/api-schemas/mobile";
import { applyAutofillCorrection, mergeAutofillProposals } from "@/components/app/ai/listing-autofill-apply";
import { autofillContextFromRow, toMobileAutofill } from "@/lib/mobile-autofill";
import { AiProviderError, type AIProvider, type AiGenerateRequest, type AiGenerateResult } from "../providers/types";
import { AUTOFILL_ORDER_SYSTEM, autofillMessageText, newAutofillRuntime, runAutofillPipeline, type AutofillInput } from "./autofill.server";
import { executeListingAutofill } from "./charge.server";
import { deriveAutofillValues, deriveTextFeatures } from "./facts";
import { applyAutofillLogic, type AutofillLogicInput } from "./logic";
import { readAutofillResume } from "./resume.server";
import { AUTOFILL_FIELDS, type AutofillSource, type AutofillValue } from "./schema";
import { AUTOFILL_STEP_FAILED, autofillFieldAllowed, salvageFieldObjects, type AutofillStepId } from "./steps";
import { AUTOFILL_TEXT_LIMITS, generatedTextIssues, withoutRepeatedSentences } from "./texts";
import { autofillTextLimits } from "./text-limits.server";

const labels = Object.fromEntries(Object.entries(AUTOFILL_FIELDS).map(([k, d]) => [k, d.label]));
function logic(values: Record<string, AutofillValue>, extra: Partial<AutofillLogicInput> & { source?: Record<string, AutofillSource> } = {}) {
  const sources = Object.fromEntries(Object.keys(values).map((k) => [k, extra.source?.[k] ?? ("spoken" as AutofillSource)]));
  return applyAutofillLogic({ values, sources, confidence: Object.fromEntries(Object.keys(values).map((k) => [k, "high" as const])), current: extra.current ?? {}, text: extra.text ?? "", labels, year: 2026 });
}
const keys = (r: ReturnType<typeof logic>) => r.issues.map((i) => i.key);

describe("HA4 — verificările de logică (punctul 3)", () => {
  it("etajul nu depășește numărul de etaje", () => {
    const r = logic({ floor: 7, floor_label: "Etaj 7", building_floors: 4 });
    expect(r.values).toEqual({ building_floors: 4 });
    expect(r.issues[0]).toMatchObject({ key: "floor", value: 7, reason: "Etajul 7 depășește numărul de etaje al clădirii (4)." });
  });
  it("dormitoarele sunt cel mult camerele", () => {
    const r = logic({ rooms: 2, bedrooms: 3 });
    expect(r.values).toEqual({ rooms: 2 });
    expect(r.issues[0]?.reason).toBe("Dormitoarele (3) nu pot fi mai multe decât camerele (2).");
  });
  it("suprafața utilă nu depășește construita; rămâne valoarea cu sursa mai bună", () => {
    const r = logic({ usable_surface: 90, built_surface: 70 }, { source: { usable_surface: "history", built_surface: "spoken" } });
    expect(r.values).toEqual({ built_surface: 70 });
    expect(keys(r)).toEqual(["usable_surface"]);
  });
  it("terenul nu are camere, etaj sau încălzire", () => {
    const r = logic({ property_type: "land", land_surface: 500, rooms: 3, floor: 1, floor_label: "Etaj 1", heating_systems: ["Centrală proprie"], furnishing: "Complet", orientation: "Sud" }, { source: { furnishing: "photos", orientation: "photos" } });
    expect(r.values).toEqual({ property_type: "land", land_surface: 500 });
    expect(keys(r).sort()).toEqual(["floor", "floor_label", "heating_systems", "rooms"]);
    expect(r.issues.find((i) => i.key === "rooms")?.reason).toBe("Terenul nu are „Camere”.");
  });
  it("la teren, suprafața fără alt cuvânt este a terenului", () => {
    expect(logic({ property_type: "land", usable_surface: 1000 }).values).toEqual({ property_type: "land", land_surface: 1000 });
  });
  it("casa nu are etaj de apartament", () => {
    const r = logic({ floor_label: "Etaj 2", floor: 2, building_floors: 2 }, { current: { property_type: "house" } });
    expect(r.values).toEqual({ building_floors: 2 });
    expect(r.issues[0]?.reason).toContain("La casă nu se completează");
  });
  it("garsoniera nu are două dormitoare", () => {
    const r = logic({ property_type: "studio", bedrooms: 2, rooms: 1 });
    expect(r.values).toEqual({ property_type: "studio", rooms: 1 });
    expect(r.issues[0]?.reason).toBe("Garsoniera nu are 2 dormitoare.");
  });
  it("anul construcției se potrivește cu stadiul", () => {
    expect(keys(logic({ build_year: 1985, construction_stage: "În construcție" }))).toEqual(["construction_stage"]);
    expect(keys(logic({ build_year: 2028, construction_stage: "Finalizată" }))).toEqual(["construction_stage"]);
    expect(keys(logic({ build_year: 2028, construction_stage: "În construcție" }))).toEqual([]);
    expect(keys(logic({ build_year: 1990, construction_stage: "La roșu" }))).toEqual([]);
  });
  it("nemobilat nu are listă de mobilier", () => {
    const r = logic({ furnishing: "Nemobilat", kitchen_features: ["Mobilată", "Utilată"] }, { source: { kitchen_features: "photos" } });
    expect(r.values).toEqual({ furnishing: "Nemobilat", kitchen_features: ["Utilată"] });
    expect(r.issues[0]).toMatchObject({ key: "kitchen_features", value: ["Mobilată"] });
  });
  it("tranzacția se potrivește cu textul și cu prețul", () => {
    const text = logic({ transaction: "sale", price: 450 }, { text: "de inchiriat, 450 euro", source: { transaction: "derived" } });
    expect(text.values).toEqual({ price: 450 });
    const price = logic({ transaction: "rent", price: 95000, currency: "EUR" }, { source: { transaction: "spoken", price: "spoken" } });
    expect(price.values).toEqual({ price: 95000, currency: "EUR" });
    expect(price.issues[0]?.reason).toBe("Prețul 95000 nu se potrivește cu închirierea.");
    expect(logic({ transaction: "rent", price: 450, currency: "EUR" }).issues).toEqual([]);
  });
  it("prețul pe metru pătrat nu este prețul proprietății, iar moneda singură nu rămâne", () => {
    const r = logic({ property_type: "land", price: 65, currency: "EUR", land_surface: 1000 }, { text: "teren 1000 mp, 65 euro/mp" });
    expect(r.values).toEqual({ property_type: "land", land_surface: 1000 });
    expect(r.issues[0]?.reason).toBe("65 este prețul pe metru pătrat, nu prețul proprietății.");
  });
  it("„centrală de bloc” și „centrală proprie” nu apar împreună fără motiv", () => {
    const r = logic({ heating_systems: ["Centrală proprie", "Centrală imobil", "Calorifere"] }, { text: "ap cu centrala proprie", source: { heating_systems: "photos" } });
    expect(r.values).toEqual({ heating_systems: ["Centrală proprie", "Calorifere"] });
    expect(r.issues[0]).toMatchObject({ key: "heating_systems", value: ["Centrală imobil"] });
    const both = logic({ heating_systems: ["Centrală proprie", "Centrală imobil"] }, { text: "centrala de bloc, plus centrala proprie pentru apa calda" });
    expect(both.issues).toEqual([]);
  });
  it("alegerea agentului rămâne: propunerea care o contrazice trece la „De verificat”", () => {
    const r = logic({ bedrooms: 3, floor: 9 }, { current: { rooms: 2, building_floors: 4, __autofillChosen: ["rooms"] } });
    expect(r.values).toEqual({});
    expect(keys(r).sort()).toEqual(["bedrooms", "floor"]);
  });
  it("deducțiile care nu se leagă dispar fără să încarce lista", () => {
    const r = logic({ rooms: 1, bedrooms: 2 }, { source: { bedrooms: "derived" } });
    expect(r.values).toEqual({ rooms: 1 });
    expect(r.issues).toEqual([]);
  });
  it("compartimentarea scrisă în text se citește și fără model; „bucătărie open space” nu este compartimentare", () => {
    expect(deriveTextFeatures({}, "birou open space + sala de sedinte")).toMatchObject({ layout: "Open space" });
    expect(deriveTextFeatures({}, "ap 3 cam semidecomandat")).toMatchObject({ layout: "Semidecomandat" });
    expect(deriveTextFeatures({}, "2 camere, bucatarie open space")).not.toHaveProperty("layout");
    expect(deriveAutofillValues({ building_floors: 4 }, "")).not.toHaveProperty("building_amenities");
    expect(deriveAutofillValues({ building_floors: 5 }, "").building_amenities).toEqual(["Lift"]);
  });
  it("câmpurile permise pe tip", () => {
    expect(autofillFieldAllowed("land", "rooms")).toBe(false);
    expect(autofillFieldAllowed("land", "land_surface")).toBe(true);
    expect(autofillFieldAllowed("house", "floor_label")).toBe(false);
    expect(autofillFieldAllowed("apartment", "category")).toBe(false);
    expect(autofillFieldAllowed(undefined, "rooms")).toBe(true);
  });
});

type Reply = string | { text: string; truncated?: boolean } | Error;
function stepOf(req: AiGenerateRequest): AutofillStepId {
  if (req.system === AUTOFILL_ORDER_SYSTEM) return "order";
  if (req.system.includes("care scrie titlul și descrierea")) return "write";
  return req.system.includes("se uită la pozele") ? "photos" : "text";
}
function scripted(script: Partial<Record<AutofillStepId, Reply | ((n: number, req: AiGenerateRequest) => Reply)>>): AIProvider & { calls: { step: AutofillStepId; req: AiGenerateRequest }[] } {
  const calls: { step: AutofillStepId; req: AiGenerateRequest }[] = [];
  return {
    id: "gemini", model: "test-standard", supportsTools: true, calls,
    generate: async (req): Promise<AiGenerateResult> => {
      const step = stepOf(req);
      const n = calls.filter((c) => c.step === step).length;
      calls.push({ step, req });
      const entry = script[step];
      const reply = typeof entry === "function" ? entry(n, req) : entry ?? '{"fields":[]}';
      if (reply instanceof Error) throw reply;
      const text = typeof reply === "string" ? reply : reply.text;
      return { text, toolCalls: [], inputTokens: 10, outputTokens: 5, ...(typeof reply !== "string" && reply.truncated ? { truncated: true } : {}) };
    },
  };
}
const img = { mimeType: "image/jpeg", base64: "AAAA" };
const TEXT = "Apartament 2 camere Titan, etaj 3 din 8, 52 mp utili, 89.500 euro";
const textFields = JSON.stringify({ fields: [
  { key: "property_type", value: "apartment", confidence: "high", source: "spoken" },
  { key: "district", value: "Titan", confidence: "high", source: "spoken" },
  { key: "price", value: 89500, confidence: "high", source: "spoken" },
  { key: "usable_surface", value: 52, confidence: "high", source: "spoken" },
] });
const photoFields = JSON.stringify({ photos: [{ i: 0, room: "living", clear: true }, { i: 1, room: "baie", clear: false }], fields: [
  { key: "floor_finishes", value: ["Parchet"], confidence: "medium", photos: [0], reason: "parchet în living" },
  { key: "wall_finishes", value: ["Faianță"], confidence: "medium", photos: [1], reason: "faianță în baie" },
  { key: "price", value: 70000, confidence: "high", photos: [0], reason: "afiș" },
] });
const goodTexts = JSON.stringify({ title: "Apartament cu 2 camere în Titan, etajul 3 din 8", description: "Apartament cu 2 camere în zona Titan, la etajul 3 din 8, cu o suprafață utilă de 52 mp. Podelele sunt din parchet." });
const fast = { pausesMs: [0, 0], sleep: async () => undefined };
const input = (extra: Partial<AutofillInput> = {}): AutofillInput => ({ images: [img, img], text: TEXT, context: { title: "", description: "", known: {} }, ...extra });

describe("HA4 — pașii completării", () => {
  it("textul, pozele și ordinea pleacă separat; titlul și descrierea se scriu la urmă, numai din valorile verificate", async () => {
    const provider = scripted({ text: textFields, photos: photoFields, order: '{"order":[1,0]}', write: goodTexts });
    const result = await runAutofillPipeline(newAutofillRuntime(provider, fast), input());
    if (!result.ok) throw new Error(result.message);
    expect(provider.calls.map((c) => c.step).sort()).toEqual(["order", "photos", "text", "write"]);
    expect(provider.calls[provider.calls.length - 1]?.step).toBe("write");
    expect(result.proposal.values).toMatchObject({ property_type: "apartment", rooms: 2, bedrooms: 1, floor: 3, building_floors: 8, usable_surface: 52, price: 89500, floor_finishes: ["Parchet"] });
    expect(result.proposal.photoOrder).toEqual([1, 0]);
    expect(result.proposal.title).toBe("Apartament cu 2 camere în Titan, etajul 3 din 8");
    expect(result.proposal.steps).toEqual([{ id: "text", status: "ok" }, { id: "photos", status: "ok" }, { id: "order", status: "ok" }, { id: "write", status: "ok" }]);
    // Textul nu primește poze, pozele de fapte merg la detaliu mare, ordinea la detaliu mic.
    const by = (step: AutofillStepId) => provider.calls.find((c) => c.step === step)!.req;
    expect(by("text").messages[0]).not.toHaveProperty("attachments");
    expect(by("photos").mediaResolution).toBe("high");
    expect(by("order").mediaResolution).toBe("low");
    // Scrierea primește faptele finale, fără preț.
    const facts = autofillMessageText(by("write").messages[0]);
    expect(facts).toContain("Camere: 2");
    expect(facts).toContain("Podele: Parchet");
    expect(facts).not.toContain("Preț");
    expect(facts.split("Cuvintele agentului")[0]).not.toContain("89500");
  });

  it("prețul nu se ghicește din poze și o poză neclară nu completează nimic", async () => {
    const provider = scripted({ photos: photoFields });
    const result = await runAutofillPipeline(newAutofillRuntime(provider, fast), input({ text: "" }));
    if (!result.ok) throw new Error(result.message);
    expect(result.proposal.values).toEqual({ floor_finishes: ["Parchet"] });
    expect(result.proposal.confidence).toEqual({ floor_finishes: "medium" });
    expect(provider.calls.find((c) => c.step === "photos")!.req.system).not.toMatch(/\nprice\|/);
  });

  it("fiecare câmp permis este completat sau raportat; cele cerute de portaluri sunt primele", async () => {
    const provider = scripted({ text: textFields, write: goodTexts });
    const portalTargets = [{ portalId: "x", portalName: "Portal", key: "layout", label: "Compartimentare", reason: "Compartimentarea este obligatorie" }];
    const result = await runAutofillPipeline(newAutofillRuntime(provider, fast), input({ images: [], context: { title: "", description: "", known: {}, portalTargets } }));
    if (!result.ok) throw new Error(result.message);
    const { unresolved = [], values } = result.proposal;
    expect(unresolved[0]).toBe("layout");
    expect(provider.calls[0]?.req.system.split("CÂMPURI (cheie|fel|opțiuni):\n")[1]?.startsWith("layout|")).toBe(true);
    for (const key of Object.keys(AUTOFILL_FIELDS)) {
      if (!autofillFieldAllowed("apartment", key)) expect(unresolved, key).not.toContain(key);
      else expect(key in values || unresolved.includes(key), key).toBe(true);
    }
  });

  it("un pas eșuat nu le pierde pe celelalte, iar agentul vede ce nu s-a putut face", async () => {
    const provider = scripted({ text: textFields, photos: new AiProviderError("refuzat", 400, false), order: '{"order":[1,0]}', write: goodTexts });
    const result = await runAutofillPipeline(newAutofillRuntime(provider, fast), input());
    if (!result.ok) throw new Error(result.message);
    expect(result.proposal.values).toMatchObject({ rooms: 2, usable_surface: 52 });
    expect(result.proposal.photoOrder).toEqual([1, 0]);
    expect(result.proposal.steps).toContainEqual({ id: "photos", status: "failed", message: AUTOFILL_STEP_FAILED.photos });
    expect(AUTOFILL_STEP_FAILED.photos).toBe("Nu am putut analiza pozele.");
  });

  it("un eșec temporar al furnizorului se reia automat, cu pauze crescătoare", async () => {
    const pauses: number[] = [];
    const provider = scripted({ text: (n) => (n < 2 ? new AiProviderError("503", 503, true) : textFields), write: goodTexts });
    const rt = newAutofillRuntime(provider, { pausesMs: [800, 2000], sleep: async (ms) => { pauses.push(ms); } });
    const result = await runAutofillPipeline(rt, input({ images: [] }));
    expect(result.ok).toBe(true);
    expect(pauses).toEqual([800, 2000]);
    expect(rt.attempts.filter((a) => a.step === "text").map((a) => a.status)).toEqual([503, 503, 200]);
  });

  it("un răspuns tăiat la limită se detectează și se continuă cu câmpurile rămase", async () => {
    const cut = '{"fields":[{"key":"property_type","value":"apartment","confidence":"high","source":"spoken"},{"key":"district","value":"Tit';
    const rest = JSON.stringify({ fields: [{ key: "district", value: "Titan", confidence: "high", source: "spoken" }, { key: "property_type", value: "house", confidence: "high", source: "spoken" }] });
    const provider = scripted({ text: (n) => (n === 0 ? { text: cut, truncated: true } : rest), write: goodTexts });
    const result = await runAutofillPipeline(newAutofillRuntime(provider, fast), input({ images: [] }));
    if (!result.ok) throw new Error(result.message);
    const textCalls = provider.calls.filter((c) => c.step === "text");
    expect(textCalls).toHaveLength(2);
    expect(textCalls[1]!.req.messages).toHaveLength(3);
    expect(autofillMessageText(textCalls[1]!.req.messages[2])).toContain("Nu repeta cheile deja date: property_type");
    expect(result.proposal.values).toMatchObject({ property_type: "apartment", district: "Titan" });
    expect(salvageFieldObjects(cut)).toEqual([{ key: "property_type", value: "apartment", confidence: "high", source: "spoken" }]);
  });

  it("textul existent rămâne neatins", async () => {
    const provider = scripted({ text: textFields, write: goodTexts });
    const both = await runAutofillPipeline(newAutofillRuntime(provider, fast), input({ images: [], context: { title: "Titlul meu", description: "Descrierea mea, scrisă de agent.", known: {} } }));
    if (!both.ok) throw new Error(both.message);
    expect(provider.calls.some((c) => c.step === "write")).toBe(false);
    expect(both.proposal.title).toBeNull();
    expect(both.proposal.description).toBeNull();
    const onlyTitle = scripted({ text: textFields, write: goodTexts });
    const partial = await runAutofillPipeline(newAutofillRuntime(onlyTitle, fast), input({ images: [], context: { title: "Titlul meu", description: "", known: {} } }));
    if (!partial.ok) throw new Error(partial.message);
    expect(partial.proposal.title).toBeNull();
    expect(partial.proposal.description).toContain("52 mp");
    expect(autofillMessageText(onlyTitle.calls.find((c) => c.step === "write")!.req.messages[0]!)).toContain("Scrie: descrierea.");
  });

  it("alegerea agentului se păstrează: valoarea diferită din text apare doar la „De verificat”", async () => {
    const fields = JSON.stringify({ fields: [{ key: "rooms", value: 2, confidence: "high", source: "spoken", evidence: "2 camere" }, { key: "bedrooms", value: 4, confidence: "high", source: "spoken", evidence: "4 dormitoare" }] });
    const provider = scripted({ text: fields });
    const known = { property_type: "apartment", rooms: 3, __autofillChosen: ["rooms"] } as unknown as NonNullable<AutofillInput["context"]>["known"];
    const result = await runAutofillPipeline(newAutofillRuntime(provider, fast), input({ images: [], text: "apartament 2 camere, 4 dormitoare", context: { title: "T existent", description: "D existentă", known } }));
    if (!result.ok) throw new Error(result.message);
    expect(result.proposal.values).not.toHaveProperty("rooms");
    expect(result.proposal.values).not.toHaveProperty("bedrooms");
    const byKey = Object.fromEntries((result.proposal.corrections ?? []).map((c) => [c.key, c]));
    expect(byKey["rooms"]).toMatchObject({ current: 3, proposed: 2 });
    expect(byKey["bedrooms"]).toMatchObject({ current: null, proposed: 4, reason: "Dormitoarele (4) nu pot fi mai multe decât camerele (3)." });
    // „Aplică” pe o valoare oprită de logică merge numai cât câmpul este încă gol.
    const setters = { setDetails: vi.fn(), setText: vi.fn(), setTx: vi.fn() };
    expect(applyAutofillCorrection(byKey["bedrooms"]!, setters, { bedrooms: 2 })).toBe(false);
    expect(applyAutofillCorrection(byKey["bedrooms"]!, setters, { bedrooms: 0 })).toBe(true);
  });

  it("titlul și descrierea nepotrivite primesc motivul și încă o încercare; dacă tot nu sunt bune, câmpurile rămân", async () => {
    const bad = JSON.stringify({ title: "Apartament cu 2 camere în Titan", description: "Apartament cu 2 camere în Titan, 52 mp, la 5 minute de metrou. Preț 89.500 euro. Telefon 0722 123 456." });
    const retried = scripted({ text: textFields, write: (n) => (n === 0 ? bad : goodTexts) });
    const rt = newAutofillRuntime(retried, { ...fast, rejections: [] });
    const ok = await runAutofillPipeline(rt, input({ images: [] }));
    if (!ok.ok) throw new Error(ok.message);
    expect(ok.proposal.description).toContain("52 mp");
    expect(rt.rejections?.join(" ")).toMatch(/conține prețul/);
    expect(rt.rejections?.join(" ")).toMatch(/număr de telefon/);
    const second = retried.calls.filter((c) => c.step === "write")[1]!.req;
    expect(autofillMessageText(second.messages[2])).toContain("conține prețul");
    expect(autofillMessageText(second.messages[0])).toContain("Scrie: descrierea.");

    const never = scripted({ text: textFields, write: bad.replace("Apartament cu 2 camere în Titan\"", "Casă de vânzare, 99 mp\"") });
    const failed = await runAutofillPipeline(newAutofillRuntime(never, fast), input({ images: [] }));
    if (!failed.ok) throw new Error(failed.message);
    expect(never.calls.filter((c) => c.step === "write")).toHaveLength(2);
    expect(failed.proposal.title).toBeNull();
    expect(failed.proposal.description).toBeNull();
    expect(failed.proposal.values).toMatchObject({ rooms: 2, price: 89500 });
    expect(failed.proposal.steps).toContainEqual({ id: "write", status: "failed", message: "Nu am putut scrie titlul și descrierea." });
  });
});

describe("HA4 — verificarea textelor", () => {
  const final = { property_type: "apartment", transaction: "sale", rooms: 2, usable_surface: 52, floor: 3, building_floors: 8, price: 89500, furnishing: "Nemobilat", floor_finishes: ["Parchet"], heating_systems: ["Centrală proprie"] };
  const issues = (kind: "title" | "description", text: string, agent = "") => generatedTextIssues(kind, text, final, agent, AUTOFILL_TEXT_LIMITS);
  it("nu contrazice câmpurile, nu conține prețul sau telefonul, nu inventează distanțe sau facilități", () => {
    expect(issues("description", "Apartament cu 2 camere, 52 mp, la etajul 3 din 8, cu parchet și centrală proprie. Se predă nemobilat.")).toEqual([]);
    expect(issues("description", "Apartament cu 3 camere, cu o suprafață utilă de 52 mp, la etajul 3 din 8, cu centrală proprie.").join()).toMatch(/camere/);
    expect(issues("description", "Apartament cu 2 camere, 52 mp, etajul 3 din 8, cu centrală proprie, la prețul de 89.500 euro, negociabil.")).toContain("conține prețul");
    expect(issues("description", "Apartament cu 2 camere, 52 mp, etajul 3 din 8. Detalii la 0722 123 456, oricând, cu drag.")).toContain("conține un număr de telefon");
    expect(issues("description", "Apartament cu 2 camere, 52 mp, etajul 3 din 8, la 5 minute de parcul din apropiere, zonă liniștită.").join()).toMatch(/Distanță|facilitate de zonă/);
    expect(issues("description", "Apartament cu 2 camere, 52 mp, etajul 3 din 8, plăcut și luminos, cu parchet lăcuit și loc de garaj inexistent.").join()).not.toMatch(/facilitate de zonă/);
    expect(issues("description", "Apartament de închiriat cu 2 camere, 52 mp, etajul 3 din 8, cu parchet și centrală proprie.").join()).toMatch(/închiriere/);
    expect(issues("description", "Apartament cu 2 camere, 52 mp, etajul 3 din 8, complet mobilat și utilat, cu centrală proprie.").join()).toMatch(/mobilat/);
    expect(issues("title", "Casă de vânzare cu parchet").join()).toMatch(/alt tip de proprietate/);
    expect(issues("description", "Apartament cu 2 camere, 52 mp, etajul 3 din 8, aproape de metrou, cu centrală proprie.", "aproape de metrou")).toEqual([]);
  });
  it("nu repetă aceeași informație și respectă limitele portalurilor bifate", () => {
    expect(withoutRepeatedSentences("Are 52 mp utili. Are centrală proprie. Are 52 mp utili.")).toBe("Are 52 mp utili. Are centrală proprie.");
    expect(issues("description", "Apartament de 52 mp. Cei 52 mp sunt utili. Suprafața de 52 mp este bine împărțită, la etajul 3 din 8.").join()).toMatch(/repetă „52 mp” de 3 ori/);
    const storia = autofillTextLimits(["storia", "imobiliare"]);
    expect(storia.titleMax).toBe(70);
    expect(storia.descriptionMin).toBe(80);
    expect(generatedTextIssues("title", "Apartament cu 2 camere, cu parchet și centrală proprie, la etajul 3 din 8, liber", final, "", storia).join()).toMatch(/maximum 70/);
  });
});

describe("HA4 — credite și reluarea unui singur pas", () => {
  const actor = { organizationId: "org", userId: "user-1" };
  function setup() {
    const rows: Record<string, unknown>[] = [];
    const rpc = vi.fn(async (name: string) => ({ data: name === "ai_credit_reserve" ? "reservation" : null, error: null }));
    return { rows, rpc, options: { client: { rpc }, usageClient: { from: () => ({ insert: async (r: Record<string, unknown>) => { rows.push(r); return { error: null }; } }) }, ...fast, resumeSecret: "secret-de-test", newNonce: () => "nonce-1" } };
  }
  it("o completare în patru pași costă o singură rezervare; pasul eșuat se reia fără alte credite și fără ceilalți pași", async () => {
    const s = setup();
    const first = scripted({ text: textFields, photos: new AiProviderError("refuzat", 400, false), order: '{"order":[1,0]}', write: goodTexts });
    const partial = await executeListingAutofill(actor, first, input(), s.options);
    if (!partial.ok) throw new Error(partial.message);
    expect(s.rpc.mock.calls.filter((c) => c[0] === "ai_credit_reserve")).toHaveLength(1);
    expect(s.rpc).toHaveBeenCalledWith("ai_credit_settle", { p_id: "reservation", p_success: true });
    expect(s.rows).toHaveLength(1);
    expect(s.rows[0]).toMatchObject({ success: true, extra_info: { steps: { text: "ok", photos: "failed", order: "ok", write: "ok" } } });
    expect(partial.proposal.values).not.toHaveProperty("floor_finishes");
    const token = partial.proposal.resume;
    expect(typeof token).toBe("string");

    const resume = await readAutofillResume("secret-de-test", token!, "user-1");
    expect(resume).toMatchObject({ failed: ["photos"], nonce: "nonce-1" });
    expect(await readAutofillResume("secret-de-test", token!, "alt-utilizator")).toBeNull();
    expect(await readAutofillResume("alt-secret", token!, "user-1")).toBeNull();
    expect(await readAutofillResume("secret-de-test", `${token!.slice(0, -2)}xx`, "user-1")).toBeNull();
    expect(await readAutofillResume("secret-de-test", token!, "user-1", Date.now() + 16 * 60_000)).toBeNull();

    s.rpc.mockClear();
    const second = scripted({ photos: photoFields });
    const retried = await executeListingAutofill(actor, second, input(), { ...s.options, retry: { steps: ["photos"], carried: resume!.done, failedBefore: resume!.failed, nonce: resume!.nonce } });
    if (!retried.ok) throw new Error(retried.message);
    expect(second.calls.map((c) => c.step)).toEqual(["photos"]);
    expect(s.rpc).not.toHaveBeenCalled();
    expect(s.rows[1]).toMatchObject({ success: true, extra_info: { retry_of: "nonce-1", steps: { photos: "ok" } } });
    expect(retried.proposal.values).toMatchObject({ rooms: 2, floor_finishes: ["Parchet"] });
    expect(retried.proposal.title).toBe("Apartament cu 2 camere în Titan, etajul 3 din 8");
    expect(retried.proposal.resume).toBeNull();
    // Formularul primește pasul reluat peste propunerea deja arătată.
    const merged = mergeAutofillProposals({ ...partial.proposal, values: { rooms: 2 } }, { ...retried.proposal, values: { floor_finishes: ["Parchet"] }, title: null });
    expect(merged.values).toEqual({ rooms: 2, floor_finishes: ["Parchet"] });
    expect(merged.title).toBe(partial.proposal.title);
  });
  it("când niciun pas nu reușește, creditele se întorc", async () => {
    const s = setup();
    const down = scripted({ text: new AiProviderError("refuzat", 400, false), photos: new AiProviderError("refuzat", 400, false), order: new AiProviderError("refuzat", 400, false) });
    await expect(executeListingAutofill(actor, down, input(), { ...s.options, resolveReserve: () => undefined })).rejects.toMatchObject({ status: 400 });
    expect(s.rpc).toHaveBeenCalledWith("ai_credit_settle", { p_id: "reservation", p_success: false });
  });
});

describe("HA4 — cererea trimisă de aplicația de telefon", () => {
  it("anunțul salvat trece prin aceiași pași și răspunsul păstrează forma din aplicația instalată", async () => {
    const row = { id: "00000000-0000-4000-8000-000000000001", title: "Apartament Titan", description: null, property_type: "apartment", for_sale: true, sale_price: 89500, rooms: 2, bedrooms: null, building_floors: 4, city: "București" };
    const fields = JSON.stringify({ fields: [{ key: "bathrooms", value: 1, confidence: "high", source: "spoken" }, { key: "floor", value: 7, confidence: "high", source: "spoken" }, { key: "floor_label", value: "Etaj 7", confidence: "high", source: "spoken" }] });
    const provider = scripted({ text: fields, photos: photoFields, write: JSON.stringify({ title: null, description: "Apartament cu 2 camere în București, într-un bloc cu 4 etaje, cu o baie și podele din parchet." }) });
    const result = await runAutofillPipeline(newAutofillRuntime(provider, fast), { images: [img, img], text: "1 baie, etajul 7", context: autofillContextFromRow(row) });
    if (!result.ok) throw new Error(result.message);
    const mobile = MobileAutofillProposal.parse(toMobileAutofill(result.proposal, row, 2));
    expect(mobile.fields.map((f) => f.key)).toEqual(expect.arrayContaining(["bathrooms", "floor_finishes", "bedrooms"]));
    expect(mobile.fields.map((f) => f.key)).not.toContain("floor");
    expect(mobile.fields.map((f) => f.key)).not.toContain("property_type");
    expect(mobile.corrections).toContainEqual(expect.objectContaining({ key: "floor", currentText: "", valueText: "7", reason: "Etajul 7 depășește numărul de etaje al clădirii (4)." }));
    expect(mobile.description).toContain("parchet");
    expect(mobile.photosUsed).toBe(2);
    expect(Object.keys(mobile).sort()).toEqual(["corrections", "description", "fields", "photosUsed"]);
  });
});
