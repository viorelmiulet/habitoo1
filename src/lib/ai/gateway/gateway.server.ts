/**
 * AI GATEWAY — singurul punct prin care aplicația poate solicita AI.
 *
 * Frontend → server function autentificat → AI Gateway → Coordinator (Mastra)
 * → provider (Gemini). Frontendul nu apelează niciodată providerul.
 *
 * Gateway-ul stabilește: utilizator, agenție, permisiuni, context, rate limit,
 * agent, tool-uri; apoi persistă conversația, utilizarea, auditul și trasarea.
 */
import {
  AI_NOT_CONFIGURED,
  AI_NOT_CONFIGURED_MESSAGE,
  emptyAiResponse,
  truncateAiToolCall,
  type AIResponse,
  type AiActor,
  type AiSource,
  type AiToolCallRecord,
} from "./types";
import { buildAiContext, type AiContext } from "../context/builder";
import { buildAiSystemPrompt, buildAiUserPrompt, type AiPageContext, type AiPresetData } from "../prompts/system";
import {
  actionClaimWarning,
  HABI_DEADLINE_MS,
  HABI_IN_FLIGHT_POLL_MS,
  HABI_IN_FLIGHT_WAIT_MS,
  HABI_MAX_CONTINUATIONS,
  HABI_MAX_OUTPUT_TOKENS,
  HABI_MAX_STEPS,
  HABI_MAX_TOOL_CALLS,
  HABI_PARALLEL_READS,
  HABI_PRESETS,
  HABI_PROPOSAL_FAILED_WARNING,
  HABI_THINKING_LEVEL,
  HABI_THINKING_LIGHT,
  habiThinkingLevel,
  habiToolStatus,
  type HabiPresetKey,
} from "../assistant/habi";
import { HABI_STOPPED_EMPTY, HABI_STOPPED_NOTE, type HabiStreamEvent } from "../assistant/habi-stream";
import { keepAliveUntilSettled, runAfterResponse } from "@/lib/after-response";
import { authorizeAiTool } from "../security/permissions";
import { aiToolCapability } from "../tools/registry";
import { AI_AUDIT_ACTIONS, logAiAudit } from "../security/audit";
import { writeAiUsage } from "../usage/tracking.server";
import {
  AI_ORG_USAGE_CEILING,
  AI_RATE_LIMITS,
  evaluateAiOrgCeiling,
  isDuplicateAiRequest,
  validateAiRequestSize,
  type AiOrgUsageSnapshot,
} from "../usage/limits";

import {
  AI_MEMORY_SAVE_WARNING,
  AI_MESSAGE_STOPPED,
  createConversation,
  findOwnConversation,
  loadConversationRows,
  saveConversationFailure,
  saveConversationMessage,
  touchConversation,
} from "../memory/conversation.server";
import { buildConversationHistory } from "../memory/history";
import { conversationUsedContracts } from "../providers/contract-rule";
import { AiTracer, newTraceId } from "../tracing/trace";
import { writeTraceEvents } from "../tracing/trace.server";
import { runCoordinator, HABITOO_COORDINATOR } from "../agent/coordinator.server";
import type { AiProviderMessage } from "../providers/types";
import { AiStoppedError, safeAiProviderMessage } from "../providers/types";
import { withAiProviderFallback } from "../providers/fallback.server";

/** Numele pasului de trasare care ține timpul până la prima literă a răspunsului (HR2). */
export const HABI_FIRST_TEXT_TRACE = "habi.first_text";

/** Clasa de model AI pentru această sarcină. */
export const GATEWAY_AI_MODEL_CLASS = "standard" as const;

