/** Habi – asistentul AI pentru aplicația de telefon: aceleași nuclee și aceleași rute ca panoul de pe site. */
import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/integrations/supabase/types";
import { CHAT_ERROR, crmDecisionText, managerDecisionText, marketingText, NOT_SAVED } from "@/lib/ai/assistant/turn-text";
import { CRM_URL } from "@/lib/host";
import { crmApproval, habiPage, habiRoute, managerApproval, plainAnswer, portalProposalNote, type HabiApprovalSource, type HabiContext } from "@/lib/mobile-habi";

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
  input: HabiContext & { message: string; conversationId?: string | null | undefined; newConversationId?: string | null | undefined; /** Adresa de bază a linkurilor către site. */ linkBase?: string | undefined },
  /** Răspunsul pe măsură ce este scris și oprirea cerută de utilizator (HR2). Fără ele, calea este cea de până acum. */
  live: Parameters<typeof import("@/lib/ai/assistant/cores.server").chatTurnForUser>[3] = {},
): Promise<MobileHabiTurn> {
  const page = habiPage(input);
  const text = input.message.trim();
  const { route, typed } = habiRoute(text, page);
  const base: MobileHabiTurn = { entries: [], conversationId: input.conversationId ?? null, approval: null, approvalTouched: false, error: null, opens: null };
  const cores = await import("@/lib/ai/assistant/cores.server");

  if (route.kind === "listing_check") return { ...base, opens: "property_check" };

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

  // Un singur asistent pentru orice mesaj scris liber: istoricul conversației, ecranul deschis și toate instrumentele permise.
  const response = await cores.chatTurnForUser(db, userId, {
    message: text,
    conversationId: input.conversationId ?? null,
    propertyId: page.propertyId,
    leadId: page.leadId,
    contactId: page.contactId,
    home: page.kind === "home",
    shortcut: route.kind === "daily" ? "daily" : route.kind === "chat" ? (route.preset ?? null) : null,
    newConversationId: input.newConversationId ?? null,
  }, live);
  const conversationId = response.conversationId ?? base.conversationId;
  if (response.status !== "ok") return { ...base, conversationId, error: response.message ?? CHAT_ERROR };
  // O acțiune propusă apare cu aceleași butoane ca până acum; se execută doar după aprobare.
  // Un răspuns oprit nu atinge aprobările: propunerea neterminată nu a ajuns la aprobare.
  // HP1: o propunere de portal vine și cu linkul anunțului, ca text: o aplicație mai veche îl arată sub răspuns.
  const note = response.run ? portalProposalNote(response.run, input.linkBase ?? CRM_URL) : null;
  return { ...base, conversationId, entries: [entry(response.answer, { warnings: response.warnings, ...(note ? { note } : {}) })], approval: response.run ? crmApproval(response.run) : null, approvalTouched: response.stopped !== true };
}

/** Aprobă sau respinge acțiunea propusă. Execuția are loc doar la aprobare, în nucleul site-ului. */
export async function decideMobileHabi(userId: string, source: HabiApprovalSource, runId: string, approved: boolean, db?: unknown) {
  const cores = await import("@/lib/ai/assistant/cores.server");
  if (source === "crm") {
    const result = await cores.crmDecisionForUser(userId, runId, approved, db);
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
