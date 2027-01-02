/**
 * Nucleele lui Habi – asistentul AI, apelate de funcțiile de server ale site-ului și de
 * operațiile aplicației de telefon. Actorul (utilizator, agenție, rol) este reconstruit
 * aici din baza de date; comutatorul agenției se verifică înainte de orice apel.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/integrations/supabase/types";
import { aiFeatureDisabledMessage } from "@/lib/ai/features/keys";
import {
  AI_NOT_CONFIGURED,
  AI_NOT_CONFIGURED_MESSAGE,
  emptyAiResponse,
  type AIResponse,
  type AiActor,
  type AiRole,
} from "@/lib/ai/gateway/types";
import type { CrmRunView, CrmTurnResult } from "@/lib/ai/agents/crm/runtime.server";
import type { ManagerDecision, ManagerRunView, ManagerTurnResult } from "@/lib/ai/agents/manager/runtime.server";
import type { MarketingTurnResult } from "@/lib/ai/agents/marketing/runtime.server";
import { HABI_INTERRUPTED_AFTER_MS, HABI_INTERRUPTED_MESSAGE, type HabiPresetKey } from "@/lib/ai/assistant/habi";
import { AI_MESSAGE_FAILED, AI_MESSAGE_STOPPED } from "@/lib/ai/memory/conversation.server";
import type { MarketingChannel, MarketingContentType, MarketingLength, MarketingTone } from "@/lib/ai/agents/marketing/channels";

type Db = SupabaseClient<Database>;

const NO_AGENCY = "Habi – asistentul AI este disponibil doar utilizatorilor unei agenții.";

async function loadAdmin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

/**
 * Actorul verificat: agenția și rolul vin din baza de date, nu din cerere. Conversația
 * își păstrează regula proprie de rol (`agencyAdmin: false`), ca până acum.
 */
async function resolveActor(userId: string, agencyAdmin: boolean): Promise<AiActor | null> {
  const admin = await loadAdmin();
  // Agenția și rolurile nu depind una de alta: se citesc deodată.
  const [{ data: profile }, { data: roles }] = await Promise.all([
    admin.from("profiles").select("organization_id").eq("id", userId).maybeSingle(),
    admin.from("user_roles").select("role").eq("user_id", userId),
  ]);
  if (!profile?.organization_id) return null;
  const { activeRoles } = await import("@/lib/workspace.server");
  // Rolul de platformă al unui cont care are și agenție contează numai în spațiul platformei (DU1).
  const list = await activeRoles(userId, (roles ?? []).map((row) => String(row.role)));
  const role: AiRole = list.includes("superadmin")
    ? "superadmin"
    : (agencyAdmin && list.includes("agency_admin")) || list.includes("admin")
      ? "admin"
      : "agent";
  return { userId, organizationId: profile.organization_id, role };
}

/** Mesajul de indisponibilitate când agenția nu are asistentul activat. */
async function assistantBlocked(organizationId: string): Promise<string | null> {
  const { isAiFeatureEnabled } = await import("@/lib/ai/features/features.server");
  return (await isAiFeatureEnabled(organizationId, "ai_assistant")) ? null : aiFeatureDisabledMessage("ai_assistant");
}

/** Textele de marketing se cer din fila proprietății (`ai_marketing`) sau din asistent (`ai_assistant`). */
async function marketingBlocked(organizationId: string): Promise<string | null> {
  const { loadAiFeatures } = await import("@/lib/ai/features/features.server");
  const features = await loadAiFeatures(organizationId);
  return features["ai_marketing"] || features.ai_assistant ? null : aiFeatureDisabledMessage("ai_marketing");
}

/** Asistentul este pornit pentru agenția utilizatorului? `null` când este, altfel mesajul de afișat. */
export async function assistantUnavailableForUser(userId: string): Promise<string | null> {
  const actor = await resolveActor(userId, false);
  return actor ? assistantBlocked(actor.organizationId) : NO_AGENCY;
}

/**
 * Schimbul pe o rută fără gateway, salvat în conversația utilizatorului: mesajul lui înainte de lucru, răspunsul după.
 * `conversationId` lipsă (`undefined`) = apel din afara ferestrei lui Habi, care nu ține conversație.
 */
