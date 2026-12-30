/**
 * Habitoo AI Coordinator.
 *
 * Rolul agentului: înțelege cererea, decide dacă are nevoie de un tool, cere
 * execuția lui și produce un răspuns structurat. Agentul NU decide dacă are
 * dreptul la date: fiecare cerere de tool trece prin `authorizeAiTool` înainte
 * de execuție, iar tool-urile rulează pe runtime-ul Mastra cu actorul verificat
 * capturat în closure.
 *
 * Agentul nu cunoaște providerul: primește un `AIProvider` gata construit, deci
 * Gemini poate fi înlocuit cu OpenAI sau Anthropic fără modificări aici.
 */
import type { AIProvider, AiGenerateRequest, AiGenerateResult, AiProviderMessage, AiToolDeclaration } from "../providers/types";
import { AiStoppedError, safeAiProviderMessage } from "../providers/types";
import {
  truncateAiToolCall,
  type AiActor,
  type AiSource,
  type AiToolCallRecord,
} from "../gateway/types";
import { authorizeAiTool } from "../security/permissions";
import { aiToolCapability, findAiTool } from "../tools/registry";
import { buildMastraTools, MASTRA_RUNTIME, type HabitooMastraTool } from "../tools/mastra.server";
import { AI_AUDIT_ACTIONS, logAiAudit } from "../security/audit";
import { AI_MAX_TOOL_CALLS, AI_MAX_TOOL_STEPS } from "../usage/limits";
import { withRetry } from "../reliability/retry";
import type { AiTracer } from "../tracing/trace";

export const HABITOO_COORDINATOR = "habitooCoordinator" as const;
export const HABITOO_COORDINATOR_RUNTIME = MASTRA_RUNTIME;

export type CoordinatorRun = {
  actor: AiActor;
  provider: AIProvider;
  system: string;
  messages: AiProviderMessage[];
  declarations: AiToolDeclaration[];
  tracer: AiTracer;
  conversationId?: string | null;
  tools?: Record<string, HabitooMastraTool>;
  maxSteps?: number;
  maxToolCalls?: number;
  throwProviderErrors?: boolean;
  /* Opțiunile asistentului unic. Fără ele, bucla se poartă exact ca înainte. */
  maxOutputTokens?: number;
  thinkingLevel?: "low" | "medium" | "high";
  /** Nivelul de gândire al apelului următor, ales după instrumentele chemate până acum și rezultatul lor. */
  thinkingFor?: (toolCalls: readonly CoordinatorToolSeen[]) => "low" | "medium" | "high";
  /** Un răspuns dat fără niciun instrument, la un nivel mai mic decât acesta, se cere din nou la acest nivel. */
  toollessLevel?: "low" | "medium" | "high";
  /** Câte citiri cerute în același răspuns al modelului rulează deodată (implicit una: pe rând). */
  parallelReads?: number;
  /** Datele au fost citite deja: modelul este chemat o singură dată, numai pentru formulare. */
  answerOnly?: boolean;
  /** Bugetul de timp al întregii cereri: după el nu mai pornește niciun pas. */
  deadlineMs?: number;
  /** La limita de pași sau de timp se cere un răspuns final: ce s-a aflat și ce lipsește. */
  finalizeOnLimit?: boolean;
  /** De câte ori se continuă un răspuns tăiat la limita de lungime. */
  maxContinuations?: number;
  /** Oprirea cerută de utilizator: apelul la model în curs se întrerupe și nu mai pornește niciun pas. */
  signal?: AbortSignal;
  /** Ce se întâmplă chiar acum, pentru ecran: instrumentul care rulează și textul răspunsului, pe măsură ce vine. */
  onEvent?: (event: CoordinatorEvent) => void;
};

/**
 * `tool` = instrumentul care tocmai a pornit (numai numele). `text` = următoarea bucată a răspunsului. `reset` = textul
 * trimis până acum nu este răspunsul (modelul a cerut instrumente după el, sau apelul se reia).
 */
export type CoordinatorEvent = { type: "tool"; name: string } | { type: "text"; delta: string } | { type: "reset" };

/** Un instrument chemat în această întrebare, cu rezultatul lui (numai în memorie), pentru alegerea nivelului de gândire. */
export type CoordinatorToolSeen = { name: string; ok: boolean; arguments: string; data?: unknown };
const LEVEL_ORDER = { low: 0, medium: 1, high: 2 } as const;

