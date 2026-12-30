/**
 * MuseProvider — Muse prin Meta Model API (`https://api.meta.ai/v1`, Chat Completions, compatibil OpenAI).
 *
 * Cheia vine doar din secretul de server `META_MODEL_API_KEY`; nu ajunge în loguri, răspunsuri sau audit.
 * Se acceptă numai modelele din nivelul Standard (`museModelProblem`). După documentația Meta:
 * - modelele raționează mereu: `reasoning_effort` mic, niciodată „none”;
 * - `tool_choice` acceptă doar „auto”, deci nu se trimite; „fără instrumente” = cerere fără `tools`;
 * - `temperature`, `top_p`, `stop`, `n`, `logprobs`, penalizările nu se trimit;
 * - limita de ieșire include și raționamentul, deci primește o rezervă peste limita cerută de apelant;
 * - semnăturile de raționament Gemini nu se trimit, iar Muse nu emite unele de retrimis.
 */
import {
  AiProviderError, AiStoppedError,
  type AIProvider, type AiGenerateRequest, type AiGenerateResult, type AiProviderMessage,
} from "./types";
import { MUSE_DEFAULT_MODEL, museModelProblem } from "./models";
import { createMuseStream } from "./muse.stream";

export const MUSE_BASE_URL = "https://api.meta.ai/v1";
export const MUSE_MAX_OUTPUT_TOKENS = 2048;
/** Tokenii de raționament se scad din aceeași limită; rezerva îi acoperă la efort mic. */
export const MUSE_REASONING_HEADROOM = 2048;
export const MUSE_TIMEOUT_MS = 60_000;
export const MUSE_REASONING_EFFORT = "low";
export const MUSE_RETRY_503_DELAY_MS = 1500;

type MuseMessage = Record<string, unknown>;

/** Identificatorul unui apel: 1–64 de caractere, cum cere API-ul. */
function callId(raw: string | undefined, index: number): string {
  const clean = (raw ?? "").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 64);
  return clean || `call_${index}`;
}

/** Fișierele pe care Muse le poate primi în cerere: imagini și PDF. */
export const museAcceptsAttachment = (mimeType: string): boolean => mimeType.startsWith("image/") || mimeType === "application/pdf";

/** De ce nu poate Muse servi cererea; null = poate. Regula este verificată și înainte de apel, în registry. */
export function museCannotServe(request: Pick<AiGenerateRequest, "googleSearch" | "messages">): string | null {
  if (request.googleSearch) return "căutarea Google există doar la Gemini";
  for (const m of request.messages)
    if (m.role === "user" && (m.attachments ?? []).some((a) => !museAcceptsAttachment(a.mimeType))) return "tip de fișier neacceptat de Muse";
  return null;
}

/** Mesajele neutre ale gateway-ului, în formatul Chat Completions. Semnăturile altui furnizor nu se trimit. */
export function toMuseMessages(system: string, messages: AiProviderMessage[], detail?: "low" | "high"): MuseMessage[] {
  // Rolul „developer” este cel recomandat de Meta pentru instrucțiuni.
  const result: MuseMessage[] = [{ role: "developer", content: system }];
  const pending = new Map<string, string[]>();
  let counter = 0;
  for (const message of messages) {
    if (message.role === "user") {
      const files = message.attachments ?? [];
      if (files.some((a) => !museAcceptsAttachment(a.mimeType))) throw new AiProviderError("Muse nu acceptă acest tip de fișier.");
      result.push({
        role: "user",
        content: files.length
          ? [
              { type: "text", text: message.content },
              ...files.map((a) => {
                const url = `data:${a.mimeType};base64,${a.base64}`;
                if (a.mimeType === "application/pdf") return { type: "file", file: { file_data: url, filename: "document.pdf" } };
                const level = a.detail && a.detail !== "auto" ? a.detail : detail;
                return { type: "image_url", image_url: { url, ...(level ? { detail: level } : {}) } };
              }),
            ]
          : message.content,
      });
    } else if (message.role === "assistant") {
      result.push({ role: "assistant", content: message.content });
    } else if (message.role === "assistant_tool_call") {
      const id = callId(message.callId, counter++);
      pending.set(message.toolName, [...(pending.get(message.toolName) ?? []), id]);
      const call = { id, type: "function", function: { name: message.toolName, arguments: JSON.stringify(message.arguments) } };
      const previous = result.at(-1);
      // Apelurile aceluiași răspuns stau în același mesaj; fiecare își primește rezultatul înaintea turului următor.
      if (previous?.["role"] === "assistant" && Array.isArray(previous["tool_calls"])) (previous["tool_calls"] as unknown[]).push(call);
      else result.push({ role: "assistant", content: "", tool_calls: [call] });
    } else {
      const queue = pending.get(message.toolName) ?? [];
      const wanted = message.callId ? callId(message.callId, 0) : null;
      const at = wanted ? queue.indexOf(wanted) : -1;
      const id = at >= 0 ? queue.splice(at, 1)[0]! : queue.shift() ?? wanted ?? callId(undefined, counter++);
      result.push({ role: "tool", tool_call_id: id, content: message.content });
    }
  }
  return result;
}

