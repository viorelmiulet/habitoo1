import { describe, expect, it, vi } from "vitest";
import type { AIProvider } from "@/lib/ai/providers/types";
import { buildDescriptionRequest, generateDescription } from "./generate.server";
import type { DescriptionInput } from "./schema";

const portal = { id: "homezz", name: "HomeZZ", titleMax: 60, descriptionMax: 5000, avoidTexts: [{ title: "Titlu general", description: "Descriere generală" }], sourceDescription: "Apartament luminos cu bucătărie mobilată.", locationPrecise: false, development: { name: "Ansamblu Nord", amenities: ["loc de joacă"] } };
const input: DescriptionInput = { fields: { property_type: "apartment", rooms: 2, usable_surface: 65, sale_price: 90000, address: "Strada Privată 9", utilities: ["Curent electric"], features: ["balcon"], title: "Titlu general" }, selected: ["property_type", "rooms", "usable_surface", "sale_price", "address", "utilities", "features"], images: [{ mimeType: "image/jpeg", base64: "Zm90bw==" }], tone: "professional", length: "medium", portal };
const unique = { title: "Apartament luminos cu două camere", description: "Apartament cu 2 camere și 65 mp utili, într-o configurare practică.", visuals: [] };
function provider(texts: typeof unique[]): AIProvider {
  let index = 0;
  return { id: "gemini", model: "test", supportsTools: false, generate: vi.fn(async () => ({ text: JSON.stringify(texts[Math.min(index++, texts.length - 1)]), toolCalls: [], inputTokens: 10, outputTokens: 10 })) };
}
function deps() {
  const rpc = vi.fn(async (name: string) => ({ data: name === "ai_credit_reserve" ? "reservation" : null, error: null }));
  const insert = vi.fn(async () => ({ error: null }));
  return { rpc, insert, options: { creditClient: { rpc }, usageClient: { from: () => ({ insert }) } } };
}
describe("generarea pentru un portal", () => {
  it("primește limitele portalului și numai faptele bifate, fără prețul nebifat", () => {
    const request = buildDescriptionRequest(input);
    const serialized = JSON.stringify(request);
    expect(serialized).toContain("maximum 60");
    expect(serialized).toContain("maximum 5000");
    expect(serialized).toContain("altă structură");
    expect(serialized).toContain("65");
    expect(serialized).toContain("Apartament luminos cu bucătărie mobilată");
    expect(serialized).toContain("Curent electric");
    expect(serialized).toContain("balcon");
    expect(serialized).toContain("Ansamblu Nord");
    expect(serialized).toContain("creează un titlu și o descriere noi, nu o reformulare");
    expect(serialized).toContain("nu include strada, numărul sau adresa exactă");
    expect(request.messages[0]?.attachments).toHaveLength(1);
    expect(request.messages[0]?.content).not.toContain("90000");
    expect(request.messages[0]?.content).not.toContain("Strada Privată");
  });
  it("respinge prețul și adresa privată chiar dacă sunt bifate greșit pentru portal", async () => {
    const p = provider([{ ...unique, description: "Preț 90000 EUR, Strada Privată 9." }, unique]);
    const d = deps();
    const result = await generateDescription({ organizationId: "org", userId: "agent" }, p, input, d.options);
    expect(result.ok && result.valid).toBe(true);
    expect(p.generate).toHaveBeenCalledTimes(2);
  });
  it("regenerează textul identic cu cel general și păstrează o singură rezervare de credite", async () => {
    const p = provider([{ title: "Titlu general", description: "Descriere generală", visuals: [] }, unique]);
    const d = deps();
    const result = await generateDescription({ organizationId: "org", userId: "agent" }, p, input, d.options);
    expect(result.ok && result.valid).toBe(true);
    expect(p.generate).toHaveBeenCalledTimes(2);
    expect(d.rpc.mock.calls.filter(call => call[0] === "ai_credit_reserve")).toHaveLength(1);
    expect(d.insert).toHaveBeenCalledWith(expect.objectContaining({ capability: "ai_description", extra_info: expect.objectContaining({ portal_key: "homezz" }) }));
  });
  it("respinge textul peste limita portalului după o regenerare", async () => {
    const p = provider([{ ...unique, title: "x".repeat(61) }]);
    const d = deps();
    const result = await generateDescription({ organizationId: "org", userId: "agent" }, p, input, d.options);
    expect(result.ok && !result.valid && result.warnings.some(w => w.includes("60"))).toBe(true);
    expect(p.generate).toHaveBeenCalledTimes(2);
    expect(d.rpc).toHaveBeenCalledWith("ai_credit_settle", { p_id: "reservation", p_success: false });
  });
});
