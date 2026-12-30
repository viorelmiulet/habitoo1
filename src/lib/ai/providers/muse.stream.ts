/**
 * MU1 — citirea răspunsului Muse venit pe bucăți (SSE, format compatibil OpenAI), fără rețea.
 * Textul pleacă mai departe pe măsură ce sosește; `finish()` întoarce același obiect ca un răspuns primit dintr-o dată,
 * ca să treacă prin aceleași verificări (`parseMuseResponse`).
 */
import { AiProviderError } from "./types";

type Call = { id: string; name: string; arguments: string };

export function createMuseStream(onText: (delta: string) => void) {
  const decoder = new TextDecoder();
  let buffer = "", text = "", finish: string | null = null, usage: unknown = null, sawChunk = false;
  const calls: Call[] = [];

  const event = (data: string) => {
    if (!data || data === "[DONE]") return;
    let chunk: Record<string, unknown>;
    try { chunk = JSON.parse(data) as Record<string, unknown>; } catch { return; }
    // Eroare trimisă în mijlocul răspunsului: codul spune dacă merită reluat; mesajul nu se păstrează.
    const error = (chunk["type"] === "error" ? chunk : chunk["error"]) as Record<string, unknown> | undefined;
    if (error && typeof error === "object") {
      const code = String(error["code"] ?? error["type"] ?? "");
      const limited = /rate_limit/.test(code);
      throw new AiProviderError("Providerul AI a întrerupt răspunsul.", limited ? 429 : 503, true);
    }
    sawChunk = true;
    if (chunk["usage"] && typeof chunk["usage"] === "object") usage = chunk["usage"];
    const choice = Array.isArray(chunk["choices"]) ? (chunk["choices"][0] as Record<string, unknown> | undefined) : undefined;
    if (!choice) return;
    if (typeof choice["finish_reason"] === "string") finish = choice["finish_reason"];
    const delta = choice["delta"] as Record<string, unknown> | undefined;
    if (!delta) return;
    if (typeof delta["content"] === "string" && delta["content"]) { text += delta["content"]; onText(delta["content"]); }
    for (const raw of Array.isArray(delta["tool_calls"]) ? (delta["tool_calls"] as Record<string, unknown>[]) : []) {
      const index = typeof raw["index"] === "number" ? raw["index"] : calls.length;
      const call = (calls[index] ??= { id: "", name: "", arguments: "" });
      const fn = raw["function"] as Record<string, unknown> | undefined;
      if (typeof raw["id"] === "string" && raw["id"]) call.id = raw["id"];
      if (typeof fn?.["name"] === "string" && fn["name"]) call.name = fn["name"];
      if (typeof fn?.["arguments"] === "string") call.arguments += fn["arguments"];
    }
  };

  const drain = (last: boolean) => {
    const lines = buffer.split(/\r?\n/);
    buffer = last ? "" : (lines.pop() ?? "");
    for (const line of lines) if (line.startsWith("data:")) event(line.slice(5).trim());
  };

  return {
    push(bytes: Uint8Array) { buffer += decoder.decode(bytes, { stream: true }); drain(false); },
    finish(): unknown {
      buffer += decoder.decode();
      drain(true);
      if (!sawChunk) throw new AiProviderError("Răspuns AI invalid.");
      return {
        choices: [{
          finish_reason: finish,
          message: {
            role: "assistant", content: text,
            ...(calls.length ? { tool_calls: calls.filter(Boolean).map((c) => ({ id: c.id, type: "function", function: { name: c.name, arguments: c.arguments } })) } : {}),
          },
        }],
        ...(usage ? { usage } : {}),
      };
    },
  };
}
