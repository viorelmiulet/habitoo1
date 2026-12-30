/**
 * Răspunsul Gemini primit pe bucăți (`streamGenerateContent?alt=sse`), separat de rețea ca să poată fi testat.
 *
 * Bucățile pot tăia oriunde: în mijlocul unei linii `data:` sau al unui caracter cu diacritice. Decodorul ține octeții
 * neterminați, iar cititorul ține linia neterminată. Textul pleacă mai departe pe măsură ce vine; gândirea modelului
 * (`thought: true`) nu este text de răspuns. La final rezultă un singur răspuns, în forma celui primit dintr-o dată.
 */
type Part = { text?: unknown; thought?: unknown; functionCall?: unknown; thoughtSignature?: unknown };
type Chunk = {
  candidates?: { content?: { parts?: Part[] }; finishReason?: unknown; groundingMetadata?: unknown }[];
  usageMetadata?: unknown;
  promptFeedback?: unknown;
};

export function createGeminiStream(onText: (delta: string) => void): { push: (bytes: Uint8Array) => void; finish: () => unknown } {
  const decoder = new TextDecoder("utf-8");
  let buffer = "";
  const parts: Part[] = [];
  let seen = false;
  let finishReason: unknown;
  let groundingMetadata: unknown;
  let usageMetadata: unknown;
  let promptFeedback: unknown;

  const take = (chunk: Chunk) => {
    seen = true;
    if (chunk.usageMetadata !== undefined) usageMetadata = chunk.usageMetadata;
    if (chunk.promptFeedback !== undefined) promptFeedback = chunk.promptFeedback;
    const candidate = Array.isArray(chunk.candidates) ? chunk.candidates[0] : undefined;
    if (!candidate) return;
    if (candidate.finishReason !== undefined) finishReason = candidate.finishReason;
    if (candidate.groundingMetadata !== undefined) groundingMetadata = candidate.groundingMetadata;
    for (const part of candidate.content?.parts ?? []) {
      if (part === null || typeof part !== "object") continue;
      if (part.thought === true) continue;
      const last = parts[parts.length - 1];
      // Textul unui răspuns vine în mai multe bucăți: se adună într-o singură parte, ca la răspunsul întreg.
      if (typeof part.text === "string" && part.functionCall === undefined) {
        if (part.text !== "") onText(part.text);
        if (last && typeof last.text === "string" && last.functionCall === undefined) {
          last.text += part.text;
          if (part.thoughtSignature !== undefined) last.thoughtSignature = part.thoughtSignature;
        } else parts.push({ ...part });
        continue;
      }
      parts.push({ ...part });
    }
  };

  const line = (raw: string) => {
    const text = raw.replace(/\r$/, "");
    if (!text.startsWith("data:")) return;
    const body = text.slice(5).trim();
    if (body === "" || body === "[DONE]") return;
    try {
      const chunk = JSON.parse(body) as Chunk;
      if (chunk !== null && typeof chunk === "object") take(chunk);
    } catch {
      /* O linie necitibilă nu oprește răspunsul: la final contează dacă a rămas ceva valid. */
    }
  };

  const drain = () => {
    let at = buffer.indexOf("\n");
    while (at >= 0) {
      line(buffer.slice(0, at));
      buffer = buffer.slice(at + 1);
      at = buffer.indexOf("\n");
    }
  };

  return {
    push(bytes) {
      buffer += decoder.decode(bytes, { stream: true });
      drain();
    },
    finish() {
      buffer += decoder.decode();
      drain();
      line(buffer);
      buffer = "";
      if (!seen) return null;
      return {
        ...(promptFeedback === undefined ? {} : { promptFeedback }),
        // Fără nicio parte, răspunsul rămâne fără `parts`, ca verificările de formă să-l trateze ca pe unul gol.
        candidates: [{ ...(parts.length > 0 ? { content: { parts } } : {}), ...(finishReason === undefined ? {} : { finishReason }), ...(groundingMetadata === undefined ? {} : { groundingMetadata }) }],
        ...(usageMetadata === undefined ? {} : { usageMetadata }),
      };
    },
  };
}
