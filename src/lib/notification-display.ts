/**
 * NT1 — cum se arată o notificare: titlu scurt, detaliu și ton. Modul pur, fără importuri: îl folosesc clopoțelul,
 * pagina „Notificări” și răspunsul trimis aplicației de telefon. Lucrează doar la afișare, pe textul deja salvat,
 * deci acoperă și notificările vechi și pe cele scrise de funcții din baza de date. Un titlu care nu are forma
 * așteptată rămâne întreg, iar textul de dedesubt rămâne detaliul; nimic nu se pierde.
 */
export const NOTIFICATION_TONES = ["success", "error", "info", "neutral"] as const;
export type NotificationTone = (typeof NOTIFICATION_TONES)[number];

/** Tonul în cuvinte, pentru cititoarele de ecran: tonul nu se transmite numai prin culoare. */
export const NOTIFICATION_TONE_LABEL: Record<NotificationTone, string> = { success: "Reușită", error: "Eroare", info: "Informare", neutral: "" };

export interface NotificationDisplay {
  title: string;
  detail: string | null;
  tone: NotificationTone;
}

type Shown = { title: string; detail: string | null };

const text = (value: string | null | undefined) => (typeof value === "string" ? value.trim() : "");
/** Părțile detaliului, în ordine, despărțite vizibil; cele goale lipsesc. */
const joined = (...parts: (string | null | undefined)[]) => parts.map(text).filter(Boolean).join(" — ") || null;
const unquoted = (name: string) => (/^„[\s\S]*”$/.test(name) ? name.slice(1, -1).trim() : name);
const words = (value: string) => value.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
/** Textul de dedesubt care doar repetă titlul nou (toate cuvintele lui se regăsesc acolo) nu se mai arată a doua oară. */
function repeats(body: string, title: string): boolean {
  const said = title.toLowerCase();
  const all = words(body);
  return all.length > 0 && all.every((word) => said.includes(word));
}
const rest = (body: string, title: string) => (body && !repeats(body, title) ? body : null);

function published(title: string, body: string): Shown | null {
  const m = /^Anunțul „([\s\S]+)” este publicat pe ([^„”\n]+?)\.?$/.exec(title);
  if (!m) return null;
  return { title: `Publicat pe ${m[2]!.trim()}`, detail: joined(m[1], body) };
}

const FAILURE_MARK = ": eroare la ";
function failure(title: string, body: string): Shown | null {
  const at = title.indexOf(FAILURE_MARK);
  if (at <= 0) return null;
  const portal = title.slice(0, at).trim();
  const about = title.slice(at + FAILURE_MARK.length).trim();
  if (!portal || portal.length > 60 || portal.includes("\n") || !about) return null;
  const cut = /\s–(?:\s|$)/.exec(about);
  const reference = cut ? about.slice(0, cut.index) : about;
  const name = cut ? about.slice(cut.index + cut[0].length) : "";
  // Motivul începe de obicei cu numele portalului, deja spus în titlu.
  const prefix = `${portal}:`;
  const reason = body.toLowerCase().startsWith(prefix.toLowerCase()) ? body.slice(prefix.length).trim() : body;
  return { title: `Eroare la ${portal}`, detail: joined([reference, name].map(text).filter(Boolean).join(" · "), reason) };
}

function match(title: string, body: string): Shown | null {
  // Numele proprietății poate conține „pentru”: clientul este ce urmează după ultimul.
  const m = /^Potrivire (\d{1,3})%: ([\s\S]+) pentru ([\s\S]+)$/.exec(title);
  if (!m || !m[3]!.trim()) return null;
  return { title: `Potrivire ${m[1]}% pentru ${m[3]!.trim()}`, detail: joined(m[2], body) };
}