const count = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** Răspunsul Muse în formatul intern (text, apeluri de instrumente, consum). */
export function parseMuseResponse(payload: unknown): AiGenerateResult {
  if (!payload || typeof payload !== "object") throw new AiProviderError("Răspuns AI invalid.");
  const response = payload as Record<string, unknown>;
  const choice = Array.isArray(response["choices"]) ? (response["choices"][0] as Record<string, unknown> | undefined) : undefined;
  const message = choice?.["message"] as Record<string, unknown> | undefined;
  if (!message) throw new AiProviderError("Răspuns AI invalid.");
  const content = message["content"];
  let text = "";
  if (typeof content === "string") text = content;
  else if (Array.isArray(content))
    text = content.map((part) => (part && typeof part === "object" && typeof (part as Record<string, unknown>)["text"] === "string" ? String((part as Record<string, unknown>)["text"]) : "")).join("");
  const toolCalls: AiGenerateResult["toolCalls"] = [];
  for (const raw of Array.isArray(message["tool_calls"]) ? (message["tool_calls"] as unknown[]) : []) {
    const call = raw as Record<string, unknown> | null;
    const fn = call?.["function"] as Record<string, unknown> | undefined;
    if (!fn || typeof fn["name"] !== "string" || !fn["name"]) throw new AiProviderError("Apel AI invalid.");
    let args: unknown = fn["arguments"];
    if (typeof args === "string") {
      try { args = args.trim() ? JSON.parse(args) : {}; } catch { throw new AiProviderError("Apel AI invalid."); }
    }
    if (!args || typeof args !== "object" || Array.isArray(args)) throw new AiProviderError("Apel AI invalid.");
    toolCalls.push({ name: fn["name"], arguments: args as Record<string, unknown>, ...(typeof call?.["id"] === "string" && call["id"] ? { id: call["id"] as string } : {}) });
  }
  const truncated = choice?.["finish_reason"] === "length";
  if (!text.trim() && toolCalls.length === 0) {
    if (truncated) throw new AiProviderError("Răspunsul AI a depășit limita de lungime.");
    throw new AiProviderError("Serviciul AI nu a putut genera un răspuns.");
  }
  const usage = response["usage"] as Record<string, unknown> | undefined;
  const out = count(usage?.["completion_tokens"]);
  const thinking = count((usage?.["completion_tokens_details"] as Record<string, unknown> | undefined)?.["reasoning_tokens"]);
  const cached = count((usage?.["prompt_tokens_details"] as Record<string, unknown> | undefined)?.["cached_tokens"]);
  return {
    text,
    toolCalls,
    inputTokens: count(usage?.["prompt_tokens"]),
    // Ca la Gemini: tokenii de gândire se raportează separat, nu în cei de ieșire.
    outputTokens: out === null ? null : Math.max(0, out - (thinking ?? 0)),
    ...(thinking === null ? {} : { thinkingTokens: thinking }),
    ...(cached === null ? {} : { cachedTokens: cached }),
    ...(truncated ? { truncated: true } : {}),
  };
}

