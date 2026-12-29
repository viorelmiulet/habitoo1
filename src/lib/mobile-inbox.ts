/** Reguli pure pentru Notificări și WhatsApp în aplicația de telefon (testate fără bază de date). */
import { safeInternalPath } from "@/lib/host";
import { phonePageUrl } from "@/lib/mobile-links";
import { isWithinWhatsappWindow, WHATSAPP_NO_PHONE_MESSAGE, WHATSAPP_WINDOW_EXPIRED_MESSAGE, type WhatsappConversationView, type WhatsappTarget } from "@/lib/whatsapp/templates";

/** Notificările arătate agentului: aceleași ca pe site (nerezolvate, fără raportul de publicare). */
export const NOTIFICATION_TYPE_FILTER = "type.is.null,type.neq.portal_publish_done";
export const NOTIFICATIONS_PAGE = 50;

/** Stările în care un contract așteaptă semnături: cifra „de semnat” de pe Acasă. */
export const TO_SIGN_STATUSES = ["pending_signature", "partially_signed"] as const;

/**
 * Contractele de semnat. `read` numără prin clientul apelantului, deci vede exact contractele din lista lui.
 * O eroare lasă cifra nespusă (`undefined`), nu zero: telefonul arată „–”.
 */
export async function toSignCount(read: () => PromiseLike<{ count: number | null; error: unknown }>): Promise<number | undefined> {
  try {
    const { count, error } = await read();
    return error || typeof count !== "number" || !Number.isFinite(count) || count < 0 ? undefined : Math.floor(count);
  } catch {
    return undefined;
  }
}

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

/** Notificarea duce la pagina Colaborare a site-ului: propunerea din legătură, când există (cele vechi nu o au). */
export function notificationCollaboration(link: string | null | undefined): { proposalId: string | null } | null {
  const path = safeInternalPath(link);
  if (!path) return null;
  const [route = "", query = ""] = path.split("?");
  if (route !== "/app/collaboration") return null;
  const id = new URLSearchParams(query).get("propunere");
  return { proposalId: id && new RegExp(`^${UUID}$`, "i").test(id) ? id.toLowerCase() : null };
}