function expiry(title: string, body: string): Shown | null {
  const one = /^Anunțul ([\s\S]+) a expirat pe ([^„”\n]+?) și a fost debifat\.?$/.exec(title);
  if (one) {
    const short = `Expirat pe ${one[2]!.trim()}`;
    return { title: short, detail: joined(unquoted(one[1]!.trim()), "a fost debifat", rest(body, short)) };
  }
  const many = /^(Un anunț a|\d+(?: de)? anunțuri au) expirat pe ([^„”\n]+?) și (a fost debifat|au fost debifate)\.?$/.exec(title);
  if (many) {
    const single = many[1] === "Un anunț a";
    const short = single ? `Un anunț expirat pe ${many[2]!.trim()}` : `${many[1]!.replace(/ au$/, "")} expirate pe ${many[2]!.trim()}`;
    return { title: short, detail: joined(single ? "A fost debifat" : "Au fost debifate", rest(body, short)) };
  }
  const units = /^(O unitate|\d+(?: de)? unități) din ansamblul ([\s\S]*?) (?:a|au) expirat pe ([^„”\n]+?) și (a fost debifată|au fost debifate)\.?$/.exec(title);
  if (units) {
    const short = `${units[1]} ${units[1] === "O unitate" ? "expirată" : "expirate"} pe ${units[3]!.trim()}`;
    return { title: short, detail: joined(units[2]!.trim() ? `Ansamblul ${units[2]!.trim()}` : null, units[4], rest(body, short)) };
  }
  return null;
}

function expiredListing(title: string, body: string): Shown | null {
  const m = /^Anunțul „([\s\S]+)” a expirat pe ([^„”\n]+?)( și a fost republicat automat)?\.?$/.exec(title);
  if (!m) return null;
  const short = `Expirat pe ${m[2]!.trim()}${m[3] ? ", republicat automat" : ""}`;
  return { title: short, detail: joined(m[1], rest(body, short)) };
}

const RULES: Record<string, (title: string, body: string) => Shown | null> = {
  portal_published: published,
  portal_failure: failure,
  active_match: match,
  portal_info: expiry,
  portal: expiredListing,
};

const SUCCESS = new Set(["portal_published", "portal_publish_done", "portal_schedule_executed", "portal_activation_auto", "portal_activation_approved", "account", "contract", "collaboration_import", "impersonation_response"]);
const ERROR = new Set(["portal_failure", "portal_publish_error", "portal_schedule_failed", "portal_relay_error", "portal_activation_rejected"]);
const INFO = new Set([
  "portal_info", "portal", "portal_unmatched", "portal_activation_request", "active_match", "match", "lead", "activity", "followup", "calendar", "goal",
  "collaboration_proposal", "collaboration_status", "collaboration_message", "announcement", "development_clone", "immoflux_import", "imoradar_backfill_done",
  "support_ticket", "subscription", "subscription_request", "owner_report", "warning", "system", "impersonation_request", "impersonation_revoked",
]);
/** Tipuri care anunță fie o reușită, fie un eșec: titlul lor spune care. */
const BY_TITLE = new Set(["property_export", "meta_post", "subscription_resolved"]);
const FAILED = /a eșuat|nu a reușit|respins/i;

function toneOf(type: string, title: string): NotificationTone {
  if (type === "portal_republish_done") {
    // „Republicare terminată: 729 reușite, 1 erori”: eroare doar când nu a reușit nimic.
    const done = /(\d+) reușite, (\d+) erori/.exec(title);
    if (!done) return "info";
    if (Number(done[2]) === 0) return "success";
    return Number(done[1]) === 0 ? "error" : "info";
  }
  if (ERROR.has(type)) return "error";
  if (SUCCESS.has(type)) return "success";
  if (BY_TITLE.has(type)) return FAILED.test(title) ? "error" : "success";
  if (INFO.has(type)) return "info";
  return "neutral";
}

export function notificationDisplay(notification: { type?: string | null | undefined; title?: string | null | undefined; body?: string | null | undefined }): NotificationDisplay {
  const type = text(notification.type);
  const title = text(notification.title);
  const body = text(notification.body);
  const shown = RULES[type]?.(title, body) ?? { title, detail: body || null };
  return { ...shown, tone: toneOf(type, title) };
}