/** Corpul cererii: numai parametrii pe care Meta îi documentează pentru modelele de raționament. */
export function museRequestBody(model: string, request: AiGenerateRequest): Record<string, unknown> {
  const detail = request.mediaResolution === "low" ? "low" : request.mediaResolution === "high" ? "high" : undefined;
  const tools = request.toolChoice === "none" ? [] : request.tools;
  return {
    model,
    messages: toMuseMessages(request.system, request.messages, detail),
    max_completion_tokens: (request.maxOutputTokens ?? MUSE_MAX_OUTPUT_TOKENS) + MUSE_REASONING_HEADROOM,
    reasoning_effort: request.thinkingLevel ?? MUSE_REASONING_EFFORT,
    ...(tools.length ? { tools: tools.map((tool) => ({ type: "function", function: { name: tool.name, description: tool.description, parameters: tool.parameters } })) } : {}),
    ...(request.responseSchema ? { response_format: { type: "json_schema", json_schema: { name: request.responseSchema.name, schema: request.responseSchema.schema } } } : {}),
    ...(typeof request.onText === "function" ? { stream: true, stream_options: { include_usage: true } } : {}),
  };
}

/** Din corpul unei erori se păstrează numai tipul, codul și parametrul: mesajul poate repeta date din cerere. */
async function errorLabel(response: Response): Promise<string> {
  try {
    const error = ((await response.json()) as { error?: Record<string, unknown> } | null)?.error;
    return [error?.["type"], error?.["code"], error?.["param"]].filter((v) => typeof v === "string" && /^[\w.\-[\]]{1,80}$/.test(v)).join(" ");
  } catch {
    return "";
  }
}

export function createMuseProvider(apiKey: string, model = MUSE_DEFAULT_MODEL, options: { retryDelayMs?: number } = {}): AIProvider {
  const retryDelayMs = options.retryDelayMs ?? MUSE_RETRY_503_DELAY_MS;
  return {
    id: "muse",
    model,
    supportsTools: true,
    supportsImages: true,
    async generate(request: AiGenerateRequest): Promise<AiGenerateResult> {
      // Nivelul Contributor și orice model neverificat sunt refuzate înainte să plece ceva.
      const problem = museModelProblem(model);
      if (problem) throw new AiProviderError(problem, 400, false);
      const cannot = museCannotServe(request);
      if (cannot) throw new AiProviderError(`Muse nu poate servi cererea: ${cannot}.`, 400, false);
      const body = JSON.stringify(museRequestBody(model, request));

      const stop = request.signal;
      const timeout = AbortSignal.timeout(request.timeoutMs ?? MUSE_TIMEOUT_MS);
      const signal = stop ? AbortSignal.any([stop, timeout]) : timeout;
      const streamed = typeof request.onText === "function";
      if (stop?.aborted) throw new AiStoppedError();
      const interrupted = (error: unknown): never => {
        if (stop?.aborted) throw new AiStoppedError();
        const name = (error as { name?: string } | null)?.name;
        if (name === "TimeoutError" || name === "AbortError") throw new AiProviderError("Serviciul AI nu a răspuns în timp util.", 504, true);
        throw new AiProviderError("Serviciul AI nu a putut fi contactat.", undefined, true);
      };

      let response: Response | undefined;
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          response = await fetch(`${MUSE_BASE_URL}/chat/completions`, {
            method: "POST",
            signal,
            headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}`, ...(streamed ? { Accept: "text/event-stream" } : {}) },
            body,
          });
        } catch (error) {
          interrupted(error);
        }
        // O singură reîncercare la supraîncărcare (503), ca la Gemini.
        if (response?.status !== 503 || attempt > 0 || request.retry503 === false) break;
        console.error(`[ai] muse 503 (${model}), reîncerc o dată`);
        await new Promise((resolve) => setTimeout(resolve, retryDelayMs));
      }
      if (!response) throw new AiProviderError("Serviciul AI nu a putut fi contactat.", undefined, true);
      if (!response.ok) {
        console.error(`[ai] muse ${response.status} (${model}) ${await errorLabel(response)}`.trim());
        // Trecătoare: limită de cereri și erori de server. Cererea greșită, cheia, plata și modelul lipsă nu se repetă.
        throw new AiProviderError(`Providerul AI a răspuns cu ${response.status}.`, response.status, response.status === 429 || response.status >= 500);
      }

      if (streamed && response.body) {
        const stream = createMuseStream((delta) => request.onText?.(delta));
        const reader = response.body.getReader();
        try {
          for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            if (value) stream.push(value);
          }
        } catch (error) {
          if (error instanceof AiProviderError) throw error;
          interrupted(error);
        }
        return parseMuseResponse(stream.finish());
      }
      let payload: unknown;
      try {
        payload = await response.json();
      } catch {
        if (stop?.aborted) throw new AiStoppedError();
        throw new AiProviderError("Răspuns AI invalid.");
      }
      return parseMuseResponse(payload);
    },
  };
}