export type AiChatRequest = {
  conversationId?: string | null;
  message: string;
  /** Focus opțional: proprietatea din care a pornit conversația. */
  propertyId?: string | null;
  /** Pagina deschisă: lead-ul sau contactul din a cărui fișă s-a scris mesajul, ori Acasă. */
  leadId?: string | null;
  contactId?: string | null;
  home?: boolean;
  /** Butonul de sugestii din care vine mesajul: datele se citesc direct, modelul doar formulează. */
  preset?: HabiPresetKey | null;
  /** Clientul utilizatorului: instrumentele citesc cu drepturile lui, ca ecranele. */
  db?: unknown;
  /**
   * Identificatorul ales de ecran pentru o conversație nouă (HR2). Ecranul îl știe dinainte, deci poate cere răspunsul
   * salvat după o legătură căzută; o a doua cerere cu același identificator continuă aceeași conversație.
   */
  newConversationId?: string | null;
  /** Răspunsul pe măsură ce este scris: starea, textul și ștergerea textului care nu era răspunsul. */
  onEvent?: (event: Extract<HabiStreamEvent, { t: "status" | "text" | "reset" }>) => void;
  /** Oprirea cerută de utilizator. */
  signal?: AbortSignal;
  /** Pauza dintre două căutări ale răspunsului unei întrebări identice aflate încă în lucru (înlocuită în teste). */
  sleep?: (ms: number) => Promise<void>;
};

async function loadAdmin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

type Admin = Awaited<ReturnType<typeof loadAdmin>>;

export type AiQuotaDecision = { allowed: true } | { allowed: false; message: string };

export const AI_RATE_LIMIT_MESSAGE =
  "Ai atins limita de cereri AI. Încearcă din nou în câteva minute.";

type RateLimitClient = {
  rpc: (
    fn: "rate_limit_hit",
    args: { _bucket: string; _limit: number; _window_seconds: number },
  ) => Promise<{ data: unknown; error: { message: string } | null }>;
};

/**
 * Limitele de rată, aplicate „fail closed": orice eroare de bază de date sau
 * rezultat non-boolean refuză cererea, ca o defecțiune să nu dezactiveze
 * limitele.
 */
export async function checkAiRateLimits(
  admin: RateLimitClient,
  actor: AiActor,
  scope: "chat" | "workflow" = "chat",
): Promise<boolean> {
  // Cele trei limite se verifică deodată; oricare eroare sau refuz închide cererea.
  const buckets = [
    [`ai_${scope}:user:min:${actor.userId}`, AI_RATE_LIMITS.perUserMinute],
    [`ai_${scope}:user:hour:${actor.userId}`, AI_RATE_LIMITS.perUserHour],
    [`ai_${scope}:org:hour:${actor.organizationId}`, AI_RATE_LIMITS.perOrganizationHour],
  ] as const;
  const results = await Promise.all(
    buckets.map(async ([bucket, config]) => {
      let allowed: unknown;
      let failure: string | null = null;
      try {
        const result = await admin.rpc("rate_limit_hit", {
          _bucket: bucket,
          _limit: config.limit,
          _window_seconds: config.windowSeconds,
        });
        allowed = result.data;
        failure = result.error?.message ?? null;
      } catch (error) {
        failure = error instanceof Error ? error.message : "unknown";
      }
      if (failure !== null || typeof allowed !== "boolean") {
        console.error("[ai] rate limit check failed closed", bucket, failure);
        return false;
      }
      return allowed;
    }),
  );
  return results.every((allowed) => allowed === true);
}

type UsageReader = {
  from: (table: "ai_usage_events") => {
    select: (columns: string) => {
      eq: (
        column: "organization_id",
        value: string,
      ) => {
        gte: (
          column: "created_at",
          value: string,
        ) => Promise<{
          data: { input_tokens: number | null; output_tokens: number | null }[] | null;
          error: { message: string } | null;
        }>;
      };
    };
  };
};

/** Consumul agenției pe fereastra glisantă. `null` = nu am putut citi. */
export async function readAiOrgUsage(
  admin: UsageReader,
  organizationId: string,
  now: Date = new Date(),
): Promise<AiOrgUsageSnapshot | null> {
  const since = new Date(now.getTime() - AI_ORG_USAGE_CEILING.windowSeconds * 1000).toISOString();
  try {
    const { data, error } = await admin
      .from("ai_usage_events")
      .select("input_tokens, output_tokens")
      .eq("organization_id", organizationId)
      .gte("created_at", since);
    if (error || !data) return null;
    let tokens = 0;
    let unknownTokenRequests = 0;
    for (const row of data) {
      if (row.input_tokens === null && row.output_tokens === null) unknownTokenRequests += 1;
      tokens += (row.input_tokens ?? 0) + (row.output_tokens ?? 0);
    }
    return { requests: data.length, tokens, unknownTokenRequests };
  } catch (error) {
    console.error("[ai] usage ceiling read failed", error);
    return null;
  }
}

