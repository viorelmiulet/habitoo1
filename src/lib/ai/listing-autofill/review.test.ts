import { describe, expect, it, vi } from "vitest";
import { AUTOFILL_FIELDS, onlyEmptyFields, sanitizeAutofillResponse } from "./schema";
import { portalAutofillTargets, needsAutofillDescriptionSuggestion } from "./review";
import { autofillMessageText, buildAutofillTextRequest } from "./autofill.server";
import { applyAutofillCorrection, applyAutofillProposal, type AutofillSetters } from "@/components/app/ai/listing-autofill-apply";
import { validatePortalRequirements, type PortalRequirementSubject } from "@/lib/portals/requirements";

function propose(key: string, value: string | number | boolean, source: "text" | "photos" = "text", text = "", current: Record<string, unknown> = { property_type: "house" }) {
  const result = sanitizeAutofillResponse({ fields: [{ key, value, source, confidence: "high", reason: "Valoarea este contrazisă clar", evidence: text || "Fotografia 1 arată clar două camere distincte" }] }, { spokenText: "", contextText: text, current, photoCount: 2 });
  if (!result) throw new Error("Invalid proposal");
  return result;
}

describe("câmpuri noi: surse și nomenclatoare", () => {
  it.each([
    ["category", "Individuală", "Casă individuală"],
    ["has_basement", true, "Casă cu subsol"],
    ["has_semi_basement", true, "Casă cu demisol"],
    ["has_ground_floor", true, "Casă cu parter"],
    ["has_attic", true, "Casă cu mansardă"],
    ["recessed_floors", 2, "Casă cu 2 etaje retrase"],
    ["flood_risk", false, "Fără risc de inundații"],
    ["land_classification", "intravilan", "Teren intravilan"],
  ] as const)("%s acceptă text explicit", (key, value, text) => {
    const current = { property_type: key === "land_classification" ? "land" : "house" };
    expect(propose(key, value, "text", text, current).values[key]).toEqual(value);
  });
  it.each(["has_basement", "has_semi_basement", "has_ground_floor", "has_attic"])("%s din poze rămâne de verificat", key => {
    const p = propose(key, true, "photos");
    expect(p.values[key]).toBe(true);
    expect(p.confidence[key]).toBe("medium");
  });
  it.each([["recessed_floors", 2], ["flood_risk", true], ["land_classification", "intravilan"]] as const)("%s nu se deduce din poze", (key, value) => {
    expect(propose(key, value, "photos").values[key]).toBeUndefined();
  });
  it.each([["recessed_floors", 2], ["flood_risk", true], ["land_classification", "intravilan"]] as const)("%s nu acceptă un text fără declarația aferentă", (key, value) => {
    expect(propose(key, value, "text", "Teren cu 2 intrări", { property_type: "land" }).values[key]).toBeUndefined();
  });
  it.each(["house", "villa"])("Tip casă se propune din text/poze la %s", type => {
    expect(propose("category", "Duplex", "photos", "", { property_type: type }).values.category).toBe("Duplex");
  });
  it.each(["apartment", "land", "duplex"])("Tip casă nu se propune la %s", type => {
    expect(propose("category", "Duplex", "photos", "", { property_type: type }).values.category).toBeUndefined();
  });
  it("nu inventează opțiuni în afara nomenclatorului", () => {
    expect(propose("category", "Palat", "text", "Palat").values.category).toBeUndefined();
    expect(propose("land_classification", "forest", "text", "forest", { property_type: "land" }).values.land_classification).toBeUndefined();
  });
  it.each([
    ["category", "Individuală", "Nu este casă individuală", "house"],
    ["land_classification", "intravilan", "Terenul nu este intravilan", "land"],
    ["recessed_floors", 2, "Casa nu are 2 etaje retrase", "house"],
    ["flood_risk", true, "Nu există risc de inundații", "house"],
  ] as const)("%s nu acceptă afirmații negate", (key, value, text, property_type) => {
    expect(propose(key, value, "text", text, { property_type }).values[key]).toBeUndefined();
  });
  it("declarația falsă de risc este o valoare completată, nu un câmp gol", () => {
    const p = propose("flood_risk", true, "text", "Zonă cu risc de inundații", { property_type: "house", flood_risk: false });
    expect(p.values.flood_risk).toBeUndefined();
    expect(p.corrections?.[0]?.current).toBe(false);
    expect(onlyEmptyFields({ ...p, values: { flood_risk: true } }, { flood_risk: false }).values.flood_risk).toBeUndefined();
  });
  it("zero camere nespecificate rămân câmp gol, nu corectură", () => {
    const p = propose("rooms", 2, "text", "Apartament cu 2 camere", { property_type: "apartment", rooms: 0 });
    expect(p.values.rooms).toBe(2);
    expect(p.corrections).toEqual([]);
  });
});

