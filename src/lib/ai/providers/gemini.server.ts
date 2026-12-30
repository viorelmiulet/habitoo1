/**
 * GeminiProvider — prima implementare a abstracției `AIProvider`.
 *
 * Cheia trăiește exclusiv în variabilele de mediu ale serverului: nu ajunge
 * niciodată în bundle-ul clientului, în răspunsuri, în loguri sau în audit.
 */
import {
  AiProviderError,
  AiStoppedError,
  type AIProvider,
  type AiGenerateRequest,
  type AiGenerateResult,
  type AiProviderMessage,
  type AiToolDeclaration,
} from "./types";
import { parseGeminiResponse } from "./gemini.parse";
import { createGeminiStream } from "./gemini.stream";

/** Model implicit; modelele active se aleg din SuperAdmin → AI. */
export const GEMINI_DEFAULT_MODEL = "gemini-3.5-flash";
/**
 * Free tier: răspunsuri scurte, cost minim. Bugetul acoperă și tokenii de
 * raționament ai modelelor Gemini 3, de aceea nu este mai mic.
 */
export const GEMINI_MAX_OUTPUT_TOKENS = 2048;
export const GEMINI_TIMEOUT_MS = 60_000;
/** Raționament minim: latență și cost reduse pe free tier. */
export const GEMINI_THINKING_LEVEL = "low";

/** O singură reîncercare pe același model la 503 (supraîncărcare). */
export const GEMINI_RETRY_503_DELAY_MS = 1500;

const API_BASE = "https://generativelanguage.googleapis.com/v1beta/models";

type GeminiContent = { role: "user" | "model"; parts: Record<string, unknown>[] };

/** Traduce mesajele neutre ale gateway-ului în formatul Gemini. */
export function toGeminiContents(messages: AiProviderMessage[]): GeminiContent[] {
  const contents: GeminiContent[] = [];
  // Apelurile în paralel ale unui răspuns: toate într-un singur tur al modelului, rezultatele lor în turul următor.
  let callTurn: GeminiContent | null = null;
  let resultTurn: GeminiContent | null = null;
  let joinResult = false;
  for (const message of messages) {
    if (message.role === "user") {
      const parts: Record<string, unknown>[] = [{ text: message.content }];
      /* Atașamentele merg inline: nu sunt salvate nicăieri și nu apar în loguri. */
      for (const attachment of message.attachments ?? []) {
        parts.push({ inlineData: { mimeType: attachment.mimeType, data: attachment.base64 } });
      }
      contents.push({ role: "user", parts });

    } else if (message.role === "assistant") {
      contents.push({ role: "model", parts: [{ text: message.content }] });
    } else if (message.role === "assistant_tool_call") {
      const part: Record<string, unknown> = {
        functionCall: { name: message.toolName, args: message.arguments },
      };
      // Gemini 3 refuză turul următor dacă semnătura nu este retrimisă.
      if (message.signature) part["thoughtSignature"] = message.signature;
      if (message.sameTurn && callTurn && resultTurn && contents[contents.length - 1] === resultTurn) {
        callTurn.parts.push(part);
        joinResult = true;
        continue;
      }
      callTurn = { role: "model", parts: [part] };
      resultTurn = null;
      contents.push(callTurn);
    } else {
      const part = { functionResponse: { name: message.toolName, response: { result: message.content } } };
      if (joinResult && resultTurn) {
        resultTurn.parts.push(part);
        joinResult = false;
        continue;
      }
      resultTurn = { role: "user", parts: [part] };
      contents.push(resultTurn);
    }
    if (message.role === "user" || message.role === "assistant") { callTurn = null; resultTurn = null; joinResult = false; }
  }
  // Două mesaje la rând de la aceeași parte (rezultat de instrument urmat de o cerere scrisă) devin un singur tur.
  const merged: GeminiContent[] = [];
  for (const content of contents) {
    const previous = merged[merged.length - 1];
    if (previous && previous.role === content.role && content.role === "user") previous.parts.push(...content.parts);
    else merged.push({ role: content.role, parts: [...content.parts] });
  }
  return merged;
}

export function toGeminiTools(tools: AiToolDeclaration[], googleSearch = false): Record<string, unknown>[] {
  const declarations = tools.length === 0 ? [] : [
    {
      functionDeclarations: tools.map((tool) => ({
        name: tool.name,
        description: tool.description,
        parameters: tool.parameters,
      })),
    },
  ];
  return googleSearch ? [...declarations, { googleSearch: {} }] : declarations;
}

/** Gemini 2.x folosește buget de raționament; Gemini 3 folosește nivel. */
export function geminiThinkingConfig(model: string): Record<string, unknown> {
  return /^gemini-[12]\./.test(model) ? { thinkingBudget: 0 } : { thinkingLevel: GEMINI_THINKING_LEVEL };
}