export const AI_LIMIT_STEPS_WARNING = "Am atins limita de pași pentru această întrebare.";
export const AI_LIMIT_TIME_WARNING = "Am atins limita de timp pentru această întrebare.";
export const AI_TRUNCATED_WARNING = "Răspunsul a fost scurtat la limita de lungime.";
export const AI_CONTINUE_PROMPT = "Răspunsul tău s-a oprit la limita de lungime. Continuă exact de unde ai rămas, fără să repeți ce ai scris deja și fără introducere.";
const FINAL_PROMPT: Record<"steps" | "time", string> = {
  steps: "Ai atins limita de pași. Nu mai cere instrumente. Răspunde acum, pe scurt: ce ai aflat din datele de mai sus și ce lipsește ca răspunsul să fie complet.",
  time: "Ai atins limita de timp. Nu mai cere instrumente. Răspunde acum, pe scurt: ce ai aflat din datele de mai sus și ce lipsește ca răspunsul să fie complet.",
};
const MIN_CALL_MS = 15_000;
const MAX_CALL_MS = 60_000;

/** Răspunsul de rezervă la limită, scris din rezultatele instrumentelor, fără alt apel la model. */
export function limitFallbackAnswer(limit: "steps" | "time", toolCalls: AiToolCallRecord[]): string {
  const found = toolCalls.filter((call) => call.ok && call.summary.trim() !== "").map((call) => `• ${call.summary}`);
  return [
    limit === "time" ? "Nu am reușit să termin în limita de timp." : "Nu am reușit să termin în limita de pași.",
    found.length > 0 ? `Am aflat până acum:\n${[...new Set(found)].slice(0, 8).join("\n")}` : "Nu am găsit încă date pe care să mă bazez.",
    "Lipsește răspunsul complet. Pune întrebarea mai îngust (un singur anunț, client sau o singură perioadă) și continui de aici.",
  ].join("\n\n");
}

function joinContinuation(text: string, next: string): string {
  if (next.trim() === "") return text;
  return /\s$/.test(text) || /^\s/.test(next) ? `${text}${next}` : `${text} ${next}`;
}

export type CoordinatorResult = {
  answer: string;
  toolCalls: AiToolCallRecord[];
  sources: AiSource[];
  warnings: string[];
  inputTokens: number | null;
  outputTokens: number | null;
  /** Mesaj sigur pentru utilizator când agentul nu a putut răspunde. */
  failure: string | null;
  /** Limita atinsă înainte de un răspuns al modelului, dacă a fost cazul. */
  limit?: "steps" | "time" | null;
  /** Câte apeluri la model a făcut întrebarea și ce a raportat providerul separat: gândire și tokeni din memorie. */
  modelCalls?: number;
  thinkingTokens?: number | null;
  cachedTokens?: number | null;
};

function summarize(execution: { ok: boolean; summary?: string; error?: string }): string {
  return execution.ok ? (execution.summary ?? "rezultat") : (execution.error ?? "eroare");
}

