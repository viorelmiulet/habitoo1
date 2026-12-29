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
import { safeAiProviderMessage } from "../providers/types";
import {
  truncateAiToolCall,
  type AiActor,
  type AiSource,
  type AiToolCallRecord,
} from "../gateway/types";
import { authorizeAiTool } from "../security/permissions";
import { aiToolCapability } from "../tools/registry";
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
  /** Bugetul de timp al întregii cereri: după el nu mai pornește niciun pas. */
  deadlineMs?: number;
  /** La limita de pași sau de timp se cere un răspuns final: ce s-a aflat și ce lipsește. */
  finalizeOnLimit?: boolean;
  /** De câte ori se continuă un răspuns tăiat la limita de lungime. */
  maxContinuations?: number;
};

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
  const sources: AiSource[] = [];
  const warnings: string[] = [];
  let answer = "";
  let inputTokens: number | null = null;
  let outputTokens: number | null = null;
  let limit: "steps" | "time" | null = null;
  const startedAt = Date.now();
  const remainingMs = () => (run.deadlineMs === undefined ? null : run.deadlineMs - (Date.now() - startedAt));

  /** Un apel la model, cu opțiunile cererii și timpul rămas. */
  const callModel = async (step: number, extra: Partial<AiGenerateRequest> = {}): Promise<AiGenerateResult> => {
    const modelStart = Date.now();
    const left = remainingMs();
    // Reîncercare doar pentru erori tranzitorii de provider (fără efecte secundare).
    const result = await withRetry(
      () =>
        provider.generate({
          system,
          messages,
          tools: declarations,
          ...(run.maxOutputTokens ? { maxOutputTokens: run.maxOutputTokens } : {}),
          ...(run.thinkingLevel ? { thinkingLevel: run.thinkingLevel } : {}),
          ...(left === null ? {} : { timeoutMs: Math.max(MIN_CALL_MS, Math.min(MAX_CALL_MS, left)) }),
          ...extra,
        }),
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
      details: { step, toolCalls: result.toolCalls.length, ...(result.truncated ? { truncated: true } : {}) },
    });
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
      last = await callModel(step, { toolChoice: "none" });
      text = joinContinuation(text, last.text);
    }
    if (last.truncated === true && (run.maxContinuations ?? 0) > 0) warnings.push(AI_TRUNCATED_WARNING);
    return text;
  };

  try {
    for (let step = 0; step < maxSteps; step += 1) {
      const left = remainingMs();
      if (left !== null && left <= 0) {
        limit = "time";
        break;
      }
      const result = await callModel(step);

      if (result.toolCalls.length === 0) {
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

      for (const call of result.toolCalls) {
        if (toolCalls.length >= maxToolCalls) {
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
        // Habitoo decide, nu modelul.
        const authorization = authorizeAiTool(actor, call.name, aiToolCapability);
        const toolStart = Date.now();
        if (!authorization.allowed) {
          toolCalls.push(
            truncateAiToolCall({
              name: call.name,
              arguments: JSON.stringify(call.arguments),
              ok: false,
              durationMs: Date.now() - toolStart,
              summary: authorization.message,
              error: authorization.reason,
            }),
          );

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
              ...(result.toolCalls.indexOf(call) > 0 ? { sameTurn: true } : {}),
            });
          messages.push({
            role: "tool_result",
            toolName: call.name,
            content: JSON.stringify({ ok: false, error: authorization.message }),
            callId: call.id,
          });
          await logAiAudit({
            organizationId: actor.organizationId,
            actorId: actor.userId,
            action: AI_AUDIT_ACTIONS.toolDenied,
            conversationId,
            details: { tool: call.name, reason: authorization.reason },
          });
          continue;
        }

        const runner = tools[call.name];
        const execution = runner
          ? await runner.execute(call.arguments)
          : ({ ok: false, error: "Instrumentul cerut nu există.", code: "denied" } as const);
        const durationMs = Date.now() - toolStart;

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

        tracer.record("tool", call.name, {
          status: execution.ok ? "ok" : "failed",
          latencyMs: durationMs,
          details: { summary: summarize(execution) },
        });
        if (execution.ok) sources.push(...execution.sources);

        if (!result.rawAssistantContent)
          messages.push({
            role: "assistant_tool_call",
            toolName: call.name,
            arguments: call.arguments,
            signature: call.signature ?? null,
            callId: call.id,
            ...(result.toolCalls.indexOf(call) > 0 ? { sameTurn: true } : {}),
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

        await logAiAudit({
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
        const final = await callModel(maxSteps, { toolChoice: "none" });
        answer = final.text.trim() === "" ? "" : await completeText(final, maxSteps);
      } catch {
        answer = "";
      }
      if (answer.trim() === "") answer = limitFallbackAnswer(limit, toolCalls);
      warnings.push(limit === "time" ? AI_LIMIT_TIME_WARNING : AI_LIMIT_STEPS_WARNING);
    }
  } catch (error) {
    if (run.throwProviderErrors) throw error;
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
    };
  }

  return { answer, toolCalls, sources, warnings, inputTokens, outputTokens, failure: null, limit };
}