async function beginExchange(actor: AiActor, conversationId: string | null | undefined, text: string): Promise<string | null> {
  if (conversationId === undefined) return null;
  const { beginConversationExchange } = await import("@/lib/ai/memory/conversation.server");
  return beginConversationExchange(actor, conversationId, text);
}

async function finishExchange(
  actor: AiActor,
  conversationId: string | null,
  answers: { content: string; sources?: AIResponse["sources"]; contextUsed?: string[] }[],
): Promise<void> {
  if (!conversationId) return;
  const { finishConversationExchange } = await import("@/lib/ai/memory/conversation.server");
  await finishConversationExchange(actor, conversationId, answers);
}

/**
 * Un mesaj către Habi. Orice mesaj scris liber ajunge la același asistent, cu istoricul conversației, pagina deschisă
 * și toate instrumentele la care utilizatorul are drept; cuvintele din mesaj nu aleg altă cale. `shortcut: "daily"`
 * este butonul „Ce am de făcut azi?”: lista de pe Acasă, fără apel la AI.
 */
export async function chatTurnForUser(
  db: Db,
  userId: string,
  data: {
    message: string;
    conversationId?: string | null | undefined;
    propertyId?: string | null | undefined;
    leadId?: string | null | undefined;
    contactId?: string | null | undefined;
    home?: boolean | undefined;
    shortcut?: "daily" | HabiPresetKey | null | undefined;
    /** Identificatorul ales de ecran pentru o conversație nouă (HR2). */
    newConversationId?: string | null | undefined;
  },
  /** Răspunsul pe măsură ce este scris și oprirea cerută de utilizator. Fără ele, calea este cea de până acum. */
  live: { onEvent?: NonNullable<import("@/lib/ai/gateway/gateway.server").AiChatRequest["onEvent"]>; signal?: AbortSignal } = {},
): Promise<AIResponse> {
  // Același rol ca la agentul CRM: administratorul agenției poate propune acțiuni pe lead-urile colegilor.
  const actor = await resolveActor(userId, true);
  if (!actor) return emptyAiResponse("failed", NO_AGENCY);

  const blocked = await assistantBlocked(actor.organizationId);
  if (blocked) return emptyAiResponse("failed", blocked);

  if (data.shortcut === "daily") {
    const { dailyActions } = await import("@/lib/daily-brief/service.server");
    const conversationId = await beginExchange(actor, data.conversationId ?? null, data.message);
    const result = await dailyActions(db, userId);
    const answer = [result.sentence, ...result.data.actions.map((a, i) => `${i + 1}. ${a.title} — ${a.reason}`)].filter(Boolean).join("\n") || "Nimic de rezolvat acum.";
    await finishExchange(actor, conversationId, [{ content: answer, contextUsed: ["lead", "activity", "property"] }]);
    return { ...emptyAiResponse("ok"), answer, contextUsed: ["lead", "activity", "property"], confidence: "high", conversationId };
  }

  const { isAiConfigured } = await import("@/lib/ai/providers/registry.server");
  if (!isAiConfigured()) {
    return { ...emptyAiResponse("not_configured", AI_NOT_CONFIGURED_MESSAGE), warnings: [AI_NOT_CONFIGURED] };
  }

  // HP1: dacă portalurile au răspuns între timp la o publicare aprobată, rezultatul intră în conversație înaintea întrebării.
  if (data.conversationId) await portalOutcomesForUser(userId, { conversationId: data.conversationId });

  const [{ runAiChat }, { keepAliveUntilSettled }] = await Promise.all([import("@/lib/ai/gateway/gateway.server"), import("@/lib/after-response")]);
  const turn = runAiChat(actor, {
    message: data.message,
    conversationId: data.conversationId ?? null,
    propertyId: data.propertyId ?? null,
    leadId: data.leadId ?? null,
    contactId: data.contactId ?? null,
    home: data.home === true,
    // Numai butonul alege citirea directă; un mesaj scris liber nu are niciodată `shortcut`.
    preset: data.shortcut ?? null,
    db,
    ...(data.conversationId ? {} : { newConversationId: data.newConversationId ?? null }),
    ...(live.onEvent ? { onEvent: live.onEvent } : {}),
    ...(live.signal ? { signal: live.signal } : {}),
  });
  // Dacă utilizatorul închide fereastra sau pierde conexiunea, întrebarea își continuă drumul și răspunsul se salvează.
  keepAliveUntilSettled(turn);
  return turn;
}

