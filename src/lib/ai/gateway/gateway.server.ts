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
  type AIResponse,
  type AiActor,
  type AiSource,
  type AiToolCallRecord,
} from "./types";
import { buildAiContext, type AiContext } from "../context/builder";
import { buildAiSystemPrompt, buildAiUserPrompt, type AiPageContext } from "../prompts/system";
import {
  actionClaimWarning,
  HABI_DEADLINE_MS,
  HABI_MAX_CONTINUATIONS,
  HABI_MAX_OUTPUT_TOKENS,
  HABI_MAX_STEPS,
  HABI_MAX_TOOL_CALLS,
  HABI_PROPOSAL_FAILED_WARNING,
  HABI_THINKING_LEVEL,
} from "../assistant/habi";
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
  createConversation,
  findOwnConversation,
  loadConversationRows,
  saveConversationMessage,
  touchConversation,
} from "../memory/conversation.server";
import { buildConversationHistory } from "../memory/history";
import { AiTracer, newTraceId } from "../tracing/trace";
import { writeTraceEvents } from "../tracing/trace.server";
import { runCoordinator, HABITOO_COORDINATOR } from "../agent/coordinator.server";
import type { AiProviderMessage } from "../providers/types";
import { safeAiProviderMessage } from "../providers/types";
import { withAiProviderFallback } from "../providers/fallback.server";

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
  /** Clientul utilizatorului: instrumentele citesc cu drepturile lui, ca ecranele. */
  db?: unknown;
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
  for (const [bucket, config] of [
    [`ai_${scope}:user:min:${actor.userId}`, AI_RATE_LIMITS.perUserMinute],
    [`ai_${scope}:user:hour:${actor.userId}`, AI_RATE_LIMITS.perUserHour],
    [`ai_${scope}:org:hour:${actor.organizationId}`, AI_RATE_LIMITS.perOrganizationHour],
  ] as const) {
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
    if (allowed === false) return false;
  }
  return true;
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
  const { isOrgAiEnabled, AI_DISABLED_MESSAGE } = await import("../features/features.server");
  if (!(await isOrgAiEnabled(actor.organizationId))) {
    return { allowed: false, message: AI_DISABLED_MESSAGE };
  }
  if (!(await checkAiRateLimits(admin, actor, scope))) {
    return { allowed: false, message: AI_RATE_LIMIT_MESSAGE };
  }
  const { aiCreditsBlockedMessage } = await import("../credits/credits.server");
  const creditsMessage = await aiCreditsBlockedMessage(actor.organizationId);
  if (creditsMessage) return { allowed: false, message: creditsMessage };
  const usage = await readAiOrgUsage(admin, actor.organizationId);
  if (usage === null) return { allowed: true };
  const ceiling = evaluateAiOrgCeiling(usage);
  if (ceiling.exceeded) return { allowed: false, message: ceiling.message };
  return { allowed: true };
}

/** Conversația curentă, creată dacă lipsește. Mereu legată de user + agenție. */
async function ensureConversation(
  admin: Admin,
  actor: AiActor,
  conversationId: string | null | undefined,
  title: string,
): Promise<string | null> {
  if (conversationId) return findOwnConversation(admin, actor, conversationId);
  return createConversation(admin, actor, title);
}

/** Contextul de start: ce este deschis pe pagină (anunț, lead sau contact), citit cu drepturile utilizatorului. */
export async function buildRequestContext(
  admin: Admin,
  actor: AiActor,
  propertyId: string | null | undefined,
  page: { leadId?: string | null | undefined; contactId?: string | null | undefined; db?: unknown } = {},
): Promise<AiContext> {
  let property: Record<string, unknown> | null = null;
  let lead: Record<string, unknown> | null = null;
  let client: Record<string, unknown> | null = null;
  const options = page.db ? { db: page.db } : {};
  const { executeAiTool } = await import("../tools/executors.server");
  if (propertyId) {
    const result = await executeAiTool(actor, "get_property", { propertyId }, options);
    if (result.ok) property = result.data as Record<string, unknown>;
  }
  if (page.leadId) {
    const result = await executeAiTool(actor, "get_crm_lead", { leadId: page.leadId }, options);
    if (result.ok) lead = result.data as Record<string, unknown>;
  }
  if (page.contactId) {
    const result = await executeAiTool(actor, "get_crm_contact", { contactId: page.contactId }, options);
    if (result.ok) client = result.data as Record<string, unknown>;
  }
  const { data: org } = await admin
    .from("organizations")
    .select("name")
    .eq("id", actor.organizationId)
    .maybeSingle();
  return buildAiContext({ organizationName: org?.name ?? null, property, lead, client });
}

