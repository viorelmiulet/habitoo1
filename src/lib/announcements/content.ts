/**
 * NL1 — Comunicări SuperAdmin către agenții: reguli și redare, fără acces la rețea sau bază.
 * Același cod produce previzualizarea din editor, emailul trimis și pagina din CRM.
 */
import { PUBLIC_SITE_URL, CRM_URL } from "@/lib/host";

export const ANNOUNCEMENT_CATEGORIES = ["features", "portals", "maintenance", "important"] as const;
export type AnnouncementCategory = (typeof ANNOUNCEMENT_CATEGORIES)[number];
export const ANNOUNCEMENT_CATEGORY_LABELS: Record<AnnouncementCategory, string> = {
  features: "Funcții noi",
  portals: "Portaluri noi",
  maintenance: "Mentenanță",
  important: "Anunț important",
};
/** Noutățile au dezabonare; mentenanța și anunțurile importante sunt mesaje de serviciu. */
export const isNewsCategory = (c: string): boolean => c === "features" || c === "portals";
export const categoryLabel = (c: string): string =>
  ANNOUNCEMENT_CATEGORY_LABELS[c as AnnouncementCategory] ?? "Comunicare";

export const ANNOUNCEMENT_AUDIENCES = ["admins", "all_users"] as const;
export type AnnouncementAudience = (typeof ANNOUNCEMENT_AUDIENCES)[number];
export const ANNOUNCEMENT_AUDIENCE_LABELS: Record<AnnouncementAudience, string> = {
  admins: "Administratorii agențiilor",
  all_users: "Toți utilizatorii activi",
};

export const ANNOUNCEMENT_STATUS_LABELS: Record<string, string> = {
  draft: "Ciornă",
  scheduled: "Programată",
  sending: "În trimitere",
  sent: "Trimisă",
};
export const RECIPIENT_STATUS_LABELS: Record<string, string> = {
  pending: "În așteptare",
  sending: "Se trimite",
  sent: "Trimis",
  failed: "Eșuat",
  skipped: "Sărit",
};

/** Cheia de interogare comună listei și paginii unei comunicări. */
export const ANNOUNCEMENTS_KEY = ["superadmin", "announcements"];

export const ANNOUNCEMENT_SENDER_NAME = "Habitoo";
export const ANNOUNCEMENT_LOGO_URL = `${CRM_URL}/assets/habitoo-email-logo.png`;
/** Aceleași culori ca în emailurile Habitoo existente (`email-templates/layout.tsx`). */
export const ANNOUNCEMENT_PALETTE = { navy: "#16223C", gold: "#C9A227", ink: "#1F2937", muted: "#55575d", line: "#E6E8EC", paper: "#ffffff" };