export type ChatConversationSummary = { id: string; title: string; updatedAt: string };

/** Conversațiile utilizatorului, din agenția lui. */
export async function chatConversationsForUser(userId: string): Promise<ChatConversationSummary[]> {
  const actor = await resolveActor(userId, false);
  if (!actor) return [];
  if (await assistantBlocked(actor.organizationId)) return [];
  const admin = await loadAdmin();
  const { data } = await admin
    .from("ai_conversations")
    .select("id,title,updated_at")
    .eq("organization_id", actor.organizationId)
    .eq("user_id", actor.userId)
    .order("updated_at", { ascending: false })
    .limit(20);
  return (data ?? []).map((row) => ({ id: row.id, title: row.title, updatedAt: row.updated_at }));
}

export type ChatConversationMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  createdAt: string;
  sources: { type: string; id: string; label: string }[];
  /** Eroarea afișată în locul unui răspuns. */
  failed?: boolean;
  /** Răspuns oprit de utilizator: textul scris până la oprire. */
  stopped?: boolean;
};

/** Mesajele unei conversații proprii. Un ID din altă agenție nu returnează nimic. */
export async function chatConversationForUser(userId: string, conversationId: string): Promise<ChatConversationMessage[]> {
  const actor = await resolveActor(userId, false);
  if (!actor) return [];
  if (await assistantBlocked(actor.organizationId)) return [];
  const admin = await loadAdmin();
  const { data: conversation } = await admin
    .from("ai_conversations")
    .select("id")
    .eq("id", conversationId)
    .eq("organization_id", actor.organizationId)
    .eq("user_id", actor.userId)
    .maybeSingle();
  if (!conversation) return [];

  await portalOutcomesForUser(userId, { conversationId: conversation.id });

  // Cele mai noi mesaje, afișate în ordinea în care au fost scrise.
  const { data: rows, error } = await admin
    .from("ai_messages")
    .select("id,role,content,created_at,sources,context_used")
    .eq("conversation_id", conversation.id)
    .eq("organization_id", actor.organizationId)
    .order("created_at", { ascending: false })
    .limit(200);
  if (error) console.error("[ai] conversation read failed", error.message);

  const messages: ChatConversationMessage[] = (rows ?? []).reverse().map((row) => ({
    id: row.id,
    role: row.role === "assistant" ? "assistant" : "user",
    content: row.content,
    createdAt: row.created_at,
    sources: Array.isArray(row.sources) ? (row.sources as { type: string; id: string; label: string }[]) : [],
    ...(Array.isArray(row.context_used) && row.context_used.includes(AI_MESSAGE_FAILED) ? { failed: true } : {}),
    ...(Array.isArray(row.context_used) && row.context_used.includes(AI_MESSAGE_STOPPED) ? { stopped: true } : {}),
  }));
  return withInterruptedNotice(messages);
}

/**
 * O întrebare salvată, după care nu a mai venit nimic (cererea a fost oprită înainte ca răspunsul sau eroarea să se
 * salveze), apare cu o eroare vizibilă după ea. Nimic nu se scrie: mesajul se arată cât timp întrebarea rămâne ultima.
 */
export function withInterruptedNotice(messages: ChatConversationMessage[], now: Date = new Date()): ChatConversationMessage[] {
  const last = messages[messages.length - 1];
  if (!last || last.role !== "user") return messages;
  const asked = Date.parse(last.createdAt);
  if (!Number.isFinite(asked) || now.getTime() - asked < HABI_INTERRUPTED_AFTER_MS) return messages;
  return [...messages, { id: `intrerupt-${last.id}`, role: "assistant", failed: true, content: HABI_INTERRUPTED_MESSAGE, createdAt: new Date(asked + HABI_INTERRUPTED_AFTER_MS).toISOString(), sources: [] }];
}

