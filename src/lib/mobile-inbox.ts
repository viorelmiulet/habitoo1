/** Reguli pure pentru Notificări și WhatsApp în aplicația de telefon (testate fără bază de date). */
import { safeInternalPath } from "@/lib/host";
import { isWithinWhatsappWindow, WHATSAPP_NO_PHONE_MESSAGE, WHATSAPP_WINDOW_EXPIRED_MESSAGE, type WhatsappConversationView, type WhatsappTarget } from "@/lib/whatsapp/templates";

/** Notificările arătate agentului: aceleași ca pe site (nerezolvate, fără raportul de publicare). */
export const NOTIFICATION_TYPE_FILTER = "type.is.null,type.neq.portal_publish_done";
export const NOTIFICATIONS_PAGE = 50;

export type NotificationKind = "lead" | "match" | "activity" | "portal" | "other";

/**
 * Ce înseamnă „de portal”, scris o singură dată: tipul `portal` sau orice tip care începe cu `portal_`.
 * Același tipar îl citesc `notificationKind` și filtrele din baza de date (operatorul `match`, adică `~`).
 */
export const PORTAL_NOTIFICATION_PATTERN = "^portal(_|$)";

const PORTAL_NOTIFICATION = new RegExp(PORTAL_NOTIFICATION_PATTERN);

export function isPortalNotificationType(type: string | null | undefined): boolean {
  return typeof type === "string" && PORTAL_NOTIFICATION.test(type);
}

/** Filtrul `.or(...)` pentru notificările care nu sunt de portal (cele fără tip rămân). */
export const NON_PORTAL_NOTIFICATION_FILTER = `type.is.null,type.not.match."${PORTAL_NOTIFICATION_PATTERN}"`;

/** Filele listei de pe telefon: tot ce nu e de portal, necititele care nu sunt de portal, doar cele de portal. */
export const NOTIFICATION_FILTERS = ["main", "unread", "portal"] as const;
export type NotificationFilter = (typeof NOTIFICATION_FILTERS)[number];

export function notificationKind(type: string | null | undefined): NotificationKind {
  if (!type) return "other";
  if (type === "lead") return "lead";
  if (type === "match" || type === "active_match") return "match";
  if (type === "activity" || type === "calendar" || type === "followup") return "activity";
  if (isPortalNotificationType(type)) return "portal";
  return "other";
}

export type NotificationOpens = { screen: "property" | "portals" | "request" | "contact" | "lead" | "leads" | "matches"; id: string | null };

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";

/** Linkul de pe site al notificării → ecranul din telefon; `null` când telefonul nu are acel ecran. */
export function notificationOpens(link: string | null | undefined): NotificationOpens | null {
  const path = safeInternalPath(link);
  if (!path) return null;
  const [route = "", query = ""] = path.split("?");
  const params = new URLSearchParams(query);
  const one = (prefix: string) => new RegExp(`^/app/${prefix}/(${UUID})$`, "i").exec(route)?.[1]?.toLowerCase() ?? null;
  const property = one("properties");
  if (property) return { screen: params.get("tab") === "publishing" ? "portals" : "property", id: property };
  const request = one("requests");
  if (request) return { screen: "request", id: request };
  const contact = one("contacts");
  if (contact) return { screen: "contact", id: contact };
  if (route === "/app/leads") {
    const lead = params.get("lead");
    return lead && new RegExp(`^${UUID}$`, "i").test(lead) ? { screen: "lead", id: lead.toLowerCase() } : { screen: "leads", id: null };
  }
  if (route === "/app/potriviri-noi") return { screen: "matches", id: null };
  return null;
}

/** Adresa de pe site a unei notificări fără ecran pe telefon. */
export function notificationWebUrl(base: string, link: string | null | undefined): string | null {
  const path = safeInternalPath(link);
  return path ? `${base.replace(/\/+$/, "")}${path}` : null;
}

export type MobileWhatsappStatus = "pending" | "sent" | "delivered" | "read" | "failed";

/** Stările din bază → cele cinci arătate agentului („accepted” și „unknown” înseamnă trimis). */
export function whatsappStatus(status: string | null | undefined): MobileWhatsappStatus {
  return status === "pending" || status === "delivered" || status === "read" || status === "failed" ? status : "sent";
}

export function whatsappTarget(input: { contactId?: string | undefined; leadId?: string | undefined; phone?: string | undefined }): WhatsappTarget {
  if (input.contactId) return { contactId: input.contactId };
  if (input.leadId) return { leadId: input.leadId };
  return { phone: input.phone ?? "" };
}

export const MOBILE_WHATSAPP_NOT_CONNECTED = "WhatsApp nu este conectat. Conectează-l din pagina WhatsApp de pe site.";

const iso = (value: string | null | undefined): string | null => {
  const t = value ? Date.parse(value) : NaN;
  return Number.isFinite(t) ? new Date(t).toISOString() : null;
};
export const isoOrNull = iso;

/** Conversația de pe site, în forma telefonului; aceeași regulă pentru cine poate scrie și când. */
export function toMobileThread(view: WhatsappConversationView, now: number = Date.now()) {
  const viaQr = view.provider === "web_gateway";
  const windowOpen = viaQr || isWithinWhatsappWindow(view.lastInboundAt, now);
  const notice = !view.connected
    ? MOBILE_WHATSAPP_NOT_CONNECTED
    : !view.phone
      ? WHATSAPP_NO_PHONE_MESSAGE
      : !windowOpen
        ? `${WHATSAPP_WINDOW_EXPIRED_MESSAGE} Șabloanele se trimit de pe site.`
        : null;
  return {
    connected: view.connected,
    viaQr,
    phone: view.phone,
    unread: view.unread ?? 0,
    canWrite: notice === null,
    notice,
    messages: view.messages.map((m) => ({
      id: m.id,
      mine: m.direction === "outbound",
      text: m.body ?? (m.messageType ? `[${m.messageType}]` : "[mesaj]"),
      template: m.templateName,
      fromPhone: m.origin === "phone_app",
      status: whatsappStatus(m.status),
      at: iso(m.at),
      error: m.error,
    })),
  };
}