/**
 * Poarta unică de consum: limite de rată (fail closed) + plafonul agenției,
 * verificate înainte de orice apel către provider.
 */
export async function checkAiQuota(
  admin: RateLimitClient & UsageReader,
  actor: AiActor,
  scope: "chat" | "workflow" = "chat",
): Promise<AiQuotaDecision> {
  const [{ isOrgAiEnabled, AI_DISABLED_MESSAGE }, { aiCreditsBlockedMessage }] = await Promise.all([
    import("../features/features.server"),
    import("../credits/credits.server"),
  ]);
  // Citiri independente, făcute deodată; decizia le ia în aceeași ordine ca până acum.
  const [enabled, withinRate, creditsMessage, usage] = await Promise.all([
    isOrgAiEnabled(actor.organizationId),
    checkAiRateLimits(admin, actor, scope),
    aiCreditsBlockedMessage(actor.organizationId),
    readAiOrgUsage(admin, actor.organizationId),
  ]);
  if (!enabled) return { allowed: false, message: AI_DISABLED_MESSAGE };
  if (!withinRate) return { allowed: false, message: AI_RATE_LIMIT_MESSAGE };
  if (creditsMessage) return { allowed: false, message: creditsMessage };
  if (usage === null) return { allowed: true };
  const ceiling = evaluateAiOrgCeiling(usage);
  if (ceiling.exceeded) return { allowed: false, message: ceiling.message };
  return { allowed: true };
}

/** Contextul de start: ce este deschis pe pagină (anunț, lead sau contact), citit cu drepturile utilizatorului. */
export async function buildRequestContext(
  admin: Admin,
  actor: AiActor,
  propertyId: string | null | undefined,
  page: { leadId?: string | null | undefined; contactId?: string | null | undefined; db?: unknown } = {},
): Promise<AiContext> {
  const options = page.db ? { db: page.db } : {};
  const { executeAiTool } = await import("../tools/executors.server");
  const read = async (name: string, args: Record<string, unknown>): Promise<Record<string, unknown> | null> => {
    const result = await executeAiTool(actor, name, args, options);
    return result.ok ? (result.data as Record<string, unknown>) : null;
  };
  // Ce este deschis pe pagină și numele agenției nu depind unul de altul: se citesc deodată.
  const [property, lead, client, org] = await Promise.all([
    propertyId ? read("get_property", { propertyId }) : null,
    page.leadId ? read("get_crm_lead", { leadId: page.leadId }) : null,
    page.contactId ? read("get_crm_contact", { contactId: page.contactId }) : null,
    admin.from("organizations").select("name").eq("id", actor.organizationId).maybeSingle(),
  ]);
  return buildAiContext({ organizationName: org.data?.name ?? null, property, lead, client });
}

function confidenceOf(
  toolCalls: AiToolCallRecord[],
  sources: AiSource[],
): AIResponse["confidence"] {
  if (sources.length > 0 && toolCalls.some((call) => call.ok)) return "high";
  if (toolCalls.length > 0) return "medium";
  return "low";
}

/** Scrierile care nu țin răspunsul pe loc: rămân în viață după răspuns; fără acest mecanism, rulează deodată. */
async function inBackground(tasks: Promise<unknown>[]): Promise<void> {
  const later = Promise.allSettled(tasks);
  if (!keepAliveUntilSettled(later)) await later;
}

type PresetRead = { tool: string; data: unknown; record: AiToolCallRecord; sources: AiSource[] };

/**
 * Citirea directă a unui buton de sugestii, cu instrumentul lui din setul utilizatorului și cu aceeași verificare de
 * drept ca în bucla de pași. `null` = instrumentul nu este permis sau a eșuat: întrebarea merge pe calea obișnuită.
 */