function confidenceOf(
  toolCalls: AiToolCallRecord[],
  sources: AiSource[],
): AIResponse["confidence"] {
  if (sources.length > 0 && toolCalls.some((call) => call.ok)) return "high";
  if (toolCalls.length > 0) return "medium";
  return "low";
}

/** Rulează o cerere de chat prin gateway. */
export async function runAiChat(actor: AiActor, request: AiChatRequest): Promise<AIResponse> {
  const started = Date.now();
  const tracer = new AiTracer(newTraceId(), {
    organizationId: actor.organizationId,
    userId: actor.userId,
  });
  tracer.record("agent", HABITOO_COORDINATOR, { details: { capability: "chat" } });

  const { resolveAiProvider } = await import("../providers/registry.server");
  let provider = resolveAiProvider(GATEWAY_AI_MODEL_CLASS);
  if (!provider) {
    const response = emptyAiResponse("not_configured", AI_NOT_CONFIGURED_MESSAGE);
    return { ...response, warnings: [AI_NOT_CONFIGURED] };
  }

  const validation = validateAiRequestSize(request.message);
  if (!validation.ok) return emptyAiResponse("failed", validation.message);
  const message = validation.message;

  const admin = await loadAdmin();

  const quota = await checkAiQuota(admin as never, actor, "chat");
  if (!quota.allowed) {
    return emptyAiResponse("rate_limited", quota.message);
  }

  const conversationId = await ensureConversation(admin, actor, request.conversationId, message);
  if (!conversationId) {
    return emptyAiResponse("failed", "Conversația nu a fost găsită. Începe o conversație nouă.");
  }

  const stored = await loadConversationRows(admin, actor, conversationId);

  // Anti dublu-click: același mesaj în fereastra scurtă → răspunsul deja dat.
  let lastUserIndex = -1;
  for (let index = stored.length - 1; index >= 0; index -= 1) {
    if (stored[index]?.role === "user") { lastUserIndex = index; break; }
  }
  const lastUser = stored[lastUserIndex] ?? null;
  // Același mesaj, rămas fără răspuns (apelul anterior a eșuat): se reia, fără un al doilea rând.
  let retried = false;
  if (isDuplicateAiRequest(lastUser, message)) {
    const lastAssistant = stored.slice(lastUserIndex + 1).find((row) => row.role === "assistant");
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
    retried = lastUserIndex === stored.length - 1;
  }

  // Mesajul utilizatorului se salvează ÎNAINTE de apelul la AI, ca să nu se piardă dacă apelul eșuează.
  const memoryWarnings: string[] = [];
  if (!retried && !(await saveConversationMessage(admin, actor, conversationId, { role: "user", content: message }))) {
    memoryWarnings.push(AI_MEMORY_SAVE_WARNING);
  }
  const history = buildConversationHistory(retried ? stored.slice(0, -1) : stored);

  const context = await tracer.span("step", "build_context", () =>
    buildRequestContext(admin, actor, request.propertyId, { leadId: request.leadId, contactId: request.contactId, db: request.db }),
  );
  const page: AiPageContext = {
    kind: request.propertyId ? "property" : request.leadId ? "lead" : request.contactId ? "contact" : request.home ? "home" : "other",
    propertyId: request.propertyId ?? null,
    leadId: request.leadId ?? null,
    contactId: request.contactId ?? null,
  };

  // Un singur asistent: toate instrumentele la care utilizatorul are drept, indiferent de cuvintele din mesaj.
  const { buildHabiToolset } = await import("../assistant/habi.server");
  const declarations = buildHabiToolset(actor, request.db, message).declarations;
  let helpTopicLines: string[] = [];
  try {
    const [{ helpIndexFor, helpTopics }, { loadAiFeatures }] = await Promise.all([import("../assistant/help"), import("../features/features.server")]);
    helpTopicLines = helpTopics(helpIndexFor(actor.role, await loadAiFeatures(actor.organizationId)));
  } catch (error) {
    console.error("[ai] help topics unavailable", error instanceof Error ? error.message : "");
  }
  const system = buildAiSystemPrompt(declarations, helpTopicLines);

  const messages: AiProviderMessage[] = history.turns.map((turn) => ({ role: turn.role, content: turn.content }));
  messages.push({
    role: "user",
    content: buildAiUserPrompt(context, message, { summary: history.summary, references: history.references }, page),
  });

  let fallbackUsed = false;
  let outcome;
  let proposal: import("../agents/crm/actions").CrmActionProposal | null = null;
  try {
    const { withAiCredits } = await import("../credits/credits.server");
    const { textCreditAction } = await import("../credits/credits");
    const primary = provider;
    // Un mesaj = o singură rezervare de credite, oricâți pași face modelul.
    const completed = await withAiCredits(
      actor,
      textCreditAction(GATEWAY_AI_MODEL_CLASS),
      () =>
        withAiProviderFallback(primary, async (selected) => {
          // Rezerva reia întrebarea de la capăt, cu un set nou: o propunere a încercării eșuate nu rămâne.
          const toolset = buildHabiToolset(actor, request.db, message);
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
            thinkingLevel: HABI_THINKING_LEVEL,
            finalizeOnLimit: true,
            maxContinuations: HABI_MAX_CONTINUATIONS,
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

  const { toolCalls, sources, warnings, inputTokens, outputTokens } = outcome;
  const answer = outcome.answer;
  const latencyMs = Date.now() - started;
  const success = outcome.failure === null && answer.trim() !== "";

  await writeAiUsage(admin as never, {
    organization_id: actor.organizationId,
    user_id: actor.userId,
    provider: provider.id,
    model: provider.model,
    capability: "chat",
    fallback_used: fallbackUsed,
    input_tokens: inputTokens,
    output_tokens: outputTokens,
    latency_ms: latencyMs,
    success,
    tool_calls: toolCalls.length,
  });

  await logAiAudit({
    organizationId: actor.organizationId,
    actorId: actor.userId,
    action: success ? AI_AUDIT_ACTIONS.chatRequest : AI_AUDIT_ACTIONS.chatFailed,
    conversationId,
    details: {
      provider: provider.id,
      model: provider.model,
      capability: "chat",
      latencyMs,
      traceId: tracer.traceId,
      toolCalls: toolCalls.map((call) => call.name),
      success,
    },
  });

  tracer.record("agent", `${HABITOO_COORDINATOR}.done`, {
    status: success ? "ok" : "failed",
    latencyMs,
    details: { tools: toolCalls.length },
  });
  await writeTraceEvents(tracer.list());

  if (!success) {
    const safeMessage =
      outcome.failure ?? "Serviciul AI nu a putut genera un răspuns. Încearcă din nou.";
    return {
      ...emptyAiResponse("failed", safeMessage),
      conversationId,
      provider: provider.id,
      model: provider.model,
      toolCalls,
      warnings: [...warnings, ...memoryWarnings],
    };
  }

  const contextUsed = context.categories;
  const uniqueSources = sources.filter(
    (source, index) => sources.findIndex((s) => s.id === source.id) === index,
  );

  // Acțiunea propusă intră în fluxul de aprobare existent: nimic nu se execută până la „Aprobă”.
  let run: import("../agents/crm/runtime.server").CrmRunView | null = null;
  if (proposal) {
    const { suspendCrmProposal } = await import("../agents/crm/runtime.server");
    run = await suspendCrmProposal(actor, {
      question: message,
      leadId: request.leadId ?? null,
      contactId: request.contactId ?? null,
      answer,
      proposal,
      conversationId,
      traceId: tracer.traceId,
    });
    if (!run) memoryWarnings.push(HABI_PROPOSAL_FAILED_WARNING);
  }
  const claim = actionClaimWarning(answer, run !== null);
  if (claim) memoryWarnings.push(claim);

  const saved = await saveConversationMessage(admin, actor, conversationId, {
    role: "assistant",
    content: answer,
    provider: provider.id,
    model: provider.model,
    toolCalls,
    contextUsed,
    sources: uniqueSources,
    inputTokens,
    outputTokens,
    latencyMs,
  });
  if (!saved && !memoryWarnings.includes(AI_MEMORY_SAVE_WARNING)) memoryWarnings.push(AI_MEMORY_SAVE_WARNING);
  await touchConversation(admin, actor, conversationId);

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
    provider: provider.id,
    model: provider.model,
    usage: { inputTokens, outputTokens, latencyMs },
    ...(run ? { run } : {}),
  };
}
