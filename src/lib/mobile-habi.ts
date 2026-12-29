/** Reguli pure pentru Habi – asistentul AI în aplicația de telefon (testate fără bază de date). */
import { crmApprovalView, managerApprovalView, type ApprovalView } from "@/lib/ai/assistant/approval";
import { assistantSuggestions, routeAssistantMessage, type AssistantPage, type AssistantRoute } from "@/lib/ai/assistant/assistant";

export const HABI_MAX_CHARS = 4000;

export type HabiContext = { propertyId?: string | null | undefined; leadId?: string | null | undefined; contactId?: string | null | undefined; home?: boolean | undefined };

/** Ecranul din care a fost deschis Habi, în forma pe care o folosește și site-ul. */
export function habiPage(context: HabiContext): AssistantPage {
  const base = { propertyId: null, leadId: null, contactId: null };
  if (context.propertyId) return { kind: "property", ...base, propertyId: context.propertyId };
  if (context.leadId) return { kind: "lead", ...base, leadId: context.leadId };
  if (context.contactId) return { kind: "contact", ...base, contactId: context.contactId };
  return { kind: context.home ? "home" : "other", ...base };
}

/** Aceleași sugestii ca pe site, după ecran. */
export function habiSuggestions(page: AssistantPage): { label: string; message: string }[] {
  return assistantSuggestions(page).map(({ label, message }) => ({ label, message }));
}

/** O sugestie apăsată își păstrează scurtătura de pe site; un mesaj scris liber ajunge mereu la același asistent. */
export function habiRoute(message: string, page: AssistantPage): { route: AssistantRoute; typed: boolean } {
  const suggestion = assistantSuggestions(page).find((item) => item.message === message.trim());
  return suggestion ? { route: suggestion.route, typed: false } : { route: routeAssistantMessage(message, page), typed: true };
}

/** Telefonul arată text simplu: o legătură către o pagină a site-ului rămâne doar cu numele ei. */
export function plainAnswer(text: string): string {
  return text
    .replace(/\[([^\]\n]+)\]\((?:[^()\n]|\([^()\n]*\))*\)/g, "$1")
    .replace(/\*\*([^*\n]+)\*\*/g, "$1")
    .replace(/^#{1,6}\s+/gm, "");
}

export type HabiApprovalSource = "crm" | "manager";

function approval(source: HabiApprovalSource, runId: string, view: ApprovalView | null) {
  if (!view) return null;
  return {
    source,
    runId,
    badge: view.badge,
    title: view.title,
    entity: view.entity,
    precondition: view.precondition,
    changes: view.changes.map((change) => ({ label: change.label, from: change.from, to: change.to })),
    assignee: view.assignee,
    dueAt: view.dueAt,
    reason: view.reason,
    warnings: view.warnings,
  };
}

/** Acțiunea care așteaptă aprobarea agentului, cu aceleași rânduri ca pe cardul de pe site. */
export function crmApproval(run: Parameters<typeof crmApprovalView>[0] & { id: string; status: string }) {
  return run.status === "suspended" ? approval("crm", run.id, crmApprovalView(run)) : null;
}

export function managerApproval(run: Parameters<typeof managerApprovalView>[0] & { id: string }) {
  return approval("manager", run.id, managerApprovalView(run));
}
