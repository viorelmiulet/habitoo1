/**
 * Parsarea răspunsului Gemini, separată de rețea ca să poată fi testată.
 * Un răspuns care nu respectă forma așteptată este o eroare explicită, nu un
 * răspuns gol prezentat utilizatorului ca rezultat valid.
 */
import { AiProviderError, type AiGenerateResult } from "./types";

type GeminiPart = {
  text?: unknown;
  functionCall?: { name?: unknown; args?: unknown };
  /** Semnătura de raționament: trebuie retrimisă la turul următor. */
  thoughtSignature?: unknown;
};

type GeminiGrounding = {
  groundingChunks?: { web?: { uri?: unknown; title?: unknown } }[];
  groundingSupports?: {
    segment?: { startIndex?: unknown; endIndex?: unknown; text?: unknown };
    groundingChunkIndices?: unknown;
  }[];
};

type GeminiPayload = {
  candidates?: { content?: { parts?: GeminiPart[] }; finishReason?: unknown; groundingMetadata?: GeminiGrounding }[];
  usageMetadata?: { promptTokenCount?: unknown; candidatesTokenCount?: unknown; thoughtsTokenCount?: unknown; cachedContentTokenCount?: unknown };
  promptFeedback?: { blockReason?: unknown };
};

function num(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function parseGrounding(raw: GeminiGrounding | undefined): AiGenerateResult["grounding"] {
  if (!raw) return undefined;
  const sources = (raw.groundingChunks ?? []).flatMap(chunk => {
    const uri = chunk.web?.uri;
    const title = chunk.web?.title;
    return typeof uri === "string" && /^https:\/\//i.test(uri)
      ? [{ uri, title: typeof title === "string" ? title : uri }]
      : [];
  });
  const supports = (raw.groundingSupports ?? []).map(support => ({
    startIndex: num(support.segment?.startIndex),
    endIndex: num(support.segment?.endIndex),
    text: typeof support.segment?.text === "string" ? support.segment.text : "",
    sourceIndices: Array.isArray(support.groundingChunkIndices)
      ? support.groundingChunkIndices.filter((index): index is number => typeof index === "number" && Number.isInteger(index) && index >= 0)
      : [],
  }));
  return { sources, supports };
}

export function parseGeminiResponse(payload: unknown): AiGenerateResult {
  if (payload === null || typeof payload !== "object") {
    throw new AiProviderError("Răspuns AI invalid.");
  }
  const data = payload as GeminiPayload;

  if (typeof data.promptFeedback?.blockReason === "string") {
    throw new AiProviderError("Cererea a fost blocată de filtrele de siguranță ale providerului.");
  }

  const candidate = Array.isArray(data.candidates) ? data.candidates[0] : undefined;
  const parts = candidate?.content?.parts;
  // Modelele cu raționament pot consuma tot bugetul de tokeni fără să emită
  // conținut: mesaj explicit, nu „răspuns invalid”.
  if (candidate?.finishReason === "MAX_TOKENS" && !Array.isArray(parts)) {
    throw new AiProviderError("Răspunsul AI a depășit limita de lungime. Reformulează cererea mai scurt.");
  }
  if (!candidate || !Array.isArray(parts)) {
    throw new AiProviderError("Răspuns AI invalid.");
  }

  let text = "";
  const toolCalls: AiGenerateResult["toolCalls"] = [];
  for (const part of parts) {
    if (typeof part?.text === "string") text += part.text;
    const call = part?.functionCall;
    if (call && typeof call.name === "string" && call.name !== "") {
      const args =
        call.args !== null && typeof call.args === "object" && !Array.isArray(call.args)
          ? (call.args as Record<string, unknown>)
          : {};
      toolCalls.push({
        name: call.name,
        arguments: args,
        signature: typeof part.thoughtSignature === "string" ? part.thoughtSignature : null,
      });
    }
  }

  const truncated = candidate.finishReason === "MAX_TOKENS";
  if (text.trim() === "" && toolCalls.length === 0) {
    if (truncated) throw new AiProviderError("Răspunsul AI a depășit limita de lungime. Reformulează cererea mai scurt.");
    throw new AiProviderError("Răspuns AI invalid.");
  }

  return {
    text: text.trim(),
    toolCalls,
    inputTokens: num(data.usageMetadata?.promptTokenCount),
    outputTokens: num(data.usageMetadata?.candidatesTokenCount),
    // Gemini raportează gândirea și partea citită din memorie separat; lipsa lor rămâne `null`, nu zero.
    thinkingTokens: num(data.usageMetadata?.thoughtsTokenCount),
    cachedTokens: num(data.usageMetadata?.cachedContentTokenCount),
    ...(truncated ? { truncated: true } : {}),
    ...(candidate.groundingMetadata ? { grounding: parseGrounding(candidate.groundingMetadata) } : {}),
  };
}
