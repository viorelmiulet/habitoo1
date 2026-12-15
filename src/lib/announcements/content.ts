/**
 * NL1 — Comunicări SuperAdmin către agenții: reguli și redare, fără acces la rețea sau bază.
 * Același cod produce previzualizarea din editor, emailul trimis și pagina din CRM.
 */
import { PUBLIC_SITE_URL, CRM_URL } from "@/lib/host";
import {
  ANNOUNCEMENT_IMAGE_MAX_WIDTH, ANNOUNCEMENT_MATERIALS_MAX, announcementMediaMime, announcementMediaUrl, formatBytes,
  isAnnouncementImageMime, isAnnouncementMediaPath, isValidMaterial, materialTypeLabel, parseAnnouncementMaterials, type AnnouncementMaterial,
} from "./media";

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

/** O imagine în text stă singură pe rând: `![text alternativ](calea fișierului încărcat)`. */
const IMAGE_LINE_RE = /^!\[([^\]\n]*)\]\(([^()\s]*)\)$/;
const isImagePath = (path: string) => isAnnouncementMediaPath(path) && isAnnouncementImageMime(announcementMediaMime(path) ?? "");
/** Rândul de inserat în text pentru o imagine încărcată. */
export const announcementImageLine = (alt: string, path: string) => `![${alt.replace(/[\[\]\n]/g, " ").trim()}](${path})`;

type Block = { kind: "h2" | "h3" | "p"; lines: string[] } | { kind: "ul" | "ol"; lines: string[] } | { kind: "img"; lines: string[] };
/** Editor simplu: `## Titlu`, `### Subtitlu`, `- element`, `1. element`, `**bold**`, `[text](https://…)`, imagine. */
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
    const img = IMAGE_LINE_RE.exec(line);
    // Doar imaginile încărcate din editor, cu text alternativ; orice altceva rămâne text simplu.
    if (img && (img[1] ?? "").trim() && isImagePath(img[2] ?? "")) { out.push({ kind: "img", lines: [(img[1] ?? "").trim(), img[2] ?? ""] }); open = null; continue; }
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
const imgHtml = (path: string, alt: string, base: string | undefined, margin: string, width = ANNOUNCEMENT_IMAGE_MAX_WIDTH - 48) =>
  `<img src="${esc(announcementMediaUrl(path, { base }))}" alt="${esc(alt)}" width="${width}" style="display:block;width:100%;max-width:${ANNOUNCEMENT_IMAGE_MAX_WIDTH}px;height:auto;border:0;margin:${margin};">`;

export function announcementBodyHtml(body: string, opts: { inheritColors?: boolean; mediaBase?: string | undefined } = {}): string {
  // În CRM culorile vin din temă (inclusiv cea întunecată); în email sunt cele Habitoo.
  const p = { navy: opts.inheritColors ? "inherit" : ANNOUNCEMENT_PALETTE.navy };
  const inlineHtml = (l: string) => inlineHtmlWith(l, p.navy);
  return blocks(body).map((b) => {
    if (b.kind === "img") return imgHtml(b.lines[1] ?? "", b.lines[0] ?? "", opts.mediaBase, "0 0 16px");
    if (b.kind === "h2") return `<h2 style="margin:24px 0 10px;font-size:19px;line-height:1.35;color:${p.navy};">${inlineHtml(b.lines[0] ?? "")}</h2>`;
    if (b.kind === "h3") return `<h3 style="margin:20px 0 8px;font-size:16px;line-height:1.4;color:${p.navy};">${inlineHtml(b.lines[0] ?? "")}</h3>`;
    if (b.kind === "ul" || b.kind === "ol") return `<${b.kind} style="margin:0 0 16px;padding-left:22px;list-style:${b.kind === "ul" ? "disc" : "decimal"};font-size:15px;line-height:1.6;">${b.lines.map((l) => `<li style="margin:0 0 6px;">${inlineHtml(l)}</li>`).join("")}</${b.kind}>`;
    return `<p style="margin:0 0 16px;font-size:15px;line-height:1.6;">${b.lines.map(inlineHtml).join("<br>")}</p>`;
  }).join("");
}

