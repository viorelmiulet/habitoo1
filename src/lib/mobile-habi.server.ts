/** Habi – asistentul AI pentru aplicația de telefon: aceleași nuclee și aceleași rute ca panoul de pe site. */
import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/integrations/supabase/types";
import { CHAT_ERROR, crmDecisionText, managerDecisionText, managerText, marketingText, NOT_SAVED } from "@/lib/ai/assistant/turn-text";
import { crmApproval, habiPage, habiRoute, managerApproval, plainAnswer, type HabiApprovalSource, type HabiContext } from "@/lib/mobile-habi";

type Entry = { content: string; warnings: string[]; note: string | null; copyable: boolean };
type Approval = NonNullable<ReturnType<typeof crmApproval>>;
export type MobileHabiTurn = {
  entries: Entry[];
  conversationId: string | null;
  /** Acțiunea care așteaptă aprobare după acest pas; contează doar când `approvalTouched`. */
  approval: Approval | null;
  approvalTouched: boolean;
  error: string | null;
  opens: "property_check" | null;
};

const entry = (content: string, extra: Partial<Entry> = {}): Entry => ({ content: plainAnswer(content), warnings: [], note: null, copyable: false, ...extra });

export async function runMobileHabiTurn(
  db: SupabaseClient<Database>,
  userId: string,
  input: HabiContext & { message: string; conversationId?: string | null | undefined },
): Promise<MobileHabiTurn> {
  const page = habiPage(input);
  const text = input.message.trim();
  const { route, typed } = habiRoute(text, page);
  const base: MobileHabiTurn = { entries: [], conversationId: input.conversationId ?? null, approval: null, approvalTouched: false, error: null, opens: null };
  const cores = await import("@/lib/ai/assistant/cores.server");

  if (route.kind === "listing_check") return { ...base, opens: "property_check" };

  if (route.kind === "crm") {
    const result = await cores.crmTurnForUser(userId, { question: text, leadId: page.leadId, contactId: page.contactId, conversationId: input.conversationId ?? null });
    const conversationId = result.conversationId ?? base.conversationId;
    if (result.status !== "ok") return { ...base, conversationId, error: result.message ?? CHAT_ERROR };
    return { ...base, conversationId, entries: [entry(result.answer, { warnings: result.warnings })], approval: result.run ? crmApproval(result.run) : null, approvalTouched: true };
  }

  if (route.kind === "manager") {
    const result = await cores.managerTurnForUser(userId, { request: text, propertyIds: page.propertyId ? [page.propertyId] : [], conversationId: input.conversationId ?? null });
    const conversationId = result.conversationId ?? base.conversationId;
    if (!result.run) return { ...base, conversationId, error: result.message ?? CHAT_ERROR };
    return {
      ...base,
      conversationId,
      entries: [entry(managerText(result.run))],
      approval: managerApproval(result.run),
      approvalTouched: true,
      error: result.status !== "ok" && result.message ? result.message : null,
    };
  }

  if (route.kind === "marketing" && page.propertyId) {
    const result = await cores.marketingTurnForUser(userId, {
      propertyIds: [page.propertyId],
      channel: route.channel,
      contentType: route.contentType,
      tone: "professional",
      length: "standard",
      notes: typed ? text : null,
      conversationId: input.conversationId ?? null,
      message: text,
    });
    const conversationId = result.conversationId ?? base.conversationId;
    const results = result.run?.results ?? [];
    if (results.length === 0) return { ...base, conversationId, error: result.message ?? result.run?.message ?? "Textul nu a putut fi generat." };
    return { ...base, conversationId, entries: results.map((item) => ({ content: marketingText(item.content), warnings: [], note: NOT_SAVED, copyable: true })) };
  }

  const response = await cores.chatTurnForUser(db, userId, { message: text, conversationId: input.conversationId ?? null, propertyId: page.propertyId });
  const conversationId = response.conversationId ?? base.conversationId;
  if (response.status !== "ok") return { ...base, conversationId, error: response.message ?? CHAT_ERROR };
  return { ...base, conversationId, entries: [entry(response.answer, { warnings: response.warnings })] };
}

/** Aprobă sau respinge acțiunea propusă. Execuția are loc doar la aprobare, în nucleul site-ului. */
export async function decideMobileHabi(userId: string, source: HabiApprovalSource, runId: string, approved: boolean) {
  const cores = await import("@/lib/ai/assistant/cores.server");
  if (source === "crm") {
    const result = await cores.crmDecisionForUser(userId, runId, approved);
    if (!result.ok) return { entries: [], approval: null, error: result.message };
    return { entries: [entry(crmDecisionText(result.run))], approval: null, error: null };
  }
  const result = await cores.managerDecisionForUser(userId, runId, approved);
  if (!result.ok) return { entries: [], approval: null, error: result.message };
  return { entries: [entry(managerDecisionText(result.run))], approval: managerApproval(result.run), error: null };
}

/** Conversațiile salvate și propunerile care încă așteaptă aprobarea agentului. */
export async function loadMobileHabiHistory(userId: string) {
  const cores = await import("@/lib/ai/assistant/cores.server");
  const [conversations, crmRuns, plans] = await Promise.all([cores.chatConversationsForUser(userId), cores.crmRunsForUser(userId), cores.managerRunsForUser(userId)]);
  const stamp = (value: string) => {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? new Date(0).toISOString() : date.toISOString();
  };
  return {
    conversations: conversations.map((row) => ({ id: row.id, title: row.title, updatedAt: stamp(row.updatedAt) })),
    waiting: [...crmRuns.flatMap((run) => crmApproval(run) ?? []), ...plans.flatMap((run) => managerApproval(run) ?? [])],
  };
}
