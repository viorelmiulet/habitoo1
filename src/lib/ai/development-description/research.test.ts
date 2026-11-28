import { describe, expect, it } from "vitest";
import type { AiGenerateResult } from "@/lib/ai/providers/types";
import { parseGeminiResponse } from "@/lib/ai/providers/gemini.parse";
import { toGeminiTools } from "@/lib/ai/providers/gemini.server";
import { developmentResearchFactConflicts, developmentTextIssue, parseGroundedDevelopmentResearch, sanitizeDevelopmentResearchFacts } from "./research";

const fields = { name: "Aurora", developer_name: "Dezvoltator Aurora", developer_website: "https://developer.example", city: "Brașov", total_units: 120, buildings_count: 3, delivery_date: "2028-06-01" };
function grounded(fact: string, sources = [{ uri: "https://developer.example/aurora", title: "Dezvoltator Aurora — proiect" }]): AiGenerateResult {
  const text = JSON.stringify({ facts: [fact] });
  const start = text.indexOf(fact);
  return { text, toolCalls: [], inputTokens: 10, outputTokens: 10, grounding: {
    sources,
    supports: [{ startIndex: start, endIndex: start + fact.length, text: fact, sourceIndices: sources.map((_, index) => index) }],
  } };
}

describe("cercetarea publică a ansamblului", () => {
  it("activează Google Search numai la cerere și păstrează grounding-ul", () => {
    expect(toGeminiTools([], false)).toEqual([]);
    expect(toGeminiTools([], true)).toEqual([{ googleSearch: {} }]);
    const parsed = parseGeminiResponse({ candidates: [{ content: { parts: [{ text: "OK" }] }, groundingMetadata: {
      groundingChunks: [{ web: { uri: "https://developer.example/aurora", title: "Aurora" } }],
      groundingSupports: [{ segment: { startIndex: 0, endIndex: 2, text: "OK" }, groundingChunkIndices: [0] }],
    } }] });
    expect(parsed.grounding?.sources[0]?.uri).toBe("https://developer.example/aurora");
    expect(parsed.grounding?.supports[0]?.sourceIndices).toEqual([0]);
  });
  it("acceptă o informație legată de sursa oficială", () => {
    expect(parseGroundedDevelopmentResearch(grounded("Parcul Central este în apropiere."), fields)).toEqual([{ text: "Parcul Central este în apropiere.", sources: [{ url: "https://developer.example/aurora", title: "Dezvoltator Aurora — proiect" }] }]);
  });
  it.each(["Apartamente de la 90000 euro.", "Sună la 0722333444 pentru detalii.", "Anunț publicat pe Imobiliare.ro."])("elimina prețul, contactul și portalul: %s", fact => {
    expect(developmentTextIssue(fact)).not.toBeNull();
    expect(parseGroundedDevelopmentResearch(grounded(fact), fields)).toEqual([]);
  });
  it("ignoră informația care contrazice câmpurile Habitoo", () => {
    const fact = "Ansamblul are 150 de unități.";
    expect(developmentResearchFactConflicts(fact, fields)).toBe(true);
    expect(parseGroundedDevelopmentResearch(grounded(fact), fields)).toEqual([]);
    expect(developmentResearchFactConflicts("Ansamblul are 120 de unități.", fields)).toBe(false);
    expect(developmentResearchFactConflicts("Livrarea este estimată pentru 2027.", fields)).toBe(true);
  });
  it("nu folosește o singură sursă slabă, dar acceptă două domenii independente", () => {
    const fact = "Parcul Central este în apropiere.";
    const weak = [{ uri: "https://news.example/aurora", title: "Știri locale" }];
    expect(parseGroundedDevelopmentResearch(grounded(fact, weak), fields)).toEqual([]);
    const independent = [...weak, { uri: "https://architecture.example/aurora", title: "Arhitectură locală" }];
    expect(parseGroundedDevelopmentResearch(grounded(fact, independent), fields)[0]?.sources).toHaveLength(2);
  });
  it("refiltrare la regenerare: sursele blocate și faptele contradictorii nu pot fi reintroduse", () => {
    expect(sanitizeDevelopmentResearchFacts([{ text: "Ansamblul are 150 de unități.", sources: [{ url: "https://developer.example/aurora", title: "Dezvoltator Aurora" }] }], fields)).toEqual([]);
    expect(sanitizeDevelopmentResearchFacts([{ text: "Parc în apropiere.", sources: [{ url: "https://imobiliare.ro/anunt", title: "Portal" }] }], fields)).toEqual([]);
  });
});