/** Șterge o conversație proprie, cu mesajele ei. O conversație a altcuiva rămâne neatinsă. */
export async function deleteChatConversationForUser(userId: string, conversationId: string): Promise<{ ok: true } | { ok: false; message: string }> {
  const actor = await resolveActor(userId, false);
  if (!actor) return { ok: false, message: NO_AGENCY };
  const { deleteOwnConversation } = await import("@/lib/ai/memory/conversation.server");
  const deleted = await deleteOwnConversation(await loadAdmin(), actor, conversationId);
  return deleted ? { ok: true } : { ok: false, message: "Conversația nu a putut fi ștearsă." };
}

function crmFailure(message: string): CrmTurnResult {
  return { status: "failed", answer: "", toolCalls: [], sources: [], warnings: [], contextUsed: [], intent: "search", run: null, message };
}

/** Întreabă agentul CRM. Nicio dată CRM nu se modifică în acest apel. */
export async function crmTurnForUser(
  userId: string,
  data: { question: string; leadId?: string | null | undefined; contactId?: string | null | undefined; conversationId?: string | null | undefined },
): Promise<CrmTurnResult & { conversationId: string | null }> {
  const actor = await resolveActor(userId, true);
  if (!actor) return { ...crmFailure(NO_AGENCY), conversationId: null };
  const blocked = await assistantBlocked(actor.organizationId);
  if (blocked) return { ...crmFailure(blocked), conversationId: null };
  const { runCrmTurn } = await import("@/lib/ai/agents/crm/runtime.server");
  const conversationId = await beginExchange(actor, data.conversationId, data.question);
  const result = await runCrmTurn(actor, { question: data.question, leadId: data.leadId ?? null, contactId: data.contactId ?? null });
  if (result.status === "ok") await finishExchange(actor, conversationId, [{ content: result.answer, sources: result.sources, contextUsed: result.contextUsed }]);
  return { ...result, conversationId };
}

export type CrmDecision = { ok: true; run: CrmRunView } | { ok: false; message: string };

/** Aprobă sau respinge acțiunea propusă. Execuția are loc doar la aprobare. */
export async function crmDecisionForUser(userId: string, runId: string, approved: boolean, db?: unknown): Promise<CrmDecision> {
  const actor = await resolveActor(userId, true);
  if (!actor) return { ok: false, message: NO_AGENCY };
  const blocked = await assistantBlocked(actor.organizationId);
  if (blocked) return { ok: false, message: blocked };
  const { resumeCrmWorkflow } = await import("@/lib/ai/agents/crm/runtime.server");
  const result = await resumeCrmWorkflow(actor, runId, approved, db);
  // Rezultatul deciziei intră în conversația din care a pornit propunerea: Habi știe la întrebarea următoare ce s-a făcut.
  if (result.ok && result.run.conversationId) {
    const { crmDecisionText } = await import("@/lib/ai/assistant/turn-text");
    await finishExchange(actor, result.run.conversationId, [{ content: crmDecisionText(result.run) }]);
  }
  return result;
}

/**
 * HP1 — rezultatul venit de la portaluri pentru publicările și retragerile aprobate: scris o singură dată în
 * conversație, când toate trimiterile s-au încheiat. O eroare aici nu oprește nimic din ce o cheamă.
 */
export async function portalOutcomesForUser(userId: string, filter: { conversationId?: string | null; runId?: string | null }): Promise<{ pending: boolean; texts: string[] }> {
  try {
    const actor = await resolveActor(userId, true);
    if (!actor) return { pending: false, texts: [] };
    const { settlePortalOutcomes } = await import("@/lib/ai/agents/crm/runtime.server");
    return await settlePortalOutcomes(actor, filter);
  } catch (error) {
    console.error("[habi-portal] outcome read failed", error instanceof Error ? error.message.slice(0, 200) : "");
    return { pending: false, texts: [] };
  }
}

/** Rulările proprii ale agentului CRM, cu starea persistată. */
export async function crmRunsForUser(userId: string): Promise<CrmRunView[]> {
  const actor = await resolveActor(userId, true);
  if (!actor) return [];
  if (await assistantBlocked(actor.organizationId)) return [];
  const { listCrmRuns } = await import("@/lib/ai/agents/crm/runtime.server");
  return listCrmRuns(actor);
}