describe("corecturi separate: nicio aplicare implicită", () => {
  it("sugestia pentru descriere folosește strict pragul de 300 caractere", () => {
    expect(needsAutofillDescriptionSuggestion("a".repeat(299))).toBe(true);
    expect(needsAutofillDescriptionSuggestion("a".repeat(300))).toBe(false);
  });
  const setters = (): AutofillSetters => ({ setDetails: vi.fn(), setText: vi.fn(), setTx: vi.fn() });
  it("3 camere în formular, 2 în descriere: doar propunere separată", () => {
    const p = propose("rooms", 2, "text", "Apartament cu 2 camere", { property_type: "apartment", rooms: 3 });
    expect(p.values.rooms).toBeUndefined();
    expect(p.corrections).toEqual([expect.objectContaining({ key: "rooms", current: 3, proposed: 2, source: "text" })]);
    const s = setters();
    applyAutofillProposal(p, s, { rooms: 3, property_type: "apartment", bedrooms: 2 });
    expect(s.setDetails).not.toHaveBeenCalled();
    const correction = p.corrections?.[0];
    if (!correction) throw new Error("Missing correction");
    expect(applyAutofillCorrection(correction, s, { rooms: 3 })).toBe(true);
    expect(s.setDetails).toHaveBeenCalledOnce();
    const updated = vi.mocked(s.setDetails).mock.calls[0]?.[0]({ rooms: 3 });
    expect(updated?.rooms).toBe(2);
  });
  it("editarea manuală ulterioară respinge o corectură veche", () => {
    const s = setters();
    expect(applyAutofillCorrection({ key: "rooms", current: 3, proposed: 2, source: "text", reason: "2 camere" }, s, { rooms: 4 })).toBe(false);
    expect(s.setDetails).not.toHaveBeenCalled();
  });
  it.each([["price", 80000], ["usable_surface", 65], ["floor", 2], ["build_year", 2000]] as const)("%s contrazis doar din poze nu devine corectură", (key, value) => {
    const p = propose(key, value, "photos", "", { [key]: value + 1, property_type: "apartment" });
    expect(p.values[key]).toBeUndefined();
    expect(p.corrections).toEqual([]);
  });
  it("prețul poate avea corectură exclusiv din text explicit", () => {
    const p = propose("price", 80000, "text", "Preț 80000 euro", { price: 90000 });
    expect(p.corrections?.[0]?.proposed).toBe(80000);
  });
  it("o contradicție vizuală clară produce o corectură de verificat, nu o valoare aplicată", () => {
    const p = propose("finish_state", "Necesită renovare", "photos", "", { finish_state: "Renovat" });
    expect(p.values.finish_state).toBeUndefined();
    expect(p.corrections?.[0]?.proposed).toBe("Necesită renovare");
  });
  it("un număr fără legătură cu suprafața nu permite corectura", () => {
    const p = propose("usable_surface", 65, "text", "Bloc cu 65 apartamente", { usable_surface: 70 });
    expect(p.corrections).toEqual([]);
    expect(p.values.usable_surface).toBeUndefined();
  });
  it("textele existente nu sunt înlocuite și nici folosite ca texte generate pentru noi fapte", () => {
    const p = sanitizeAutofillResponse({ fields: [], title: "Apartament cu 4 camere", description: "Apartament cu 4 camere" }, { spokenText: "", contextText: "Apartament cu 2 camere", current: { title: "Titlul existent", description: "Apartament cu 2 camere" }, photoCount: 0 });
    expect(p?.title).toBeNull();
    expect(p?.description).toBeNull();
    expect(p?.values.rooms).toBe(2);
  });
});

describe("ținte din cerințele portalurilor selectate", () => {
  it("folosește validatePortalRequirements inclusiv mapperReasons, nu portalurile nebifate", () => {
    const subject = { vrexaReasons: ["Completează tipul casei (individuală, cuplată, înșiruită, duplex etc.) pentru Vrexa."] } as PortalRequirementSubject;
    const report = validatePortalRequirements("vrexa", subject);
    const cells = [{ portalId: "vrexa", portalName: "Vrexa", selected: true, missingRequirements: report.missing.map(m => m.label) }, { portalId: "homezz", portalName: "HomeZZ", selected: false, missingRequirements: ["Completează prețul"] }];
    const targets = portalAutofillTargets(cells, Object.fromEntries(Object.entries(AUTOFILL_FIELDS).map(([k, d]) => [k, d.label])));
    expect(targets).toHaveLength(1);
    expect(targets[0]?.key).toBe("category");
    expect(targets[0]?.reason).toBe(subject.vrexaReasons?.[0]);
    const request = buildAutofillTextRequest({ images: [], text: "Casă individuală", context: { portalTargets: targets } });
    expect(autofillMessageText(request.messages[0])).toContain(JSON.stringify(targets[0]?.reason));
    // Câmpul cerut de portal este primul din lista dată modelului.
    expect(request.system.split("CÂMPURI (cheie|fel|opțiuni):\n")[1]?.startsWith("category|")).toBe(true);
  });
});