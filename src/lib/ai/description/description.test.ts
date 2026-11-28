import { describe, expect, it, vi } from "vitest";
import type { AIProvider } from "@/lib/ai/providers/types";
import { buildDescriptionRequest, generateDescription } from "./generate.server";
import { applyDescriptionPreview, descriptionFieldOptions, selectedDescriptionFacts, validateDescription, DESCRIPTION_LENGTHS, type DescriptionInput } from "./schema";
import { defaultAiFeatureMap, emptyAiFeatureMap, AI_FEATURES } from "@/lib/ai/features/keys";
import { DEFAULT_AI_CREDIT_COSTS } from "@/lib/ai/credits/credits";

const input: DescriptionInput = { fields: { property_type: "apartment", rooms: 2, usable_surface: 65, sale_price: 80000, sale_currency: "EUR", address: "Strada Secretă 9", city: "Brașov", title: "Apartament 2 camere" }, selected: ["property_type", "rooms", "usable_surface", "city", "title"], images: [], tone: "professional", length: "medium" };
const content = { title: "Apartament cu 2 camere", description: "Apartament cu 2 camere și 65 mp utili în Brașov.", visuals: [] };
function provider(results: typeof content[]): AIProvider {
  let i = 0;
  return { id: "gemini", model: "test", supportsTools: false, generate: vi.fn(async () => ({ text: JSON.stringify(results[Math.min(i++, results.length - 1)]), toolCalls: [], inputTokens: 100, outputTokens: 30 })) };
}
function deps() {
  const rpc = vi.fn(async (name: string) => ({ data: name === "ai_credit_reserve" ? "reservation" : null, error: null }));
  const insert = vi.fn(async () => ({ error: null }));
  return { rpc, insert, options: { creditClient: { rpc }, usageClient: { from: () => ({ insert }) } } };
}
describe("faptele alese și opțiunile", () => {
  it("trimite numai faptele bifate, fără preț/adresă/contact sau descrierea veche", () => {
    const request = buildDescriptionRequest({ ...input, fields: { ...input.fields, phone: "CONTACT_PRIVAT", description: "TEXT_NESELECTAT" } });
    const text = JSON.stringify(request);
    expect(text).toContain('65');
    expect(text).not.toContain('80000');
    expect(text).not.toContain('Secretă');
    expect(text).not.toContain('CONTACT_PRIVAT');
    expect(text).not.toContain('TEXT_NESELECTAT');
    expect(selectedDescriptionFacts(input).sale_currency).toBeUndefined();
  });
  it("prețul și adresa sunt debifate implicit, restul completate sunt bifate", () => {
    const options = descriptionFieldOptions(input.fields);
    expect(options.find(f => f.key === "sale_price")?.checked).toBe(false);
    expect(options.find(f => f.key === "address")?.checked).toBe(false);
    expect(options.find(f => f.key === "rooms")?.checked).toBe(true);
  });
  it("titlul ales nu poate introduce prețul debifat", () => {
    const request = buildDescriptionRequest({ ...input, fields: { ...input.fields, title: "Apartament 2 camere, 80000 euro" } });
    expect(request.messages[0]?.content).not.toContain("80000");
  });
  it("prețul ales include explicit moneda sa", () => {
    expect(selectedDescriptionFacts({ ...input, selected: [...input.selected, "sale_price"] })).toMatchObject({ sale_price: 80000, sale_currency: "EUR" });
  });
  it("adresa și etajul ales pot păstra cifrele lor explicite", () => {
    const facts = selectedDescriptionFacts({ ...input, fields: { address: "Strada Soarelui 9", floor_label: "Etaj 2" }, selected: ["address", "floor_label"] });
    expect(validateDescription({ title: "Locuință", description: "Etajul 2, Strada Soarelui 9", visuals: [] }, facts, 0).valid).toBe(true);
  });
  it("păstrează pragurile cerute de lungime", () => {
    expect(DESCRIPTION_LENGTHS).toEqual({ short: 600, medium: 1200, long: 2000 });
  });
  it("noua funcție este implicit pornită și disponibilă separat în SuperAdmin", () => {
    expect(defaultAiFeatureMap().ai_description).toBe(true);
    expect(emptyAiFeatureMap().ai_description).toBe(false);
    expect(AI_FEATURES.some(f => f.key === "ai_description")).toBe(true);
  });
});
describe("verificarea faptelor", () => {
  it("respinge un număr de camere nebifat, inclusiv scris cu litere", () => {
    const facts = selectedDescriptionFacts({ ...input, selected: ["property_type"] });
    expect(validateDescription({ ...content, description: "Apartament cu două camere" }, facts, 0).valid).toBe(false);
  });
  it("prețul nebifat este respins chiar dacă coincide cu o suprafață aleasă", () => {
    expect(validateDescription({ ...content, description: "Preț 65 euro" }, selectedDescriptionFacts(input), 0).valid).toBe(false);
  });
  it.each(["Sună la 0722333444", "Scrie la agent@example.test", "Publicat pe HomeZZ", "Cea mai bună investiție", "Pe strada Soarelui 7"])("respinge contactul, portalul, superlativele și adresa nealeasă: %s", text => {
    expect(validateDescription({ ...content, description: text }, selectedDescriptionFacts(input), 0).valid).toBe(false);
  });
  it("vizualul permis poate descrie mobilierul, nu poate autoriza camere/suprafețe", () => {
    const visuals = [{ photoIndex: 0, kind: "furniture" as const, value: "Mobilat" }];
    expect(validateDescription({ title: "Locuință", description: "Interior mobilat.", visuals }, {}, 1).valid).toBe(true);
    expect(validateDescription({ title: "Locuință", description: "Interior mobilat, 3 camere și 80 mp.", visuals }, {}, 1).valid).toBe(false);
    expect(validateDescription({ title: "Locuință", description: "Interior mobilat.", visuals }, {}, 0).valid).toBe(false);
  });
  it("o observație despre centrală nu poate fi inventată ca vizual", () => {
    expect(validateDescription({ title: "Locuință", description: "Are centrală proprie.", visuals: [{ photoIndex: 0, kind: "furniture", value: "Centrală proprie" }] }, {}, 1).valid).toBe(false);
  });
});
describe("generare cu rezervare unică și jurnal", () => {
  it("regenerează o singură dată un fapt neales și înregistrează un eveniment fără conținut", async () => {
    const p = provider([{ ...content, description: "Apartament cu 3 camere" }, content]);
    const d = deps();
    const result = await generateDescription({ organizationId: "org", userId: "agent" }, p, input, d.options);
    expect(result.ok && result.valid).toBe(true);
    expect(p.generate).toHaveBeenCalledTimes(2);
    expect(d.rpc.mock.calls.filter(c => c[0] === "ai_credit_reserve")).toHaveLength(1);
    expect(d.rpc).toHaveBeenCalledWith("ai_credit_reserve", expect.objectContaining({ p_action: "listing_autofill" }));
    expect(DEFAULT_AI_CREDIT_COSTS.listing_autofill).toBe(5);
    expect(d.insert).toHaveBeenCalledOnce();
    expect(d.insert).toHaveBeenCalledWith(expect.objectContaining({ capability: "ai_description", success: true, input_tokens: 200, output_tokens: 60 }));
    expect(JSON.stringify(d.insert.mock.calls)).not.toContain("65 mp");
  });
  it("după două răspunsuri invalide afișează avertisment și restituie creditele", async () => {
    const p = provider([{ ...content, description: "3 camere" }]);
    const d = deps();
    const result = await generateDescription({ organizationId: "org", userId: "agent" }, p, input, d.options);
    expect(result.ok && result.valid).toBe(false);
    expect(result.ok && result.warnings.length > 0).toBe(true);
    expect(p.generate).toHaveBeenCalledTimes(2);
    expect(d.rpc).toHaveBeenCalledWith("ai_credit_settle", { p_id: "reservation", p_success: false });
  });
});
describe("aplicare numai în formular", () => {
  it("Înlocuiește propune exact titlul și descrierea, fără alte câmpuri", () => {
    expect(applyDescriptionPreview({ title: "Vechi", description: "Veche" }, content, "replace")).toEqual({ title: content.title, description: content.description });
  });
  it("Adaugă la final păstrează titlul și descrierea existente", () => {
    expect(applyDescriptionPreview({ title: "Vechi", description: "Veche" }, content, "append")).toEqual({ title: "Vechi", description: `Veche\n\n${content.description}` });
  });
});