export function createGeminiProvider(
  apiKey: string,
  model = GEMINI_DEFAULT_MODEL,
  options: { retryDelayMs?: number } = {},
): AIProvider {
  const retryDelayMs = options.retryDelayMs ?? GEMINI_RETRY_503_DELAY_MS;
  return {
    id: "gemini",
    model,
    supportsTools: true,
    async generate(request: AiGenerateRequest): Promise<AiGenerateResult> {
      const body = {
        systemInstruction: { parts: [{ text: request.system }] },
        contents: toGeminiContents(request.messages),
        tools: toGeminiTools(request.tools, request.googleSearch === true),
        ...(request.toolChoice === "none" && request.tools.length > 0 ? { toolConfig: { functionCallingConfig: { mode: "NONE" } } } : {}),
        generationConfig: {
          temperature: 0.2,
          maxOutputTokens: request.maxOutputTokens ?? GEMINI_MAX_OUTPUT_TOKENS,
          thinkingConfig: request.thinkingLevel && !/^gemini-[12]\./.test(model) ? { thinkingLevel: request.thinkingLevel } : geminiThinkingConfig(model),
          ...(request.mediaResolution ? { mediaResolution: `MEDIA_RESOLUTION_${request.mediaResolution.toUpperCase()}` } : {}),
        },
      };

      // Oprirea cerută de utilizator și limita de timp întrerup amândouă apelul; numai prima nu este o eroare de provider.
      const stop = request.signal;
      const timeout = AbortSignal.timeout(request.timeoutMs ?? GEMINI_TIMEOUT_MS);
      const signal = stop ? AbortSignal.any([stop, timeout]) : timeout;
      const streamed = typeof request.onText === "function";
      if (stop?.aborted) throw new AiStoppedError();
      let response: Response | undefined;
      // Un model care nu cunoaște nivelul de gândire cerut refuză cererea (400): se reia o dată cu nivelul obișnuit.
      let downgraded = false;
      for (let attempt = 0; attempt < 2; attempt++) {
      try {
        response = await fetch(`${API_BASE}/${model}:${streamed ? "streamGenerateContent?alt=sse" : "generateContent"}`, {
          method: "POST",
          signal,
          headers: {
            "Content-Type": "application/json",
            // Cheia merge în header, nu în URL: nu apare în loguri de request.
            "x-goog-api-key": apiKey,
          },
          body: JSON.stringify(body),
        });
      } catch (error) {
        if (stop?.aborted) throw new AiStoppedError();
        const name = (error as { name?: string } | null)?.name;
        if (name === "TimeoutError" || name === "AbortError") {
          throw new AiProviderError("Serviciul AI nu a răspuns în timp util.", 504, true);
        }
        throw new AiProviderError("Serviciul AI nu a putut fi contactat.", undefined, true);
      }
      // Numai când refuzul chiar este despre nivelul de gândire: alt 400 (cerere greșită) nu se repetă degeaba.
      if (response.status === 400 && !downgraded && request.thinkingLevel && request.thinkingLevel !== "low" && !/^gemini-[12]\./.test(model)
        && /thinking|nivel/i.test(await response.clone().text().catch(() => ""))) {
        downgraded = true;
        body.generationConfig.thinkingConfig = geminiThinkingConfig(model);
        console.error(`[ai] gemini 400 (${model}) cu nivelul de gândire ${request.thinkingLevel}, reiau cu nivelul obișnuit`);
        attempt -= 1;
        continue;
      }
      if (response.status !== 503 || attempt > 0 || request.retry503 === false) break;
      console.error(`[ai] gemini 503 (${model}), reîncerc o dată`);
      await new Promise((resolve) => setTimeout(resolve, retryDelayMs));
      }

      if (!response) throw new AiProviderError("Serviciul AI nu a putut fi contactat.", undefined, true);
      if (!response.ok) {
        const hasAttachments = request.messages.some((message) => message.role === "user" && message.attachments?.length);
        const detail = hasAttachments ? "" : await response.text().catch(() => "");
        // Detaliul rămâne în logurile serverului, fără cheie.
        console.error(`[ai] gemini ${response.status} (${model}): ${detail.slice(0, 400)}`);
        throw new AiProviderError(
          `Providerul AI a răspuns cu ${response.status}.`,
          response.status,
          response.status === 429 || response.status >= 500,
        );
      }

      let payload: unknown;
      if (streamed && response.body) {
        // Răspunsul vine pe bucăți: textul pleacă mai departe pe măsură ce sosește, iar la final se citește întreg,
        // cu aceleași verificări ca un răspuns primit dintr-o dată.
        const stream = createGeminiStream((delta) => request.onText?.(delta));
        const reader = response.body.getReader();
        try {
          for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            if (value) stream.push(value);
          }
        } catch (error) {
          if (stop?.aborted) throw new AiStoppedError();
          const name = (error as { name?: string } | null)?.name;
          if (name === "TimeoutError" || name === "AbortError") throw new AiProviderError("Serviciul AI nu a răspuns în timp util.", 504, true);
          throw new AiProviderError("Serviciul AI nu a putut fi contactat.", undefined, true);
        }
        payload = stream.finish();
        return parseGeminiResponse(payload);
      }
      try {
        payload = await response.json();
      } catch {
        if (stop?.aborted) throw new AiStoppedError();
        throw new AiProviderError("Răspuns AI invalid.");
      }
      return parseGeminiResponse(payload);
    },
  };
}
