/** Emailurile către platformă pentru suport: tichet nou și răspunsul utilizatorului. Reguli pure. */
import { replyAddress, type PlatformRequestEmailData } from "./platform-request-email";
import { personLine, type PortalEmailPerson } from "./portal-activation-email";
import { romaniaDateTime } from "./registration-request-email";

export const SUPPORT_INBOX_URL = "https://crm.habitoo.ro/superadmin/support";
export const SUPPORT_TICKET_EMAIL_ACTION = "support_ticket.request_email";
export const SUPPORT_REPLY_EMAIL_ACTION = "support_ticket.reply_email";
export const SUPPORT_REPLY_BY_EMAIL_NOTE = "Răspunsul trimis prin email ajunge direct la utilizator și nu apare în tichet.";

/** Aceleași etichete ca în pagina de suport (`SUPPORT_CATEGORIES`). */
const CATEGORY_LABELS: Record<string, string> = {
  technical: "Problemă tehnică",
  billing: "Facturare și abonament",
  feature_request: "Cerere funcționalitate",
  data_import: "Date, import și portaluri",
  account_access: "Cont și acces",
  other: "Altele",
};

export interface SupportEmailTicket {
  id: string;
  subject: string;
  category: string;
  contextPath: string | null;
  createdAt: string;
  agencyName: string | null;
}

export function supportTicketEmail(input: {
  ticket: SupportEmailTicket;
  /** Cel care a scris mesajul: la tichet nou, cel care l-a deschis; la răspuns, cel care răspunde. */
  user: PortalEmailPerson;
  /** Textul mesajului, întreg. */
  body: string;
  /** Id-ul mesajului, doar la răspuns. */
  replyMessageId?: string;
}): { data: PlatformRequestEmailData; idempotencyKey: string; replyTo: string | null } {
  const { ticket } = input;
  const reply = input.replyMessageId !== undefined;
  const agency = ticket.agencyName?.trim() || "Fără agenție";
  const page = ticket.contextPath?.trim() ?? "";
  return {
    data: {
      subject: `${reply ? "Răspuns la tichet" : "Tichet nou"}: ${ticket.subject} – ${agency}`,
      heading: reply ? "Răspuns nou la un tichet" : "Tichet nou de suport",
      rows: [
        { label: "Agenție", value: agency },
        { label: "Utilizator", value: personLine(input.user) },
        { label: "Categorie", value: CATEGORY_LABELS[ticket.category] ?? ticket.category },
        ...(page ? [{ label: "Pagina de unde a fost deschis", value: page }] : []),
        { label: "Deschis la", value: romaniaDateTime(ticket.createdAt) },
      ],
      note: input.body,
      actionLabel: "Deschide în Suport",
      actionUrl: SUPPORT_INBOX_URL,
      actionNote: SUPPORT_REPLY_BY_EMAIL_NOTE,
    },
    idempotencyKey: reply ? `support-ticket-reply-${input.replyMessageId}` : `support-ticket-${ticket.id}`,
    replyTo: replyAddress(input.user.email),
  };
}
