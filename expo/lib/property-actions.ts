// MB1 — the property record's actions (offer, collaborator, clone, archive, delete, agent, documents, statistics, owner report).
// Pure rules only: what rows the record shows and what a button says. Rights, reasons and every sentence about a rule come
// from the CRM (`getMobilePropertyActions` and the operation each screen calls); without that answer (an older server)
// the record shows only what it could always do.
import type {
  GetMobileOwnerReportsOutput,
  GetMobilePropertyActionsOutput,
  GetMobilePropertyOfferOutput,
  PrepareMobilePropertyOfferInput,
} from "./api.gen";

export type PropertyActions = GetMobilePropertyActionsOutput;
export type OfferDraft = GetMobilePropertyOfferOutput;
export type OfferKind = PrepareMobilePropertyOfferInput["kind"];
export type OfferChannel = PrepareMobilePropertyOfferInput["channel"];
export type OfferRecipient = OfferDraft["recipients"][number];
export type OwnerReports = GetMobileOwnerReportsOutput;
export type OwnerReport = OwnerReports["reports"][number];

export type ActionKey = "offer" | "collaborator" | "promotion" | "activity" | "commission" | "documents" | "stats" | "report" | "more";
export type ActionRow = { key: ActionKey; label: string; detail: string | null };
export type ActionGroup = { title: string; rows: ActionRow[] };

/** „20 de documente”: „de” after numbers whose last two digits are 00 or 20–99. */
export function counted(n: number, one: string, many: string): string {
  if (n === 1) return one;
  const tail = n % 100;
  return `${n} ${n > 0 && (tail === 0 || tail >= 20) ? "de " : ""}${many}`;
}

export function documentsDetail(count: number | null): string | null {
  if (count === null) return null;
  return count === 0 ? "Niciun document" : counted(count, "Un document", "documente");
}

export type MoreKey = "clone" | "archive" | "agent" | "remove";
export type MoreRow = { key: MoreKey; label: string; detail: string | null; destructive: boolean };

/** The rare actions, in the order of the site's menu; each one only when the CRM says the agent may. */
export function moreActions(actions: PropertyActions | null): MoreRow[] {
  if (!actions) return [];
  const rows: MoreRow[] = [];
  if (actions.clone) rows.push({ key: "clone", label: "Clonează anunțul", detail: null, destructive: false });
  if (actions.archive.can) rows.push({ key: "archive", label: actions.archive.archived ? "Dezarhivează" : "Arhivează", detail: null, destructive: false });
  if (actions.agent.canChange) rows.push({ key: "agent", label: "Schimbă agentul", detail: actions.agent.name, destructive: false });
  if (actions.remove.can) rows.push({ key: "remove", label: "Șterge anunțul", detail: null, destructive: true });
  return rows;
}

/** The groups the record shows under „Anunț”. Activity and commission need nothing new from the CRM, so they are always there. */
export function actionGroups(actions: PropertyActions | null): ActionGroup[] {
  const clients: ActionRow[] = [];
  if (actions) {
    clients.push({ key: "offer", label: "Trimite oferta", detail: actions.offer.reason ? "Indisponibil" : "Unui client" });
    clients.push({ key: "collaborator", label: "Trimite unui colaborator", detail: actions.collaborator.reason ? "Indisponibil" : "Link neutru" });
  }
  // MB2: only a CRM that knows „Promovare” says so; an older one leaves the row out.
  if (actions?.promotion === true) clients.push({ key: "promotion", label: "Promovare", detail: "Rețele sociale" });
  clients.push({ key: "activity", label: "Activitate nouă", detail: null }, { key: "commission", label: "Comision nou", detail: null });
  const groups: ActionGroup[] = [{ title: "Clienți și activitate", rows: clients }];
  if (!actions) return groups;
  const file: ActionRow[] = [
    { key: "documents", label: "Documente", detail: documentsDetail(actions.documents) },
    { key: "stats", label: "Statistici portaluri", detail: "30 de zile" },
  ];
  if (actions.ownerReport) file.push({ key: "report", label: "Raport pentru proprietar", detail: null });
  groups.push({ title: "Dosar și rezultate", rows: file });
  const more = moreActions(actions);
  if (more.length > 0) groups.push({ title: "", rows: [{ key: "more", label: "Mai multe acțiuni", detail: null }] });
  return groups;
}

/** What the main button of the offer screen says, as in the site's window. */
export function offerButton(channel: OfferChannel, label: string, state: { busy: boolean; handoff: boolean }): string {
  if (state.busy) return "Se procesează…";
  if (state.handoff) return "Am trimis mesajul";
  if (channel === "copy") return "Distribuie linkul";
  if (channel === "email") return "Trimite emailul";
  return `Deschide ${label}`;
}

/** The field a channel sends to: the e-mail address for e-mail, the phone otherwise; sharing needs neither. */
export function offerRecipient(channel: OfferChannel, fields: { phone: string; email: string }): string {
  return channel === "email" ? fields.email.trim() : channel === "copy" ? "" : fields.phone.trim();
}

/** An iPhone separates the number from the text with `&`, as the site does for Safari. */
export function smsLink(url: string, ios: boolean): string {
  return ios ? url.replace("?body=", "&body=") : url;
}

/** Search starts from two characters, so one letter does not ask the CRM for half the agency's contacts. */
export function offerSearchable(q: string): boolean {
  return q.trim().length >= 2;
}

export function offerRequest(
  id: string,
  kind: OfferKind,
  form: { channel: OfferChannel; phone: string; email: string; message: string; sendKey: string; code: string | null; picked: OfferRecipient | null },
): PrepareMobilePropertyOfferInput {
  const base = { id, kind, channel: form.channel, recipient: offerRecipient(form.channel, form), message: form.message, sendKey: form.sendKey };
  if (kind === "client") return { ...base, contactId: form.picked?.contactId ?? null, leadId: form.picked?.leadId ?? null };
  const manual = form.email.trim() || form.phone.trim() || "Destinatar manual";
  return { ...base, ...(form.code ? { code: form.code } : {}), agentId: form.picked?.agentId ?? null, recipientName: form.picked ? `${form.picked.name} — ${form.picked.detail}` : manual };
}

const two = (n: number) => String(n).padStart(2, "0");
/** The name a photographed document is saved under. */
export function documentName(now: Date): string {
  return `Document-${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}-${two(now.getHours())}${two(now.getMinutes())}.jpg`;
}

/** Deleting asks first; the request carries the confirmation, and the CRM refuses one without it. */
export function deleteRequest(id: string, confirmed: boolean): { id: string; confirmed: boolean } | null {
  return confirmed ? { id, confirmed: true } : null;
}

export const REPORT_TONE = { info: "text-foreground", success: "text-foreground", neutral: "text-muted-foreground", warning: "text-destructive" } as const;