/** Rutează cererea, construiește planul și îl rulează până la aprobare sau final. */
export async function managerTurnForUser(
  userId: string,
  data: {
    request: string;
    propertyIds?: string[] | undefined;
    channel?: MarketingChannel | undefined;
    contentType?: MarketingContentType | undefined;
    tone?: MarketingTone | undefined;
    length?: MarketingLength | undefined;
    conversationId?: string | null | undefined;
  },
): Promise<ManagerTurnResult & { conversationId: string | null }> {
  const actor = await resolveActor(userId, true);
  if (!actor) return { status: "failed", run: null, message: "Habitoo Manager este disponibil doar utilizatorilor unei agenții.", conversationId: null };
  const blocked = await assistantBlocked(actor.organizationId);
  if (blocked) return { status: "failed", run: null, message: blocked, conversationId: null };
  const { runManagerTurn } = await import("@/lib/ai/agents/manager/runtime.server");
  const conversationId = await beginExchange(actor, data.conversationId, data.request);
  const result = await runManagerTurn(actor, {
    request: data.request,
    propertyIds: data.propertyIds ?? [],
    channel: data.channel,
    contentType: data.contentType,
    tone: data.tone,
    length: data.length,
  });
  if (result.run) {
    const { managerText } = await import("@/lib/ai/assistant/turn-text");
    await finishExchange(actor, conversationId, [{ content: managerText(result.run) }]);
  }
  return { ...result, conversationId };
}

/** Aprobă sau respinge acțiunea propusă de plan. Execuția are loc doar la aprobare. */
export async function managerDecisionForUser(userId: string, runId: string, approved: boolean): Promise<ManagerDecision> {
  const actor = await resolveActor(userId, true);
  if (!actor) return { ok: false, message: "Habitoo Manager este disponibil doar unei agenții." };
  const blocked = await assistantBlocked(actor.organizationId);
  if (blocked) return { ok: false, message: blocked };
  const { decideManagerAction } = await import("@/lib/ai/agents/manager/runtime.server");
  return decideManagerAction(actor, runId, approved);
}

/** Planurile proprii, cu starea persistată. */
export async function managerRunsForUser(userId: string): Promise<ManagerRunView[]> {
  const actor = await resolveActor(userId, true);
  if (!actor) return [];
  if (await assistantBlocked(actor.organizationId)) return [];
  const { listManagerRuns } = await import("@/lib/ai/agents/manager/runtime.server");
  return listManagerRuns(actor);
}

/** Generează conținut de marketing. Previzualizare: nicio dată nu se modifică. */
export async function marketingTurnForUser(
  userId: string,
  data: {
    propertyIds: string[];
    channel: MarketingChannel;
    contentType: MarketingContentType;
    tone: MarketingTone;
    length: MarketingLength;
    notes?: string | null | undefined;
    /** Numai din fereastra lui Habi: conversația și cererea scrisă sau aleasă acolo. */
    conversationId?: string | null | undefined;
    message?: string | null | undefined;
  },
): Promise<MarketingTurnResult & { conversationId: string | null }> {
  const actor = await resolveActor(userId, true);
  if (!actor) return { status: "failed", run: null, message: "Marketing Agent este disponibil doar utilizatorilor unei agenții.", conversationId: null };
  const blocked = await marketingBlocked(actor.organizationId);
  if (blocked) return { status: "failed", run: null, message: blocked, conversationId: null };
  const { runMarketingTurn } = await import("@/lib/ai/agents/marketing/runtime.server");
  const conversationId = data.message ? await beginExchange(actor, data.conversationId, data.message) : null;
  const result = await runMarketingTurn(actor, {
    propertyIds: data.propertyIds,
    channel: data.channel,
    contentType: data.contentType,
    tone: data.tone,
    length: data.length,
    notes: data.notes ?? null,
  });
  const texts = result.run?.results ?? [];
  if (texts.length > 0) {
    const { marketingText } = await import("@/lib/ai/assistant/turn-text");
    await finishExchange(actor, conversationId, texts.map((item) => ({ content: marketingText(item.content) })));
  }
  return { ...result, conversationId };
}