/** Adresa de pe site a unei notificări fără ecran pe telefon. */
export function notificationWebUrl(base: string, link: string | null | undefined): string | null {
  const path = safeInternalPath(link);
  return path ? phonePageUrl(base, path) : null;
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

/* ── Notificările de portal, rezumate pe zile (PT1a) ─────────────────────────────────────────── */

export const PORTAL_DAY_KINDS = ["failed", "republished", "published"] as const;
export type PortalDayKind = (typeof PORTAL_DAY_KINDS)[number];

/** Tipurile care intră într-un grup; `portal`, `portal_info`, `portal_schedule_executed` și restul rămân în afară. */
export const PORTAL_DAY_TYPES = ["portal_failure", "portal_publish_error", "portal_schedule_failed", "portal_republish_done", "portal_published"] as const;

export function portalDayKind(type: string | null | undefined): PortalDayKind | null {
  if (type === "portal_failure" || type === "portal_publish_error" || type === "portal_schedule_failed") return "failed";
  if (type === "portal_republish_done") return "republished";
  if (type === "portal_published") return "published";
  return null;
}

export const PORTAL_DAYS_MAX = 14;
/** Zile calendaristice (Europe/Bucharest), cu cea de azi. */
export const PORTAL_DAYS_WINDOW = 7;
/** Câte notificări citește serverul cel mult pentru rezumat; peste, ziua tăiată și cele mai vechi lipsesc. */
export const PORTAL_DAYS_READ_LIMIT = 2000;

const BUCHAREST_DAY = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Bucharest", year: "numeric", month: "2-digit", day: "2-digit" });

/** Ziua din România a unui moment, `YYYY-MM-DD`; `null` pentru o dată necitibilă. */
export function bucharestDay(at: number | string): string | null {
  const ms = typeof at === "number" ? at : Date.parse(at);
  return Number.isFinite(ms) ? BUCHAREST_DAY.format(new Date(ms)) : null;
}

/** Prima zi din fereastră: azi minus șase zile. */
export function portalDaysFirstDay(now: number): string {
  const today = bucharestDay(now) ?? new Date(now).toISOString().slice(0, 10);
  return new Date(Date.parse(`${today}T00:00:00Z`) - (PORTAL_DAYS_WINDOW - 1) * 86_400_000).toISOString().slice(0, 10);
}

/** Republicarea la care duce notificarea (`/app/properties?republicare=<id>`). */
export function republishBatchId(link: string | null | undefined): string | null {
  const path = safeInternalPath(link);
  if (!path) return null;
  const [route = "", query = ""] = path.split("?");
  if (route !== "/app/properties") return null;
  const id = new URLSearchParams(query).get("republicare");
  return id && new RegExp(`^${UUID}$`, "i").test(id) ? id.toLowerCase() : null;
}

export type PortalDayRow = {
  id: string;
  type: string | null;
  link: string | null;
  read_at: string | null;
  created_at: string;
  portal_property_id: string | null;
  portal_key: string | null;
};
export type RepublishReport = { succeeded: number; failed: number };
export type PortalDayGroup = { day: string; kind: PortalDayKind; listings: number; portals: number | null; errors: number; at: string; unread: boolean };

function notificationProperty(row: PortalDayRow): string | null {
  if (row.portal_property_id) return row.portal_property_id.toLowerCase();
  const opens = notificationOpens(row.link);
  return opens && (opens.screen === "property" || opens.screen === "portals") ? opens.id : null;
}

/**
 * Grupurile „zi + fel” din notificările de portal ale agentului. Regulă pură:
 * - `failed` / `published`: anunțuri distincte (coloana `portal_property_id`, altfel linkul); `portal_failure`
 *   fără anunț (cele despre cont) nu intră; `portals` = câte `portal_key` distincte, `null` dacă lipsește la vreuna;
 * - `republished`: suma reușitelor și a erorilor din rapoartele republicărilor zilei; o republicare fără raport
 *   citit nu intră, iar fără niciun raport grupul lipsește;
 * - doar ultimele 7 zile din România, cele mai noi întâi, cel mult 14 grupuri.
 * `incompleteDay`: ziua la care s-a oprit citirea; ea și cele mai vechi nu se arată, ca să nu numere mai puțin.
 */
export function portalDayGroups(
  rows: readonly PortalDayRow[],
  reports: ReadonlyMap<string, RepublishReport>,
  now: number,
  options: { unreadOnly?: boolean; incompleteDay?: string | null } = {},
): PortalDayGroup[] {
  const today = bucharestDay(now);
  if (!today) return [];
  const first = portalDaysFirstDay(now);
  type Acc = { day: string; kind: PortalDayKind; listings: Set<string>; portals: Set<string>; portalMissing: boolean; batches: Set<string>; sum: number; errors: number; at: number; unread: boolean };
  const groups = new Map<string, Acc>();
  for (const row of rows) {
    const kind = portalDayKind(row.type);
    if (!kind) continue;
    const at = Date.parse(row.created_at);
    const day = bucharestDay(at);
    if (!day || day < first || day > today) continue;
    if (options.incompleteDay && day <= options.incompleteDay) continue;
    let listing: string | null = null;
    let batch: string | null = null;
    let report: RepublishReport | undefined;
    if (kind === "republished") {
      batch = republishBatchId(row.link);
      report = batch ? reports.get(batch) : undefined;
      if (!batch || !report) continue;
    } else {
      listing = notificationProperty(row);
      if (!listing) {
        if (row.type === "portal_failure") continue;
        listing = `notification:${row.id}`;
      }
    }
    const key = `${day}|${kind}`;
    let acc = groups.get(key);
    if (!acc) {
      acc = { day, kind, listings: new Set(), portals: new Set(), portalMissing: false, batches: new Set(), sum: 0, errors: 0, at, unread: false };
      groups.set(key, acc);
    }
    if (at > acc.at) acc.at = at;
    if (!row.read_at) acc.unread = true;
    if (batch && report) {
      if (!acc.batches.has(batch)) {
        acc.batches.add(batch);
        acc.sum += Math.max(0, report.succeeded);
        acc.errors += Math.max(0, report.failed);
      }
      continue;
    }
    if (listing) acc.listings.add(listing);
    const portal = row.portal_key?.trim();
    if (portal) acc.portals.add(portal);
    else acc.portalMissing = true;
  }
  return [...groups.values()]
    .filter((g) => !options.unreadOnly || g.unread)
    .sort((a, b) => (a.day === b.day ? b.at - a.at : a.day < b.day ? 1 : -1))
    .slice(0, PORTAL_DAYS_MAX)
    .map((g) => ({
      day: g.day,
      kind: g.kind,
      listings: g.kind === "republished" ? g.sum : g.listings.size,
      portals: g.kind === "republished" || g.portalMissing ? null : g.portals.size,
      errors: g.errors,
      at: new Date(g.at).toISOString(),
      unread: g.unread,
    }));
}