export const UNSUBSCRIBE_TOKEN_RE = /^[a-f0-9]{64}$/;
export const unsubscribePageUrl = (token: string) => `${PUBLIC_SITE_URL}/dezabonare-noutati/${token}`;
export const unsubscribeOneClickUrl = (token: string) => `${PUBLIC_SITE_URL}/api/public/announcements/unsubscribe?token=${token}`;

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const isHttpUrl = (u: string) => /^https?:\/\/[^\s<>"']+$/i.test(u);
const LINK_RE = /\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g;
const BOLD_RE = /\*\*([^*\n]+)\*\*/g;

function inlineHtmlWith(line: string, color: string): string {
  return esc(line)
    .replace(LINK_RE, (_m, text: string, url: string) => `<a href="${url}" target="_blank" rel="noopener noreferrer" style="color:${color};text-decoration:underline;">${text}</a>`)
    .replace(BOLD_RE, "<strong>$1</strong>");
}
const inlineText = (line: string) => line.replace(LINK_RE, "$1 ($2)").replace(BOLD_RE, "$1");

type Block = { kind: "h2" | "h3" | "p"; lines: string[] } | { kind: "ul" | "ol"; lines: string[] };
/** Editor simplu: `## Titlu`, `### Subtitlu`, `- element`, `1. element`, `**bold**`, `[text](https://…)`. */
function blocks(body: string): Block[] {
  const out: Block[] = [];
  let open: Block | null = null;
  const push = (kind: Block["kind"], line: string, merge: boolean) => {
    if (merge && open && open.kind === kind) open.lines.push(line);
    else { open = { kind, lines: [line] } as Block; out.push(open); }
  };
  for (const raw of body.replace(/\r\n?/g, "\n").split("\n")) {
    const line = raw.trim();
    if (!line) { open = null; continue; }
    const h = /^(#{1,3})\s+(.+)$/.exec(line);
    const ul = /^[-*•]\s+(.+)$/.exec(line);
    const ol = /^\d{1,3}[.)]\s+(.+)$/.exec(line);
    if (h) { push((h[1] ?? "").length === 3 ? "h3" : "h2", h[2] ?? "", false); open = null; }
    else if (ul) push("ul", ul[1] ?? "", true);
    else if (ol) push("ol", ol[1] ?? "", true);
    else push("p", line, true);
  }
  return out;
}

/** Corpul comunicării ca HTML sigur (tot textul e scăpat; doar etichetele de mai sus sunt produse aici). */
export function announcementBodyHtml(body: string, opts: { inheritColors?: boolean } = {}): string {
  // În CRM culorile vin din temă (inclusiv cea întunecată); în email sunt cele Habitoo.
  const p = { navy: opts.inheritColors ? "inherit" : ANNOUNCEMENT_PALETTE.navy };
  const inlineHtml = (l: string) => inlineHtmlWith(l, p.navy);
  return blocks(body).map((b) => {
    if (b.kind === "h2") return `<h2 style="margin:24px 0 10px;font-size:19px;line-height:1.35;color:${p.navy};">${inlineHtml(b.lines[0] ?? "")}</h2>`;
    if (b.kind === "h3") return `<h3 style="margin:20px 0 8px;font-size:16px;line-height:1.4;color:${p.navy};">${inlineHtml(b.lines[0] ?? "")}</h3>`;
    if (b.kind === "ul" || b.kind === "ol") return `<${b.kind} style="margin:0 0 16px;padding-left:22px;list-style:${b.kind === "ul" ? "disc" : "decimal"};font-size:15px;line-height:1.6;">${b.lines.map((l) => `<li style="margin:0 0 6px;">${inlineHtml(l)}</li>`).join("")}</${b.kind}>`;
    return `<p style="margin:0 0 16px;font-size:15px;line-height:1.6;">${b.lines.map(inlineHtml).join("<br>")}</p>`;
  }).join("");
}

export function announcementBodyText(body: string): string {
  return blocks(body).map((b) => {
    if (b.kind === "ul") return b.lines.map((l) => `- ${inlineText(l)}`).join("\n");
    if (b.kind === "ol") return b.lines.map((l, i) => `${i + 1}. ${inlineText(l)}`).join("\n");
    return b.lines.map(inlineText).join("\n");
  }).join("\n\n");
}

export type AnnouncementContent = {
  category: string;
  subject: string;
  body: string;
  buttonLabel?: string | null;
  buttonUrl?: string | null;
};

export function announcementButton(c: AnnouncementContent): { label: string; url: string } | null {
  const label = (c.buttonLabel ?? "").trim();
  const url = (c.buttonUrl ?? "").trim();
  return label && isHttpUrl(url) ? { label, url } : null;
}

/** Erorile care blochează salvarea, testul și trimiterea. */
export function announcementErrors(c: AnnouncementContent): string[] {
  const errors: string[] = [];
  if (!(ANNOUNCEMENT_CATEGORIES as readonly string[]).includes(c.category)) errors.push("Alege categoria.");
  const subject = c.subject.trim();
  if (!subject) errors.push("Subiectul e obligatoriu.");
  else if (subject.length > 200) errors.push("Subiectul are maximum 200 de caractere.");
  if (!c.body.trim()) errors.push("Textul e obligatoriu.");
  else if (c.body.length > 20_000) errors.push("Textul are maximum 20.000 de caractere.");
  const label = (c.buttonLabel ?? "").trim();
  const url = (c.buttonUrl ?? "").trim();
  if (label && !url) errors.push("Butonul are text, dar nu are link.");
  if (url && !label) errors.push("Butonul are link, dar nu are text.");
  if (url && !isHttpUrl(url)) errors.push("Linkul butonului trebuie să înceapă cu http:// sau https://.");
  if (label.length > 60) errors.push("Textul butonului are maximum 60 de caractere.");
  return errors;
}

const SERVICE_FOOTER = "Primești acest mesaj pentru că agenția ta are cont Habitoo. Este un mesaj de serviciu despre funcționarea contului.";
const NEWS_FOOTER = "Primești acest mesaj pentru că agenția ta are cont Habitoo.";

export type RenderedAnnouncement = { subject: string; html: string; text: string; headers: Record<string, string> };

/**
 * Emailul complet. Linkul de dezabonare apare doar la noutăți și doar cu un cod valid;
 * mesajele de serviciu nu îl primesc niciodată.
 */
export function renderAnnouncementEmail(c: AnnouncementContent, opts: { token?: string | null; test?: boolean } = {}): RenderedAnnouncement {
  const p = ANNOUNCEMENT_PALETTE;
  const token = isNewsCategory(c.category) && opts.token && UNSUBSCRIBE_TOKEN_RE.test(opts.token) ? opts.token : null;
  const button = announcementButton(c);
  const subject = `${opts.test ? "[TEST] " : ""}${c.subject.trim()}`;
  const font = "font-family:Helvetica,Arial,sans-serif;";
  const buttonHtml = button
    ? `<table role="presentation" cellpadding="0" cellspacing="0" style="border-collapse:collapse;width:100%;margin-top:12px;"><tbody><tr><td align="center" style="background-color:${p.gold};border-radius:6px;"><a href="${esc(button.url)}" style="display:block;padding:16px 12px;font-size:16px;font-weight:700;line-height:1.5;color:${p.navy};text-decoration:none;">${esc(button.label)} →</a></td></tr></tbody></table>`
    : "";
  const footerHtml = token
    ? `<p style="margin:0 0 12px;">${NEWS_FOOTER} Dacă nu mai vrei noutăți despre funcții și portaluri, <a href="${unsubscribePageUrl(token)}" style="color:${p.muted};text-decoration:underline;">dezabonează-te cu un clic</a>.</p>`
    : `<p style="margin:0 0 12px;">${isNewsCategory(c.category) ? NEWS_FOOTER : SERVICE_FOOTER}</p>`;
  const html = `<!DOCTYPE html><html lang="ro" dir="ltr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(subject)}</title></head>` +
    `<body style="margin:0;background-color:${p.paper};${font}color:${p.ink};line-height:1.6;overflow-wrap:anywhere;word-break:break-word;">` +
    `<table role="presentation" cellpadding="0" cellspacing="0" style="border-collapse:collapse;width:100%;"><tbody><tr><td align="center" style="padding:24px 12px;">` +
    `<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="border-collapse:collapse;width:100%;max-width:600px;table-layout:fixed;"><tbody>` +
    `<tr><td style="background-color:${p.navy};padding:24px 28px;border-bottom:4px solid ${p.gold};"><a href="${CRM_URL}"><img src="${ANNOUNCEMENT_LOGO_URL}" alt="Habitoo CRM" width="168" height="80" style="display:block;border:0;"></a></td></tr>` +
    `<tr><td style="padding:32px 24px 28px;background-color:${p.paper};border:1px solid ${p.line};${font}color:${p.ink};">` +
    `<p style="margin:0 0 8px;color:${p.muted};font-size:12px;">${esc(categoryLabel(c.category).toUpperCase())} · HABITOO CRM</p>` +
    `<h1 style="margin:0 0 24px;font-size:24px;line-height:1.3;color:${p.navy};">${esc(c.subject.trim())}</h1>` +
    announcementBodyHtml(c.body) + buttonHtml +
    `</td></tr>` +
    `<tr><td style="padding:20px 24px;font-size:12px;color:${p.muted};${font}">${footerHtml}<p style="margin:0;">Echipa Habitoo</p></td></tr>` +
    `</tbody></table></td></tr></tbody></table></body></html>`;
  const text = [
    c.subject.trim(),
    announcementBodyText(c.body),
    button ? `${button.label}: ${button.url}` : "",
    token ? `${NEWS_FOOTER} Dezabonare de la noutăți: ${unsubscribePageUrl(token)}` : isNewsCategory(c.category) ? NEWS_FOOTER : SERVICE_FOOTER,
    "Echipa Habitoo",
  ].filter(Boolean).join("\n\n");
  const headers: Record<string, string> = token
    ? { "List-Unsubscribe": `<${unsubscribeOneClickUrl(token)}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" }
    : {};
  return { subject, html, text, headers };
}

/* ---- Programare: ora introdusă este ora României ---- */

function bucharestOffsetMinutes(utcMs: number): number {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Bucharest", hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).formatToParts(new Date(utcMs));
  const n = (t: string) => Number(parts.find((x) => x.type === t)?.value ?? 0);
  return Math.round((Date.UTC(n("year"), n("month") - 1, n("day"), n("hour"), n("minute")) - Math.floor(utcMs / 60000) * 60000) / 60000);
}

/** `2026-12-20T09:30` (ora României) → moment UTC; null la format greșit. */
export function bucharestLocalToIso(local: string): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(local.trim());
  if (!m) return null;
  const wall = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]));
  if (!Number.isFinite(wall)) return null;
  let utc = wall - bucharestOffsetMinutes(wall) * 60000;
  utc = wall - bucharestOffsetMinutes(utc) * 60000;
  return new Date(utc).toISOString();
}

export function isoToBucharestLocal(iso: string | null | undefined): string {
  if (!iso) return "";
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return "";
  return new Date(t + bucharestOffsetMinutes(t) * 60000).toISOString().slice(0, 16);
}

export function formatBucharest(iso: string | null | undefined): string {
  if (!iso) return "—";
  return new Intl.DateTimeFormat("ro-RO", { timeZone: "Europe/Bucharest", dateStyle: "medium", timeStyle: "short" }).format(new Date(iso));
}