async function readPreset(actor: AiActor, key: HabiPresetKey, tools: Record<string, { execute: (args: unknown) => Promise<unknown> }>): Promise<PresetRead | null> {
  const preset = HABI_PRESETS[key];
  const runner = tools[preset.tool];
  if (!runner || !authorizeAiTool(actor, preset.tool, aiToolCapability).allowed) return null;
  const started = Date.now();
  try {
    const execution = (await runner.execute(preset.arguments)) as { ok: boolean; data?: unknown; summary?: string; sources?: AiSource[] };
    if (!execution.ok) return null;
    return {
      tool: preset.tool,
      data: execution.data,
      sources: execution.sources ?? [],
      record: truncateAiToolCall({ name: preset.tool, arguments: JSON.stringify(preset.arguments), ok: true, durationMs: Date.now() - started, summary: execution.summary ?? "rezultat" }),
    };
  } catch (error) {
    console.error("[ai] preset read failed", preset.tool, error instanceof Error ? error.message : "");
    return null;
  }
}

/** Rulează o cerere de chat prin gateway. */
export async function runAiChat(actor: AiActor, request: AiChatRequest): Promise<AIResponse> {
  const started = Date.now();
  const tracer = new AiTracer(newTraceId(), {
    organizationId: actor.organizationId,
    userId: actor.userId,
  });
  tracer.record("agent", HABITOO_COORDINATOR, { details: { capability: "chat", ...(request.preset ? { preset: request.preset } : {}), ...(request.onEvent ? { streamed: true } : {}) } });

  // Ce a ajuns pe ecran din răspuns: la o oprire, acesta este textul care rămâne în conversație.
  let written = "";
  let firstTextMs: number | null = null;
  let lastStatus: string | null = null;
  const show = (event: Extract<HabiStreamEvent, { t: "status" | "text" | "reset" }>) => {
    if (event.t === "text") {
      if (firstTextMs === null) firstTextMs = Date.now() - started;
      written += event.d;
      lastStatus = null;
    } else if (event.t === "reset") written = "";
    else {
      if (event.text === lastStatus) return;
      lastStatus = event.text;
    }
    try {
      request.onEvent?.(event);
    } catch {
      /* Ecranul care nu mai ascultă nu oprește răspunsul. */
    }
  };

  const { resolveAiProvider } = await import("../providers/registry.server");
  let provider = resolveAiProvider(GATEWAY_AI_MODEL_CLASS);
  if (!provider) {
    const response = emptyAiResponse("not_configured", AI_NOT_CONFIGURED_MESSAGE);
    return { ...response, warnings: [AI_NOT_CONFIGURED] };
  }

  const validation = validateAiRequestSize(request.message);
  if (!validation.ok) return emptyAiResponse("failed", validation.message);
  const message = validation.message;

  const [admin, { buildHabiToolset }] = await Promise.all([loadAdmin(), import("../assistant/habi.server")]);
  // Un singur asistent: toate instrumentele la care utilizatorul are drept, indiferent de cuvintele din mesaj.
  const firstToolset = buildHabiToolset(actor, request.db, message);

  const helpTopicsFor = async (): Promise<string[]> => {
    try {
      const [{ helpIndexFor, helpTopics }, { loadAiFeatures }] = await Promise.all([import("../assistant/help"), import("../features/features.server")]);
      return helpTopics(helpIndexFor(actor.role, await loadAiFeatures(actor.organizationId)));
    } catch (error) {
      console.error("[ai] help topics unavailable", error instanceof Error ? error.message : "");
      return [];
    }
  };

  // Pregătirea: citirile care nu depind una de alta rulează deodată. Limitele de consum sunt printre ele și se
  // verifică toate înainte de primul apel la model; orice refuz sau eroare a lor oprește cererea aici.
  const prepared = Date.now();
  if (request.preset) show({ t: "status", text: habiToolStatus(HABI_PRESETS[request.preset].tool) });
  // O conversație nouă cu identificator ales de ecran poate exista deja: aceeași cerere, trimisă a doua oară.
  const lookupId = request.conversationId ?? request.newConversationId ?? null;
  const [quota, owned, context, helpTopicLines, presetRead] = await Promise.all([
    checkAiQuota(admin as never, actor, "chat"),
    lookupId
      ? Promise.all([findOwnConversation(admin, actor, lookupId), loadConversationRows(admin, actor, lookupId)])
      : null,
    tracer
      .span("step", "build_context", () => buildRequestContext(admin, actor, request.propertyId, { leadId: request.leadId, contactId: request.contactId, db: request.db }))
      // Fără pagina deschisă întrebarea tot primește răspuns: modelul are instrumentele.
      .catch(() => buildAiContext({ organizationName: null })),
    helpTopicsFor(),
    request.preset ? readPreset(actor, request.preset, firstToolset.tools) : null,
  ]);
  tracer.record("step", "prepare", { latencyMs: Date.now() - prepared, details: { parallel: true } });
  if (!quota.allowed) {
    return emptyAiResponse("rate_limited", quota.message);
  }

  // Conversația cerută trebuie să fie a utilizatorului; mesajele ei contează numai atunci.
  const conversationId = owned?.[0] ?? (request.conversationId ? null : await createConversation(admin, actor, message, request.newConversationId ?? null));
  if (!conversationId) {
    return emptyAiResponse("failed", "Conversația nu a fost găsită. Începe o conversație nouă.");
  }
  let stored = owned?.[0] ? owned[1] : [];

  // Anti dublu-click: același mesaj în fereastra scurtă → răspunsul deja dat.
  let lastUserIndex = -1;
  for (let index = stored.length - 1; index >= 0; index -= 1) {
    if (stored[index]?.role === "user") { lastUserIndex = index; break; }
  }
  const lastUser = stored[lastUserIndex] ?? null;
  // Același mesaj, rămas fără răspuns (apelul anterior a eșuat sau s-a întrerupt): se reia, fără un al doilea rând.
  let retried = false;
  if (lastUser && isDuplicateAiRequest(lastUser, message)) {
    let after = stored.slice(lastUserIndex + 1);
    // Aceeași întrebare, fără nimic după ea și trimisă chiar acum: prima cerere este încă în lucru (altă filă, sau
    // legătura a căzut și ecranul a retrimis). Se așteaptă răspunsul ei, în loc de un al doilea apel plătit.
    const askedAt = Date.parse(lastUser.createdAt);
    const sleep = request.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
    while (after.length === 0 && Number.isFinite(askedAt) && Date.now() - askedAt < HABI_IN_FLIGHT_WAIT_MS && !request.signal?.aborted) {
      await sleep(HABI_IN_FLIGHT_POLL_MS);
      const rows = await loadConversationRows(admin, actor, conversationId);
      const at = rows.findIndex((row) => row.id === lastUser.id);
      if (at < 0) break;
      stored = rows;
      lastUserIndex = at;
      after = rows.slice(at + 1);
    }
    const lastAssistant = after.find((row) => row.role === "assistant" && !row.failed && !row.stopped);
    if (lastAssistant) {
      return {
        ...emptyAiResponse("ok"),
        answer: lastAssistant.content,
        conversationId,
        provider: provider.id,
        model: provider.model,
        warnings: ["Cerere duplicată: am reafișat răspunsul anterior."],
        confidence: "medium",
      };
    }
    retried = after.every((row) => row.failed);
  }

  // Mesajul utilizatorului se salvează ÎNAINTE de apelul la AI, ca să nu se piardă dacă apelul eșuează.
  const memoryWarnings: string[] = [];
  if (!retried && !(await saveConversationMessage(admin, actor, conversationId, { role: "user", content: message }))) {
    memoryWarnings.push(AI_MEMORY_SAVE_WARNING);
  }
  // Urma de început se scrie în fundal: o cerere întreruptă rămâne vizibilă în trasare chiar fără urma de sfârșit.
  const opening = tracer.list();
  runAfterResponse(() => writeTraceEvents(opening.map((event) => ({ ...event, name: `${event.name}.start`, details: { ...event.details, conversationId } }))));

  // Erorile afișate în locul unui răspuns nu sunt parte din discuție: modelul nu le primește.
  const usable = stored.filter((row) => !row.failed);
  const history = buildConversationHistory(retried ? usable.slice(0, -1) : usable);
  // MU1 — o conversație care a citit deja contracte continuă pe Gemini: răspunsurile ei pot conține date din ele.
  if (conversationUsedContracts(usable)) {
    const { resolveContractAiProvider } = await import("../providers/registry.server");
    provider = resolveContractAiProvider(GATEWAY_AI_MODEL_CLASS) ?? provider;
  }

  const page: AiPageContext = {
    kind: request.propertyId ? "property" : request.leadId ? "lead" : request.contactId ? "contact" : request.home ? "home" : "other",
    propertyId: request.propertyId ?? null,
    leadId: request.leadId ?? null,
    contactId: request.contactId ?? null,
  };

  // De aici înainte întrebarea este salvată: orice s-ar întâmpla, primește un răspuns sau o eroare vizibilă în conversație.
  try {
    // Partea neschimbată a cererii: instrucțiunile și declarațiile instrumentelor, aceleași la orice întrebare.
    // Numele ales de utilizator pentru asistent, citit din rândul lui și verificat din nou; la orice eroare, „Habi”.
    const { readHabiName } = await import("@/lib/habi/habi-look.server");
    const assistantName = await readHabiName(admin as never, actor.userId).catch(() => undefined);
    const system = buildAiSystemPrompt(firstToolset.declarations, helpTopicLines, assistantName);
    const presetData: AiPresetData | null = presetRead ? { tool: presetRead.tool, data: presetRead.data } : null;
    if (presetRead) tracer.record("tool", presetRead.tool, { latencyMs: presetRead.record.durationMs, details: { summary: presetRead.record.summary, preset: request.preset } });

    const messages: AiProviderMessage[] = history.turns.map((turn) => ({ role: turn.role, content: turn.content }));
    messages.push({
      role: "user",
      content: buildAiUserPrompt(context, message, { summary: history.summary, references: history.references }, page, presetData),
    });

    let fallbackUsed = false;
    let outcome: import("../agent/coordinator.server").CoordinatorResult;
    let proposal: import("../agents/crm/actions").CrmActionProposal | null = null;
    let stopped = false;
    try {
      const { withAiCredits } = await import("../credits/credits.server");
      const { textCreditAction } = await import("../credits/credits");
      const primary = provider;
      let firstRun = true;
      // Un mesaj = o singură rezervare de credite, oricâți pași face modelul.
      const completed = await withAiCredits(
        actor,
        textCreditAction(GATEWAY_AI_MODEL_CLASS),
        () =>
          withAiProviderFallback(primary, async (selected) => {
            // Rezerva reia întrebarea de la capăt, cu un set nou: o propunere a încercării eșuate nu rămâne.
            const toolset = firstRun ? firstToolset : buildHabiToolset(actor, request.db, message);
            // Ce a apucat să scrie modelul principal nu este răspunsul rezervei.
            if (!firstRun) show({ t: "reset" });
            firstRun = false;
            const result = await runCoordinator({
              actor,
              provider: selected,
              system,
              messages,
              declarations: toolset.declarations,
              tools: toolset.tools,
              tracer,
              conversationId,
              throwProviderErrors: true,
              maxSteps: HABI_MAX_STEPS,
              maxToolCalls: HABI_MAX_TOOL_CALLS,
              deadlineMs: HABI_DEADLINE_MS,
              maxOutputTokens: HABI_MAX_OUTPUT_TOKENS,
              // Datele unui buton sunt o singură citire obișnuită; altfel nivelul urmează instrumentele chemate.
              thinkingFor: presetRead ? () => HABI_THINKING_LIGHT : habiThinkingLevel,
              parallelReads: HABI_PARALLEL_READS,
              toollessLevel: HABI_THINKING_LEVEL,
              ...(presetRead ? { answerOnly: true } : {}),
              finalizeOnLimit: true,
              maxContinuations: HABI_MAX_CONTINUATIONS,
              ...(request.signal ? { signal: request.signal } : {}),
              ...(request.onEvent
                ? {
                    onEvent: (event: import("../agent/coordinator.server").CoordinatorEvent) =>
                      show(event.type === "tool" ? { t: "status", text: habiToolStatus(event.name) } : event.type === "text" ? { t: "text", d: event.delta } : { t: "reset" }),
                  }
                : {}),
            });
            return { ...result, proposal: toolset.proposal() };
          }),
        { isSuccess: (done) => done.result.failure === null },
      );
      outcome = completed.result;
      proposal = completed.result.proposal;
      provider = completed.provider;
      fallbackUsed = completed.fallbackUsed;
    } catch (error) {
      stopped = error instanceof AiStoppedError;
      outcome = {
        answer: "",
        toolCalls: [],
        sources: [],
        warnings: [],
        inputTokens: null,
        outputTokens: null,
        failure: safeAiProviderMessage(error),
      };
    }

    const { warnings, inputTokens, outputTokens } = outcome;
    const toolCalls = presetRead ? [presetRead.record, ...outcome.toolCalls] : outcome.toolCalls;
    const sources = presetRead ? [...presetRead.sources, ...outcome.sources] : outcome.sources;
    const answer = outcome.answer;
    const latencyMs = Date.now() - started;
    const success = outcome.failure === null && answer.trim() !== "";
    const answeredBy = provider;

    // Timpul până la prima literă a răspunsului, pe coloana de durată, ca SuperAdmin să-l poată citi direct.
    if (firstTextMs !== null) tracer.record("step", HABI_FIRST_TEXT_TRACE, { latencyMs: firstTextMs, details: { conversationId } });
    tracer.record("agent", `${HABITOO_COORDINATOR}.done`, {
      status: success ? "ok" : "failed",
      latencyMs,
      details: {
        ...(request.onEvent ? { streamed: true, firstTextMs } : {}), ...(stopped ? { stopped: true } : {}),
        tools: toolCalls.length, modelCalls: outcome.modelCalls ?? null, unitsIn: inputTokens, unitsOut: outputTokens,
        unitsThinking: outcome.thinkingTokens ?? null, unitsCached: outcome.cachedTokens ?? null, conversationId,
      },
    });
    // Consumul, auditul și trasarea nu țin răspunsul pe loc.
    const bookkeeping = [
      writeAiUsage(admin as never, {
        organization_id: actor.organizationId,
        user_id: actor.userId,
        provider: answeredBy.id,
        model: answeredBy.model,
        capability: "chat",
        fallback_used: fallbackUsed,
        input_tokens: inputTokens,
        output_tokens: outputTokens,
        latency_ms: latencyMs,
        success,
        tool_calls: toolCalls.length,
        extra_info: {
          model_calls: outcome.modelCalls ?? null, thinking_tokens: outcome.thinkingTokens ?? null, cached_tokens: outcome.cachedTokens ?? null,
          ...(request.preset ? { preset: request.preset } : {}),
        },
      }),
      logAiAudit({
        organizationId: actor.organizationId,
        actorId: actor.userId,
        action: success ? AI_AUDIT_ACTIONS.chatRequest : AI_AUDIT_ACTIONS.chatFailed,
        conversationId,
        details: {
          provider: answeredBy.id,
          model: answeredBy.model,
          capability: "chat",
          latencyMs,
          traceId: tracer.traceId,
          toolCalls: toolCalls.map((call) => call.name),
          success,
        },
      }),
      writeTraceEvents(tracer.list().slice(opening.length)),
    ];

    if (stopped) {
      // Oprit de utilizator: ce s-a scris rămâne în conversație, marcat ca oprit. Creditul rezervat a fost restituit
      // de regula de acum (răspuns neterminat), iar propunerea neterminată nu ajunge la aprobare.
      const partial = written.trim();
      if (partial !== "") {
        await saveConversationMessage(admin, actor, conversationId, {
          role: "assistant", content: partial, provider: answeredBy.id, model: answeredBy.model, toolCalls, contextUsed: [AI_MESSAGE_STOPPED], latencyMs,
        });
      } else await saveConversationFailure(admin, actor, conversationId, HABI_STOPPED_EMPTY);
      await inBackground([...bookkeeping, touchConversation(admin, actor, conversationId)]);
      return partial !== ""
        ? { ...emptyAiResponse("ok"), answer: partial, stopped: true, conversationId, provider: answeredBy.id, model: answeredBy.model, toolCalls, warnings: [HABI_STOPPED_NOTE] }
        : { ...emptyAiResponse("failed", HABI_STOPPED_EMPTY), stopped: true, conversationId, provider: answeredBy.id, model: answeredBy.model };
    }

    if (!success) {
      const safeMessage =
        outcome.failure ?? "Serviciul AI nu a putut genera un răspuns. Încearcă din nou.";
      // Eroarea rămâne în conversație: întrebarea salvată nu rămâne fără nimic după ea.
      await saveConversationFailure(admin, actor, conversationId, safeMessage);
      await inBackground(bookkeeping);
      return {
        ...emptyAiResponse("failed", safeMessage),
        conversationId,
        provider: answeredBy.id,
        model: answeredBy.model,
        toolCalls,
        warnings: [...warnings, ...memoryWarnings],
      };
    }

    const contextUsed = context.categories;
    const uniqueSources = sources.filter(
      (source, index) => sources.findIndex((s) => s.id === source.id) === index,
    );

    // Singura scriere așteptată este răspunsul din conversație. Acțiunea propusă intră, în același timp, în fluxul
    // de aprobare existent: nimic nu se execută până la „Aprobă”.
    const suspend = async (): Promise<import("../agents/crm/runtime.server").CrmRunView | null> => {
      if (!proposal) return null;
      try {
        const { suspendCrmProposal } = await import("../agents/crm/runtime.server");
        return await suspendCrmProposal(actor, {
          question: message,
          leadId: request.leadId ?? null,
          contactId: request.contactId ?? null,
          answer,
          proposal,
          conversationId,
          traceId: tracer.traceId,
        });
      } catch (error) {
        console.error("[ai] proposal could not be suspended", error instanceof Error ? error.message : "");
        return null;
      }
    };
    const [run, saved] = await Promise.all([
      suspend(),
      saveConversationMessage(admin, actor, conversationId, {
        role: "assistant",
        content: answer,
        provider: answeredBy.id,
        model: answeredBy.model,
        toolCalls,
        contextUsed,
        sources: uniqueSources,
        inputTokens,
        outputTokens,
        latencyMs,
      }),
    ]);
    if (proposal && !run) memoryWarnings.push(HABI_PROPOSAL_FAILED_WARNING);
    const claim = actionClaimWarning(answer, run !== null);
    if (claim) memoryWarnings.push(claim);
    if (!saved && !memoryWarnings.includes(AI_MEMORY_SAVE_WARNING)) memoryWarnings.push(AI_MEMORY_SAVE_WARNING);
    await inBackground([...bookkeeping, touchConversation(admin, actor, conversationId)]);

    return {
      status: "ok",
      answer,
      toolCalls,
      contextUsed,
      sources: uniqueSources,
      suggestions: [],
      warnings: [...warnings, ...memoryWarnings],
      confidence: confidenceOf(toolCalls, uniqueSources),
      conversationId,
      provider: answeredBy.id,
      model: answeredBy.model,
      usage: { inputTokens, outputTokens, latencyMs },
      ...(run ? { run } : {}),
    };
  } catch (error) {
    // O eroare neașteptată după salvarea întrebării: utilizatorul o vede în conversație, iar trasarea o păstrează.
    console.error("[ai] chat failed after the question was saved", error instanceof Error ? error.message : "");
    const safeMessage = "Serviciul AI nu a putut genera un răspuns. Încearcă din nou.";
    tracer.record("error", HABITOO_COORDINATOR, { status: "failed", latencyMs: Date.now() - started, details: { stage: "after_save", error: error instanceof Error ? error.name : "unknown", conversationId } });
    await saveConversationFailure(admin, actor, conversationId, safeMessage).catch(() => false);
    await inBackground([writeTraceEvents(tracer.list().slice(opening.length))]);
    return { ...emptyAiResponse("failed", safeMessage), conversationId, provider: provider.id, model: provider.model, warnings: memoryWarnings };
  }
}