export function announcementBodyText(body: string): string {
  return blocks(body).map((b) => {
    if (b.kind === "img") return `[Imagine: ${b.lines[0] ?? ""}]`;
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
  coverPath?: string | null;
  coverAlt?: string | null;
  materials?: AnnouncementMaterial[] | null;
};

/** Conținutul unei comunicări, din rândul ei din baza de date. */
export function announcementContentFromRow(r: {
  category: string; subject: string; body: string; button_label: string | null; button_url: string | null;
  cover_path?: string | null; cover_alt?: string | null; materials?: unknown;
}): AnnouncementContent {
  return {
    category: r.category, subject: r.subject, body: r.body, buttonLabel: r.button_label, buttonUrl: r.button_url,
    coverPath: r.cover_path ?? null, coverAlt: r.cover_alt ?? null, materials: parseAnnouncementMaterials(r.materials),
  };
}

export function announcementCover(c: AnnouncementContent): { path: string; alt: string } | null {
  const path = (c.coverPath ?? "").trim(), alt = (c.coverAlt ?? "").trim();
  return alt && isImagePath(path) ? { path, alt } : null;
}
export const announcementMaterials = (c: AnnouncementContent): AnnouncementMaterial[] =>
  (c.materials ?? []).filter(isValidMaterial).slice(0, ANNOUNCEMENT_MATERIALS_MAX);

type MediaOpts = { inheritColors?: boolean; mediaBase?: string | undefined };
/** Coperta, la lățimea întreagă a emailului (maximum 600px). */
export function announcementCoverHtml(c: AnnouncementContent, opts: MediaOpts = {}): string {
  const cover = announcementCover(c);
  return cover ? imgHtml(cover.path, cover.alt, opts.mediaBase, "0", ANNOUNCEMENT_IMAGE_MAX_WIDTH) : "";
}
/** Lista „Materiale”: nume, tip, mărime și buton „Descarcă” (link, niciodată atașament). */
export function announcementMaterialsHtml(c: AnnouncementContent, opts: MediaOpts = {}): string {
  const list = announcementMaterials(c);
  if (!list.length) return "";
  const p = ANNOUNCEMENT_PALETTE;
  const navy = opts.inheritColors ? "inherit" : p.navy;
  const line = opts.inheritColors ? "rgba(128,128,128,.35)" : p.line;
  const muted = opts.inheritColors ? "opacity:.7;" : `color:${p.muted};`;
  const rows = list.map((m) =>
    `<tr><td style="padding:12px 0;border-top:1px solid ${line};font-size:15px;line-height:1.4;"><strong>${esc(m.name)}</strong><br><span style="font-size:13px;${muted}">${materialTypeLabel(m.mime)} · ${formatBytes(m.size)}</span></td>` +
    `<td align="right" style="padding:12px 0 12px 12px;border-top:1px solid ${line};white-space:nowrap;width:1%;"><a href="${esc(announcementMediaUrl(m.path, { base: opts.mediaBase, download: true }))}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:8px 14px;border:1px solid ${opts.inheritColors ? "currentColor" : p.navy};border-radius:6px;font-size:14px;font-weight:700;color:${navy};text-decoration:none;">Descarcă</a></td></tr>`).join("");
  return `<h2 style="margin:24px 0 10px;font-size:19px;line-height:1.35;color:${navy};">Materiale</h2>` +
    `<table role="presentation" cellpadding="0" cellspacing="0" style="border-collapse:collapse;width:100%;margin:0 0 16px;"><tbody>${rows}</tbody></table>`;
}
/** Pagina din CRM: aceeași copertă, același text și aceleași materiale ca în email. */
export function announcementArticleHtml(c: AnnouncementContent, opts: MediaOpts = {}): string {
  const cover = announcementCoverHtml(c, opts);
  return (cover ? `<div style="margin:0 0 20px;">${cover}</div>` : "") + announcementBodyHtml(c.body, opts) + announcementMaterialsHtml(c, opts);
}

export function announcementButton(c: AnnouncementContent): { label: string; url: string } | null {
  const label = (c.buttonLabel ?? "").trim();
  const url = (c.buttonUrl ?? "").trim();
  return label && isHttpUrl(url) ? { label, url } : null;
}

/** Erorile copertei, imaginilor din text și materialelor; blochează și salvarea ciornei. */
export function announcementMediaErrors(c: AnnouncementContent): string[] {
  const errors: string[] = [];
  const coverPath = (c.coverPath ?? "").trim();
  if (coverPath) {
    if (!isImagePath(coverPath)) errors.push("Imaginea de copertă trebuie să fie un fișier JPG sau PNG încărcat din editor.");
    else if (!(c.coverAlt ?? "").trim()) errors.push("Imaginea de copertă are nevoie de text alternativ.");
    else if ((c.coverAlt ?? "").trim().length > 200) errors.push("Textul alternativ al copertei are maximum 200 de caractere.");
  }
  const images = c.body.replace(/\r\n?/g, "\n").split("\n").map((l) => IMAGE_LINE_RE.exec(l.trim())).filter((m) => m !== null);
  if (images.some((m) => !isImagePath(m[2] ?? ""))) errors.push("Imaginile din text se adaugă doar cu butonul „Imagine”.");
  else if (images.some((m) => !(m[1] ?? "").trim())) errors.push("Fiecare imagine din text are nevoie de text alternativ.");
  const materials = c.materials ?? [];
  if (materials.length > ANNOUNCEMENT_MATERIALS_MAX) errors.push(`Poți adăuga cel mult ${ANNOUNCEMENT_MATERIALS_MAX} materiale de descărcat.`);
  for (const m of materials) {
    if (isValidMaterial(m)) continue;
    errors.push(`Materialul „${m.name || "fără nume"}” nu e valid: acceptăm PDF, JPG, PNG, PPTX și DOCX, de cel mult 15 MB.`);
  }
  return errors;
}

/** Căile fișierelor folosite de comunicare: copertă, imagini din text și materiale. */
export function announcementMediaPaths(c: AnnouncementContent): string[] {
  const inText = c.body.replace(/\r\n?/g, "\n").split("\n").map((l) => IMAGE_LINE_RE.exec(l.trim())?.[2] ?? "");
  return [...new Set([(c.coverPath ?? "").trim(), ...inText, ...(c.materials ?? []).map((m) => m.path)].filter(isAnnouncementMediaPath))];
}

/** Erorile care blochează testul și trimiterea. */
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
  errors.push(...announcementMediaErrors(c));
  return errors;
}

const SERVICE_FOOTER = "Primești acest mesaj pentru că agenția ta are cont Habitoo. Este un mesaj de serviciu despre funcționarea contului.";
const NEWS_FOOTER = "Primești acest mesaj pentru că agenția ta are cont Habitoo.";

export type RenderedAnnouncement = { subject: string; html: string; text: string; headers: Record<string, string> };

/**
 * Emailul complet. Linkul de dezabonare apare doar la noutăți și doar cu un cod valid;
 * mesajele de serviciu nu îl primesc niciodată.
 */
export function renderAnnouncementEmail(c: AnnouncementContent, opts: { token?: string | null; test?: boolean; mediaBase?: string | undefined } = {}): RenderedAnnouncement {
  const p = ANNOUNCEMENT_PALETTE;
  const token = isNewsCategory(c.category) && opts.token && UNSUBSCRIBE_TOKEN_RE.test(opts.token) ? opts.token : null;
  const button = announcementButton(c);
  const media = { mediaBase: opts.mediaBase };
  const coverHtml = announcementCoverHtml(c, media);
  const materials = announcementMaterials(c);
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
    (coverHtml ? `<tr><td style="padding:0;background-color:${p.paper};">${coverHtml}</td></tr>` : "") +
    `<tr><td style="padding:32px 24px 28px;background-color:${p.paper};border:1px solid ${p.line};${font}color:${p.ink};">` +
    `<p style="margin:0 0 8px;color:${p.muted};font-size:12px;">${esc(categoryLabel(c.category).toUpperCase())} · HABITOO CRM</p>` +
    `<h1 style="margin:0 0 24px;font-size:24px;line-height:1.3;color:${p.navy};">${esc(c.subject.trim())}</h1>` +
    announcementBodyHtml(c.body, media) + announcementMaterialsHtml(c, media) + buttonHtml +
    `</td></tr>` +
    `<tr><td style="padding:20px 24px;font-size:12px;color:${p.muted};${font}">${footerHtml}<p style="margin:0;">Echipa Habitoo</p></td></tr>` +
    `</tbody></table></td></tr></tbody></table></body></html>`;
  const text = [
    c.subject.trim(),
    announcementBodyText(c.body),
    materials.length ? `Materiale:\n${materials.map((m) => `- ${m.name} (${materialTypeLabel(m.mime)}, ${formatBytes(m.size)}): ${announcementMediaUrl(m.path, { ...(opts.mediaBase ? { base: opts.mediaBase } : {}), download: true })}`).join("\n")}` : "",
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