/** Rulează bucla agentului: model → tool-uri autorizate → model → răspuns. */
export async function runCoordinator(run: CoordinatorRun): Promise<CoordinatorResult> {
  const {
    actor,
    provider,
    system,
    declarations,
    tracer,
    conversationId = null,
    maxSteps = AI_MAX_TOOL_STEPS,
    maxToolCalls = AI_MAX_TOOL_CALLS,
  } = run;
  const messages = [...run.messages];
  const tools = run.tools ?? buildMastraTools(actor);

  const toolCalls: AiToolCallRecord[] = [];
  const toolsSeen: CoordinatorToolSeen[] = [];
  const sources: AiSource[] = [];
  const warnings: string[] = [];
  let answer = "";
  let inputTokens: number | null = null;
  let outputTokens: number | null = null;
  let limit: "steps" | "time" | null = null;
  let modelCalls = 0;
  let thinkingTokens: number | null = null;
  let cachedTokens: number | null = null;
  // Auditul instrumentelor se scrie în timp ce bucla merge mai departe și se încheie înainte de întoarcere.
  const audits: Promise<unknown>[] = [];
  const audit = (params: Parameters<typeof logAiAudit>[0]) => { audits.push(logAiAudit(params).catch(() => undefined)); };
  const startedAt = Date.now();
  const remainingMs = () => (run.deadlineMs === undefined ? null : run.deadlineMs - (Date.now() - startedAt));

  const emit = (event: CoordinatorEvent) => {
    try {
      run.onEvent?.(event);
    } catch {
      /* Ecranul care nu mai ascultă nu oprește răspunsul. */
    }
  };
  // Textul trimis ecranului de apelul în curs; dacă se dovedește că nu este răspunsul, ecranul îl șterge.
  let shown = false;
  const unshow = () => {
    if (!shown) return;
    shown = false;
    emit({ type: "reset" });
  };

  /**
   * Un apel la model, cu opțiunile cererii și timpul rămas. `live` = textul lui pleacă spre ecran pe măsură ce vine;
   * `lead` = ce se pune înaintea primei bucăți (spațiul dintre un răspuns tăiat și continuarea lui).
   */
  const callModel = async (step: number, extra: Partial<AiGenerateRequest> = {}, live = false, lead: (delta: string) => string = () => ""): Promise<AiGenerateResult> => {
    const modelStart = Date.now();
    const left = remainingMs();
    const level = extra.thinkingLevel ?? (run.thinkingFor ? run.thinkingFor(toolsSeen) : run.thinkingLevel);
    if (run.signal?.aborted) throw new AiStoppedError();
    const streaming = live && run.onEvent !== undefined;
    let first = true;
    // Reîncercare doar pentru erori tranzitorii de provider (fără efecte secundare).
    const result = await withRetry(
      () => {
        // O reîncercare scrie răspunsul de la capăt: ce a apucat să apară din încercarea eșuată se șterge.
        if (streaming && !first) unshow();
        let start = true;
        first = false;
        return provider.generate({
          system,
          messages,
          tools: declarations,
          ...(run.maxOutputTokens ? { maxOutputTokens: run.maxOutputTokens } : {}),
          ...(level ? { thinkingLevel: level } : {}),
          ...(left === null ? {} : { timeoutMs: Math.max(MIN_CALL_MS, Math.min(MAX_CALL_MS, left)) }),
          ...(run.signal ? { signal: run.signal } : {}),
          ...(streaming
            ? {
                onText: (delta: string) => {
                  const text = start ? `${lead(delta)}${delta}` : delta;
                  start = false;
                  shown = true;
                  emit({ type: "text", delta: text });
                },
              }
            : {}),
          ...extra,
        });
      },
      {
        onRetry: (attempt) =>
          tracer.record("model", `${provider.id}.retry`, {
            status: "failed",
            details: { attempt: attempt.attempt, reason: attempt.reason },
          }),
      },
    );
    tracer.record("model", `${provider.id}:${provider.model}`, {
      latencyMs: Date.now() - modelStart,
      details: {
        step, toolCalls: result.toolCalls.length, ...(result.truncated ? { truncated: true } : {}),
        ...(level ? { thinkingLevel: level } : {}),
        // Numărul de tokeni: trimiși, primiți, de gândire și veniți din memoria providerului. Numele ocolesc
        // filtrul de secrete al trasării, care scoate orice cheie ce conține „token”.
        unitsIn: result.inputTokens, unitsOut: result.outputTokens,
        unitsThinking: result.thinkingTokens ?? null, unitsCached: result.cachedTokens ?? null,
      },
    });
    modelCalls += 1;
    if (typeof result.thinkingTokens === "number") thinkingTokens = (thinkingTokens ?? 0) + result.thinkingTokens;
    if (typeof result.cachedTokens === "number") cachedTokens = (cachedTokens ?? 0) + result.cachedTokens;
    inputTokens = result.inputTokens === null ? inputTokens : (inputTokens ?? 0) + result.inputTokens;
    outputTokens = result.outputTokens === null ? outputTokens : (outputTokens ?? 0) + result.outputTokens;
    return result;
  };

  /** Textul întreg al unui răspuns: unul tăiat la limita de lungime se continuă, fără instrumente. */
  const completeText = async (first: AiGenerateResult, step: number): Promise<string> => {
    let text = first.text;
    let last = first;
    for (let round = 0; last.truncated === true && round < (run.maxContinuations ?? 0); round += 1) {
      messages.push({ role: "assistant", content: last.text });
      messages.push({ role: "user", content: AI_CONTINUE_PROMPT });
      // Continuarea curge după ce s-a scris deja, cu același spațiu pe care îl pune și textul final.
      const before = text;
      last = await callModel(step, { toolChoice: "none" }, true, (delta) => (/\s$/.test(before) || /^\s/.test(delta) ? "" : " "));
      text = joinContinuation(text, last.text);
    }
    if (last.truncated === true && (run.maxContinuations ?? 0) > 0) warnings.push(AI_TRUNCATED_WARNING);
    return text;
  };

  try {
    for (let step = 0; step < maxSteps; step += 1) {
      if (run.signal?.aborted) throw new AiStoppedError();
      const left = remainingMs();
      if (left !== null && left <= 0) {
        limit = "time";
        break;
      }
      const used = run.thinkingFor ? run.thinkingFor(toolsSeen) : run.thinkingLevel;
      // Un răspuns scris fără nicio citire vine numai din ce știe modelul și din conversație: se cere din nou, cu
      // nivelul de gândire al pasului final, înainte să ajungă la utilizator. Textul primei încercări nu apare pe ecran.
      const reask = Boolean(run.toollessLevel && !run.answerOnly && toolsSeen.length === 0 && used && LEVEL_ORDER[used] < LEVEL_ORDER[run.toollessLevel]);
      let result = await callModel(step, run.answerOnly ? { toolChoice: "none" } : {}, !reask);
      if (reask && run.toollessLevel && result.toolCalls.length === 0) {
        result = await callModel(step, { thinkingLevel: run.toollessLevel }, true);
      }
      // Text urmat de o cerere de instrumente: nu este răspunsul, ci un gând scris cu voce tare.
      if (result.toolCalls.length > 0 && !run.answerOnly) unshow();

      if (result.toolCalls.length === 0 || run.answerOnly) {
        answer = await completeText(result, step);
        break;
      }

      if (result.rawAssistantContent) {
        messages.push({
          role: "assistant",
          content: result.text,
          rawContent: result.rawAssistantContent,
        });
      }

      // Planul apelurilor acestui răspuns, în ordinea cerută: limita totală, apoi dreptul, apoi felul instrumentului.
      const slots = Math.max(0, maxToolCalls - toolCalls.length);
      const planned = result.toolCalls.map((call, index) => {
        if (index >= slots) return { call, mode: "limit" as const, authorization: null };
        // Habitoo decide, nu modelul.
        const authorization = authorizeAiTool(actor, call.name, aiToolCapability);
        if (!authorization.allowed) return { call, mode: "denied" as const, authorization };
        return { call, mode: findAiTool(call.name)?.kind === "read" ? ("read" as const) : ("action" as const), authorization };
      });
      type Ran = { execution: Awaited<ReturnType<HabitooMastraTool["execute"]>> | { ok: false; error: string; code: "denied" }; durationMs: number };
      const ran = new Map<number, Ran>();
      const execute = async (index: number) => {
        const call = result.toolCalls[index];
        if (!call) return;
        const toolStart = Date.now();
        const runner = tools[call.name];
        if (runner) emit({ type: "tool", name: call.name });
        const execution = runner ? await runner.execute(call.arguments) : ({ ok: false, error: "Instrumentul cerut nu există.", code: "denied" } as const);
        ran.set(index, { execution, durationMs: Date.now() - toolStart });
      };
      // Citirile nu se influențează între ele: rulează deodată, câte `parallelReads`. Acțiunile rămân pe rând.
      const reads = planned.flatMap((item, index) => (item.mode === "read" ? [index] : []));
      const width = Math.max(1, run.parallelReads ?? 1);
      let nextRead = 0;
      await Promise.all(Array.from({ length: Math.min(width, reads.length) }, async () => {
        while (nextRead < reads.length) {
          const index = reads[nextRead];
          nextRead += 1;
          if (index !== undefined) await execute(index);
        }
      }));
      for (const [index, item] of planned.entries()) if (item.mode === "action") await execute(index);

      // Rezultatele intră în conversația cu modelul în ordinea în care au fost cerute.
      for (const [index, item] of planned.entries()) {
        const call = item.call;
        if (item.mode === "limit") {
          warnings.push("Am oprit căutările suplimentare pentru a limita costul.");
          if (result.rawAssistantContent) {
            messages.push({
              role: "tool_result",
              toolName: call.name,
              callId: call.id,
              content: JSON.stringify({ ok: false, error: "Limita de instrumente a fost atinsă." }),
            });
            continue;
          }
          break;
        }
        if (item.mode === "denied") {
          const authorization = item.authorization;
          toolCalls.push(
            truncateAiToolCall({
              name: call.name,
              arguments: JSON.stringify(call.arguments),
              ok: false,
              durationMs: 0,
              summary: authorization.message,
              error: authorization.reason,
            }),
          );

          toolsSeen.push({ name: call.name, ok: false, arguments: JSON.stringify(call.arguments) });
          tracer.record("tool", call.name, {
            status: "failed",
            details: { denied: authorization.reason },
          });
          if (!result.rawAssistantContent)
            messages.push({
              role: "assistant_tool_call",
              toolName: call.name,
              arguments: call.arguments,
              signature: call.signature ?? null,
              callId: call.id,
              ...(index > 0 ? { sameTurn: true } : {}),
            });
          messages.push({
            role: "tool_result",
            toolName: call.name,
            content: JSON.stringify({ ok: false, error: authorization.message }),
            callId: call.id,
          });
          audit({
            organizationId: actor.organizationId,
            actorId: actor.userId,
            action: AI_AUDIT_ACTIONS.toolDenied,
            conversationId,
            details: { tool: call.name, reason: authorization.reason },
          });
          continue;
        }

        const done = ran.get(index);
        if (!done) continue;
        const { execution, durationMs } = done;

        toolCalls.push(
          truncateAiToolCall({
            name: call.name,
            arguments: JSON.stringify(call.arguments),
            ok: execution.ok,
            durationMs,
            summary: summarize(execution),
            ...(execution.ok ? {} : { error: execution.code }),
          }),
        );

        toolsSeen.push({ name: call.name, ok: execution.ok, arguments: JSON.stringify(call.arguments), ...(execution.ok ? { data: execution.data } : {}) });
        tracer.record("tool", call.name, {
          status: execution.ok ? "ok" : "failed",
          latencyMs: durationMs,
          details: { summary: summarize(execution), ...(item.mode === "read" && reads.length > 1 ? { parallel: reads.length } : {}) },
        });
        if (execution.ok) sources.push(...execution.sources);

        if (!result.rawAssistantContent)
          messages.push({
            role: "assistant_tool_call",
            toolName: call.name,
            arguments: call.arguments,
            signature: call.signature ?? null,
            callId: call.id,
            ...(index > 0 ? { sameTurn: true } : {}),
          });
        messages.push({
          role: "tool_result",
          toolName: call.name,
          callId: call.id,
          content: JSON.stringify(
            execution.ok
              ? { ok: true, data: execution.data }
              : { ok: false, error: execution.error },
          ).slice(0, 12_000),
        });

        audit({
          organizationId: actor.organizationId,
          actorId: actor.userId,
          action: AI_AUDIT_ACTIONS.toolExecuted,
          conversationId,
          details: { tool: call.name, ok: execution.ok, durationMs },
        });
      }

      if (step === maxSteps - 1 && answer === "") {
        limit = "steps";
        if (!run.finalizeOnLimit) warnings.push("Am limitat numărul de pași pentru această cerere.");
      }
    }

    // La limită, modelul spune ce a aflat și ce lipsește; dacă nici acest apel nu reușește, răspunsul se scrie din rezultate.
    if (answer.trim() === "" && limit !== null && run.finalizeOnLimit) {
      messages.push({ role: "user", content: FINAL_PROMPT[limit] });
      try {
        const final = await callModel(maxSteps, { toolChoice: "none" }, true);
        answer = final.text.trim() === "" ? "" : await completeText(final, maxSteps);
      } catch (error) {
        if (error instanceof AiStoppedError) throw error;
        unshow();
        answer = "";
      }
      if (answer.trim() === "") answer = limitFallbackAnswer(limit, toolCalls);
      warnings.push(limit === "time" ? AI_LIMIT_TIME_WARNING : AI_LIMIT_STEPS_WARNING);
    }
  } catch (error) {
    await Promise.all(audits);
    if (run.throwProviderErrors || error instanceof AiStoppedError) throw error;
    tracer.record("error", HABITOO_COORDINATOR, {
      status: "failed",
      details: { stage: "model" },
    });
    return {
      answer: "",
      toolCalls,
      sources,
      warnings,
      inputTokens,
      outputTokens,
      failure: safeAiProviderMessage(error),
      modelCalls, thinkingTokens, cachedTokens,
    };
  }

  await Promise.all(audits);
  return { answer, toolCalls, sources, warnings, inputTokens, outputTokens, failure: null, limit, modelCalls, thinkingTokens, cachedTokens };
}
