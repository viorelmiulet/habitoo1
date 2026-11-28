import { describe, expect, it, vi } from "vitest";
import { AiProviderError, type AiGenerateRequest, type AiGenerateResult } from "@/lib/ai/providers/types";
import { DEFAULT_AI_CREDIT_COSTS } from "@/lib/ai/credits/credits";
import { generateDevelopmentDescription, buildDevelopmentDescriptionRequest } from "./generate.server";
import type { DevelopmentDescriptionInput } from "./schema";

const input: DevelopmentDescriptionInput = {
  fields: { name: "Aurora", developer_name: "Dezvoltator Aurora", developer_website: "https://developer.example", city: "Brașov", total_units: 120, price_from: 90000 },
  selected: ["name", "city", "total_units"], images: [], tone: "professional", length: "medium", research: false, researchMode: "search", researchFacts: [],
};
const fact = "Parcul Central este în apropiere.";
const researchText = JSON.stringify({ facts: [fact] });
const researchResponse: AiGenerateResult = { text: researchText, toolCalls: [], inputTokens: 20, outputTokens: 10, grounding: {
  sources: [{ uri: "https://developer.example/aurora", title: "Dezvoltator Aurora — proiect" }],
  supports: [{ startIndex: researchText.indexOf(fact), endIndex: researchText.indexOf(fact) + fact.length, text: fact, sourceIndices: [0] }],
} };
function descriptionResponse(description = "Ansamblul Aurora are 120 de unități în Brașov."): AiGenerateResult {
  return { text: JSON.stringify({ description, visuals: [] }), toolCalls: [], inputTokens: 30, outputTokens: 20 };
}
function provider(handler: (request: AiGenerateRequest, call: number) => AiGenerateResult) {
  let calls = 0;
  return { id: "gemini", model: "test", supportsTools: true, generate: vi.fn(async (request: AiGenerateRequest) => handler(request, ++calls)) };
}
function deps() {
  const rpc = vi.fn(async (name: string) => ({ data: name === "ai_credit_reserve" ? "reservation" : null, error: null }));
  const insert = vi.fn(async () => ({ error: null }));
  return { rpc, insert, options: { creditClient: { rpc }, usageClient: { from: () => ({ insert }) } } };
}

describe("generarea descrierii ansamblului", () => {
  it("fără bifa de cercetare nu face niciun apel Google Search și costă 5 credite", async () => {
    const p = provider(() => descriptionResponse()); const d = deps();
    const result = await generateDevelopmentDescription({ organizationId: "org", userId: "agent" }, p, input, d.options);
    expect(result.ok).toBe(true);
    expect(p.generate).toHaveBeenCalledOnce();
    expect((p.generate.mock.calls[0]?.[0] as AiGenerateRequest | undefined)?.googleSearch).not.toBe(true);
    expect(d.rpc).toHaveBeenCalledWith("ai_credit_reserve", expect.objectContaining({ p_action: "listing_autofill" }));
    expect(d.insert).toHaveBeenCalledWith(expect.objectContaining({ extra_info: expect.objectContaining({ research: false, research_source_count: 0 }) }));
    expect(DEFAULT_AI_CREDIT_COSTS.listing_autofill).toBe(5);
  });
  it("cu cercetare folosește sursa doar ca dovadă, nu în descriere, și costă 10 credite", async () => {
    const p = provider(request => request.googleSearch ? researchResponse : descriptionResponse()); const d = deps();
    const result = await generateDevelopmentDescription({ organizationId: "org", userId: "agent" }, p, { ...input, research: true }, d.options);
    expect(p.generate).toHaveBeenCalledTimes(2);
    expect(result.ok && result.content.description).not.toContain("https://");
    expect(result.ok && result.researchFacts[0]?.sources[0]?.url).toBe("https://developer.example/aurora");
    const generationCall = p.generate.mock.calls.find(call => !(call[0] as AiGenerateRequest).googleSearch)?.[0] as AiGenerateRequest;
    expect(JSON.stringify(generationCall)).toContain(fact);
    expect(JSON.stringify(generationCall)).not.toContain("https://developer.example");
    expect(d.rpc).toHaveBeenCalledWith("ai_credit_reserve", expect.objectContaining({ p_action: "development_description_research" }));
    expect(DEFAULT_AI_CREDIT_COSTS.development_description_research).toBe(10);
    expect(d.insert).toHaveBeenCalledWith(expect.objectContaining({ tool_calls: 1, extra_info: expect.objectContaining({ research: true, research_source_count: 1 }) }));
  });
  it("un eșec al cercetării continuă cu generarea doar din datele Habitoo", async () => {
    const p = provider(request => {
      if (request.googleSearch) throw new AiProviderError("indisponibil", 500, true);
      return descriptionResponse();
    });
    const result = await generateDevelopmentDescription({ organizationId: "org", userId: "agent" }, p, { ...input, research: true }, deps().options);
    expect(result.ok && result.valid).toBe(true);
    expect(result.ok && result.researchFacts).toEqual([]);
    expect(result.ok && result.researchMessage).toContain("doar din datele din Habitoo");
    expect(result.ok && result.warnings.some(warning => warning.includes("Cercetarea publică a eșuat"))).toBe(true);
  });
  it("un fapt neacceptat declanșează exact o regenerare", async () => {
    const p = provider((_request, call) => descriptionResponse(call === 1 ? "Ansamblul are 3 unități." : "Ansamblul Aurora are 120 de unități în Brașov."));
    const d = deps();
    const result = await generateDevelopmentDescription({ organizationId: "org", userId: "agent" }, p, input, d.options);
    expect(result.ok && result.valid).toBe(true);
    expect(p.generate).toHaveBeenCalledTimes(2);
    expect(d.rpc.mock.calls.filter(call => call[0] === "ai_credit_reserve")).toHaveLength(1);
  });
  it("prețul din formular nu este trimis, iar lista de surse nu face parte din promptul descriptive", () => {
    const request = buildDevelopmentDescriptionRequest(input, [{ text: fact, sources: [{ url: "https://developer.example/aurora", title: "Sursă" }] }]);
    expect(JSON.stringify(request)).not.toContain("90000");
    expect(JSON.stringify(request)).not.toContain("developer.example/aurora");
  });
});
