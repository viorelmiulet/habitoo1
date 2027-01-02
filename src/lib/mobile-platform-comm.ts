// SA3 — uneltele de comunicare ale administratorului de platformă în aplicația de telefon, partea pură: ce arată
// fiecare ecran și cu ce cuvinte. Textele sunt cele ale paginilor SuperAdmin de pe site („Email”, „Campanii email”,
// „Newsletter”, „Noutăți”, „Blog”). Fără importuri de server.
//
// E-mail primit: conținutul ajunge la telefon numai ca text (`mailHtmlToText`): fără scripturi, fără cod HTML și fără
// imagini de la distanță. Trimitere: întrebarea poartă numărul de destinatari citit de server, iar rândul îl duce
// înapoi în `target`, ca serverul să refuze când numărul s-a schimbat între timp.
import type { z } from "zod/v4";

import {
  ANNOUNCEMENT_AUDIENCE_LABELS, ANNOUNCEMENT_AUDIENCES, ANNOUNCEMENT_CATEGORIES, ANNOUNCEMENT_CATEGORY_LABELS, ANNOUNCEMENT_STATUS_LABELS, RECIPIENT_STATUS_LABELS,
  announcementErrors, categoryLabel, formatBucharest, isNewsCategory, type AnnouncementAudience, type AnnouncementCategory,
} from "@/lib/announcements/content";
import { DELIVERED_NOTE, holdNeedsAction, holdNotice, isSendHold, newsletterState } from "@/lib/announcements/gmail-send";
import { NO_DATA, RESULT_FILTERS, RESULT_FILTER_LABELS, agenciesCount, agencyResultState, deliveredOf, matchesResultFilter, orDash, type AgencyResult, type ResultFilter } from "@/lib/announcements/results";
import { SECTION_ICON_LABELS, SECTION_ICONS, SECTION_LIMITS, SECTION_TYPE_LABELS, isSectionIcon, type AnnouncementSection, type SectionRow } from "@/lib/announcements/sections";
import {
  NEWSLETTER_TEMPLATES, agenciesPhrase, canAddSection, canMoveSection, draftContent, isLegacyDraft, placeholderErrors, placeholderSections, recipientsPhrase, sectionSummary,
  type NewsletterDraft,
} from "@/lib/announcements/templates";
import type { COMM_TOOLS, CommToolAct, CommToolView } from "@/lib/api-schemas/mobile-platform-comm";
import type { BlogPost } from "@/lib/blog";
import { NEWS_BODY_MAX, NEWS_TEXT, NEWS_TITLE_MAX } from "@/lib/habitoo-news";
import type { MailAttachment, MailMailbox, MailMessage, MailThread, MailThreadListItem } from "@/lib/mail-center.server";
import { outreachStatusLabels, outreachStatuses, type OutreachCampaign, type OutreachDetail, type OutreachList, type OutreachPreviewRecipient, type OutreachProgress, type OutreachRecipient } from "@/lib/outreach";
import { OUTREACH_SENDER_ADDRESS, outreachMergeFields, renderCampaign } from "@/lib/outreach-message";
import { estimateDays } from "@/lib/outreach-send";

export type CommTool = (typeof COMM_TOOLS)[number];
export type ToolView = z.infer<typeof CommToolView>;
export type ToolAct = z.infer<typeof CommToolAct>;
type Section = ToolView["sections"][number];
type Item = Section["items"][number];
type Row = ToolView["rows"][number];
type Form = NonNullable<ToolView["form"]>;
type Field = Form["sections"][number]["fields"][number];
type Ask = NonNullable<Item["ask"]>;
type Ref = NonNullable<Item["open"]>;
type Filter = ToolView["filters"][number];

export const COMM_CONFIRM_FIRST = "Confirmă întâi acțiunea.";
export const COMM_GONE = "Pagina cerută nu există.";
export const NOTHING = "—";
export const COMM_PAGE = 30;

/* ------------------------------ Piese ------------------------------ */

const DAY_TIME = new Intl.DateTimeFormat("ro-RO", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Bucharest" });
const DAY = new Intl.DateTimeFormat("ro-RO", { dateStyle: "medium", timeZone: "Europe/Bucharest" });
export function when(value: string | null | undefined, day = false): string | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : (day ? DAY : DAY_TIME).format(date);
}
const item = (kind: string, id: string, label: string, over: Partial<Item> = {}): Item => ({ kind, id, label, detail: null, value: null, on: false, danger: false, mono: false, ask: null, refusal: null, target: null, open: null, form: null, ...over });
const line = (label: string, value: string | number | null | undefined): Item => item("line", `line:${label}`, label, { value: value !== null && value !== undefined && String(value).trim() ? String(value) : NOTHING });
const text = (id: string, words: string, danger = false): Item => item("text", id, words, { danger });
/** Conținutul însuși (textul unui mesaj, al unei secțiuni), arătat întreg. */
const body = (id: string, words: string): Item => item("body", id, words);
const action = (id: string, label: string, over: Partial<Item> = {}): Item => item("action", id, label, over);
const ask = (question: string, warning: string | null, confirm: string, busy: string): Ask => ({ question, warning, confirm, busy, typed: null });
const ref = (tool: CommTool, id: string | null = null): Ref => ({ tool, id, agencyId: null });
const open = (id: string, label: string, to: Ref, detail: string | null = null): Item => item("open", id, label, { open: to, detail });
const openForm = (form: string, label: string, detail: string | null = null): Item => item("open", `form:${form}`, label, { form, detail });
const field = (key: string, label: string, value: string, kind: string, max: number, over: Partial<Field> = {}): Field => ({ key, label, value, hint: null, kind, max, choices: [], set: null, when: null, ...over });
const toggle = (key: string, label: string, on: boolean, over: Partial<Field> = {}): Field => field(key, label, on ? "true" : "false", "switch", 5, over);
const form = (id: string, title: string, fields: Field[] | { title: string; fields: Field[] }[], over: Partial<Form> = {}): Form => ({
  id, title, note: null, sections: fields.length > 0 && "fields" in (fields[0] as object) ? (fields as { title: string; fields: Field[] }[]) : [{ title: "", fields: fields as Field[] }], image: null, save: "Salvează", busy: "Se salvează…", ask: null, ready: false, ...over,
});
const view = (tool: CommTool, title: string, over: Partial<ToolView> = {}): ToolView => ({
  tool, id: null, agencyId: null, title, subtitle: null, logo: null, badge: null, note: null, search: null, filters: [], add: null, sections: [], rows: [], next: null, empty: null, site: [], form: null, html: null, ...over,
});
const choice = (key: string, label: string, value: string, choices: { value: string; label: string }[]): Filter => ({ key, label, kind: "choice", value, choices });
const site = (base: string, path: string, label: string, note: string) => ({ label, note, url: `${base.replace(/\/+$/, "")}${path}` });
const fold = (value: string) => value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLocaleLowerCase("ro").trim();
export const matches = (name: string, search: string | undefined) => !search?.trim() || fold(name).includes(fold(search));
export const bool = (value: string | undefined) => value === "true";
const cut = (value: string, max: number) => (value.length > max ? `${value.slice(0, max - 1)}…` : value);
/** Numărul confirmat de administrator, dus înapoi de rând. */
export const countTarget = (n: number) => `n:${n}`;
export const targetCount = (target: string | undefined): number | null => {
  const m = /^n:(\d{1,7})$/.exec(target ?? "");
  return m ? Number(m[1]) : null;
};
/** Refuzul dat când numărul confirmat nu mai este cel de acum. */
export const countChanged = (now: number) => `Numărul de destinatari s-a schimbat: acum ${now === 1 ? "este 1 destinatar" : `sunt ${recipientsPhrase(now)}`}. Verifică și confirmă din nou.`;

/* ------------------------------ Email: conținut sigur ------------------------------ */

const ENTITIES: Record<string, string> = { nbsp: " ", amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", laquo: "«", raquo: "»", ndash: "–", mdash: "—", hellip: "…", copy: "©", reg: "®", euro: "€", bdquo: "„", rdquo: "”", ldquo: "“" };
const decode = (value: string) =>
  value.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z]{2,8});/gi, (all, code: string) => {
    if (code.startsWith("#")) {
      const n = code[1]?.toLowerCase() === "x" ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isFinite(n) && n > 31 && n < 0x110000 ? String.fromCodePoint(n) : "";
    }
    return ENTITIES[code.toLowerCase()] ?? all;
  });
/**
 * Textul unui e-mail HTML: fără scripturi, stiluri, cadre, formulare sau atribute, fără nicio imagine. Linkurile
 * rămân ca text, cu adresa lor numai când este http(s). Nimic din rezultat nu se interpretează ca HTML pe telefon.
 */
export function mailHtmlToText(html: string): { text: string; images: number } {
  let s = html.replace(/<!--[\s\S]*?-->/g, "");
  s = s.replace(/<(script|style|head|title|noscript|iframe|object|embed|svg|template|form)\b[\s\S]*?<\/\1\s*>/gi, " ");
  // O etichetă periculoasă rămasă deschisă ia cu ea tot ce urmează.
  s = s.replace(/<(script|style|iframe|object|embed)\b[\s\S]*$/i, " ");
  const images = (s.match(/<img\b/gi) ?? []).length;
  s = s.replace(/<a\b[^>]*?href\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))[^>]*>([\s\S]*?)<\/a\s*>/gi, (_all, a?: string, b?: string, c?: string, inner?: string) => {
    const href = decode((a ?? b ?? c ?? "").trim());
    const label = (inner ?? "").replace(/<[^>]*>/g, "").trim();
    return /^https?:\/\/[^\s]+$/i.test(href) && href !== decode(label) ? `${label} (${href})` : label;
  });
  s = s.replace(/<br\s*\/?>/gi, "\n").replace(/<li\b[^>]*>/gi, "\n• ").replace(/<\/(p|div|tr|li|h[1-6]|blockquote|table|section|article|ul|ol)\s*>/gi, "\n");
  s = decode(s.replace(/<[^>]*>/g, "").replace(/<[^>]*$/, ""));
  const lines = s.replace(/\r/g, "").split("\n").map((row) => row.replace(/[ \t\u00a0]+/g, " ").trim());
  return { text: lines.join("\n").replace(/\n{3,}/g, "\n\n").trim(), images };
}
export const MAIL_BODY_MAX = 20_000;
export const MAIL_TEXT = {
  title: "Email",
  archive: "Această căsuță este o arhivă, doar pentru citire: de aici nu se mai trimit și nu se mai primesc e-mailuri. Mesajele și atașamentele păstrate rămân aici.",
  asText: "Mesajele se arată ca text: fără imagini, fără formatare și fără cod.",
  noBody: "(mesaj fără text)",
  cutNote: "Mesajul este lung și a fost scurtat aici; întregul mesaj este pe site.",
  noSubject: "(fără subiect)",
  unread: "Marcată ca necitită.",
  reopened: "Conversația a fost redeschisă.",
  archived: "Conversația a fost arhivată.",
  spam: "Conversația a fost mutată în spam.",
  trashed: "Conversația a fost mutată în Coș.",
  restored: "Conversația a fost restaurată.",
  gone: "Conversația nu a fost găsită.",
  noMailbox: { title: "Nicio căsuță configurată", description: "Arhiva nu are nicio căsuță de e-mail." },
} as const;
export const MAIL_FOLDERS = [
  { value: "open", label: "Primite" }, { value: "sent", label: "Trimise" }, { value: "archived", label: "Arhivate" }, { value: "spam", label: "Spam" }, { value: "trash", label: "Coș" },
] as const;
export type MailFolder = (typeof MAIL_FOLDERS)[number]["value"];
export const mailFolder = (value: string | undefined): MailFolder => MAIL_FOLDERS.find((f) => f.value === value)?.value ?? "open";
export const MAIL_PAGE = 50;

/** Ce se arată dintr-un mesaj: textul lui; dacă are numai HTML, textul scos din el. */
export function mailBody(message: Pick<MailMessage, "text_body" | "html_body" | "stripped_text">): { text: string; images: number; cut: boolean } {
  const plain = (message.text_body ?? "").trim();
  const fromHtml = message.html_body ? mailHtmlToText(message.html_body) : { text: "", images: 0 };
  const full = plain || fromHtml.text || (message.stripped_text ?? "").trim() || MAIL_TEXT.noBody;
  return { text: full.length > MAIL_BODY_MAX ? `${full.slice(0, MAIL_BODY_MAX)}…` : full, images: fromHtml.images, cut: full.length > MAIL_BODY_MAX };
}
const bytes = (size: number) => (size >= 1024 * 1024 ? `${(size / 1024 / 1024).toFixed(1).replace(".", ",")} MB` : `${Math.max(1, Math.round(size / 1024))} KB`);
const people = (list: readonly string[], max = 3) => (list.length > max ? `${list.slice(0, max).join(", ")} și încă ${list.length - max}` : list.join(", "));

export type MailPurge = { ok: boolean; threads: number; messages: number; error: string | null };
const purgeAsk = (p: MailPurge, subject?: string | null): Ask =>
  ask("Ștergere definitivă", `${subject ? `„${cut(subject, 80)}”. ` : ""}Vor fi șterse definitiv ${p.threads} conversații și ${p.messages} mesaje, împreună cu atașamentele lor. Acțiunea nu poate fi anulată.`, "Șterge definitiv", "Se șterge…");
export const mailPurged = (threads: number, messages: number) => `Șterse definitiv: ${threads} conversații, ${messages} mesaje.`;

export function mailView(
  data: { mailboxes: readonly MailMailbox[]; mailboxId: string | null; folder: MailFolder; unread: boolean; threads: readonly MailThreadListItem[]; sent: readonly MailMessage[]; total: number; purge: MailPurge | null },
  input: { search?: string | undefined; offset?: number | undefined },
  base: string,
): ToolView {
  const offset = input.offset ?? 0;
  const links = [site(base, "/superadmin/mail", "Email pe site", "Contul Gmail Habitoo, căutarea după dată și lucrul cu mai multe conversații odată rămân pe site.")];
  if (data.mailboxes.length === 0) return view("mail", MAIL_TEXT.title, { note: MAIL_TEXT.archive, empty: MAIL_TEXT.noMailbox, site: links });
  const filters = [
    choice("mailbox", "Căsuță", data.mailboxId ?? "", data.mailboxes.map((m) => ({ value: m.id, label: `${m.address}${m.is_active ? "" : " (inactivă)"}` }))),
    choice("folder", "Dosar", data.folder, MAIL_FOLDERS.map((f) => ({ ...f }))),
    ...(data.folder === "sent" ? [] : [choice("unread", "Citire", data.unread ? "1" : "", [{ value: "", label: "Toate" }, { value: "1", label: "Necitite" }])]),
  ];
  const rows: Row[] =
    data.folder === "sent"
      ? data.sent.map((m) => ({
          id: m.id, title: m.subject?.trim() || MAIL_TEXT.noSubject, logo: null, badge: m.status === "failed" ? { label: "Eșuat", tone: "danger" } : null,
          lines: [`Către: ${people(m.to_emails)}`, when(m.sent_at ?? m.created_at) ?? ""].filter(Boolean), more: [], open: m.thread_id ? ref("mail-thread", m.thread_id) : null,
        }))
      : data.threads.map((t) => ({
          id: t.id, title: t.subject?.trim() || MAIL_TEXT.noSubject, logo: null,
          badge: t.unread_count > 0 ? { label: t.unread_count === 1 ? "1 necitit" : `${t.unread_count} necitite`, tone: "warning" } : null,
          lines: [people(t.participants), cut(t.preview, 160), [when(t.last_message_at), t.message_count === 1 ? "1 mesaj" : `${t.message_count} mesaje`, t.has_attachments ? "cu atașamente" : null].filter(Boolean).join(" · ")].filter(Boolean),
          more: [], open: ref("mail-thread", t.id),
        }));
  const shown = data.folder === "sent" ? data.sent.length : data.threads.length;
  const sections: Section[] =
    data.folder === "trash" && data.purge?.ok && data.purge.threads > 0
      ? [{ title: "Coș", note: null, items: [action("purge-all", "Golește coșul", { danger: true, ask: purgeAsk(data.purge), target: countTarget(data.purge.threads) })] }]
      : [];
  return view("mail", MAIL_TEXT.title, {
    note: MAIL_TEXT.archive,
    search: data.folder === "sent" ? null : { label: "Caută în e-mailuri", placeholder: "Expeditor, destinatar, subiect sau conținut" },
    filters, sections, rows,
    next: data.folder === "sent" ? (shown === MAIL_PAGE ? offset + MAIL_PAGE : null) : offset + shown < data.total && shown > 0 ? offset + MAIL_PAGE : null,
    empty: data.folder === "sent" ? { title: "Niciun email trimis", description: "Arhiva nu are mesaje trimise în această căsuță." } : input.search?.trim() || data.unread ? { title: "Nicio conversație găsită", description: "Schimbă căutarea sau filtrele." } : { title: "Nicio conversație", description: "Dosarul este gol." },
    site: links,
  });
}

const FOLDER_LABEL: Record<string, string> = { open: "Primite", archived: "Arhivate", spam: "Spam", trash: "Coș" };
export function mailThreadView(data: { thread: MailThread; messages: readonly MailMessage[]; attachments: readonly MailAttachment[]; purge: MailPurge | null }): ToolView {
  const { thread } = data;
  const subject = thread.subject?.trim() || MAIL_TEXT.noSubject;
  const total = data.messages.length;
  const sections: Section[] = data.messages.map((m, index) => {
    const shown = mailBody(m);
    const files = data.attachments.filter((a) => a.message_id === m.id);
    const inbound = m.direction === "inbound";
    return {
      title: `Mesajul ${index + 1} din ${total} · ${inbound ? "primit" : "trimis"}`,
      note: when(inbound ? (m.received_at ?? m.created_at) : (m.sent_at ?? m.created_at)),
      items: [
        line("De la", m.from_name ? `${m.from_name} <${m.from_email}>` : m.from_email),
        line("Către", people(m.to_emails, 6)),
        ...(m.cc_emails.length > 0 ? [line("Cc", people(m.cc_emails, 6))] : []),
        ...(!inbound && m.last_error ? [text(`error:${m.id}`, `Trimiterea a eșuat: ${cut(m.last_error, 200)}`, true)] : []),
        body(`body:${m.id}`, shown.text),
        ...(shown.cut ? [text(`cut:${m.id}`, MAIL_TEXT.cutNote)] : []),
        ...(shown.images > 0 ? [text(`images:${m.id}`, shown.images === 1 ? "O imagine din mesaj nu este arătată." : `${shown.images} imagini din mesaj nu sunt arătate.`)] : []),
        ...files.map((a) =>
          action("attachment", a.filename, {
            detail: `Atașament · ${a.content_type} · ${bytes(a.size_bytes)}`, target: a.id,
            refusal: a.status !== "stored" ? (a.rejected_reason ?? "Indisponibil") : null,
          }),
        ),
      ],
    };
  });
  const inTrash = thread.status === "trash";
  const actions: Item[] = inTrash
    ? [
        action("restore", "Restaurează"),
        ...(data.purge?.ok ? [action("purge", "Șterge definitiv", { danger: true, ask: purgeAsk(data.purge, subject) })] : data.purge?.error ? [text("purge-error", data.purge.error, true)] : []),
      ]
    : [
        action("unread", "Marchează ca necitită"),
        ...(thread.status === "open" ? [action("status", "Arhivează", { target: "archived" }), action("status", "Mută în spam", { target: "spam" })] : [action("status", "Redeschide", { target: "open" })]),
        action("trash", "Mută în Coș", { danger: true }),
      ];
  return view("mail-thread", subject, {
    id: thread.id,
    subtitle: MAIL_TEXT.title,
    badge: { label: FOLDER_LABEL[thread.status] ?? thread.status, tone: inTrash || thread.status === "spam" ? "warning" : "muted" },
    note: MAIL_TEXT.asText,
    sections: [
      { title: "Conversație", note: null, items: [line("Participanți", people(thread.participants, 8)), line("Mesaje", total)] },
      ...sections,
      { title: "Acțiuni", note: null, items: actions },
    ],
  });
}

/* ------------------------------ Campanii email ------------------------------ */

export const OUTREACH_TEXT = {
  title: "Campanii email",
  empty: { title: "Nicio listă de destinatari.", description: "Listele se aduc din fișiere CSV, pe site." },
  noCampaign: "Salvează mai întâi mesajul campaniei.",
  draftHint: "Marchează mesajul „Gata” pentru a putea porni trimiterea.",
  locked: "Trimiterea a pornit; mesajul nu se mai poate modifica.",
  saved: "Mesajul a fost salvat.",
  testSent: "Mesajul de test a fost trimis.",
  testNote: "Mesajul salvat se trimite doar la adresa de mai jos, cu datele primului destinatar. Stările destinatarilor nu se schimbă.",
  noRecipient: "Lista nu are încă destinatari.",
  settingsSaved: "Setările au fost salvate.",
  started: "Trimiterea a pornit.",
  already: "Trimiterea a pornit deja.",
  paused: "Trimiterea este în pauză.",
  resumed: "Trimiterea a fost reluată.",
  excluded: "Destinatarul a fost exclus.",
  retried: "Destinatarul va fi reluat.",
  bounced: "Destinatarul a fost marcat ca respins.",
  recipientGone: "Destinatarul nu a fost găsit.",
  listGone: "Lista nu a fost găsită.",
} as const;
export const CAMPAIGN_STATUS_LABELS: Record<string, string> = { draft: "Ciornă", ready: "Gata", sending: "În trimitere", paused: "În pauză", completed: "Finalizată" };
export const OUTREACH_PAGE = 24;
const statusCounts = (counts: Partial<Record<string, number>>) => outreachStatuses.filter((s) => (counts[s] ?? 0) > 0).map((s) => `${outreachStatusLabels[s]} ${counts[s]}`).join(" · ");

export function outreachView(lists: readonly OutreachList[], input: { search?: string | undefined }, base: string): ToolView {
  const shown = lists.filter((l) => matches(l.name, input.search));
  return view("outreach", OUTREACH_TEXT.title, {
    search: lists.length > 5 ? { label: "Caută o listă", placeholder: "Caută o listă" } : null,
    rows: shown.map((l) => ({ id: l.id, title: l.name, logo: null, badge: null, lines: [l.total === 1 ? "1 destinatar" : `${recipientsPhrase(l.total)}`, statusCounts(l.counts)].filter(Boolean), more: [], open: ref("outreach-list", l.id) })),
    empty: lists.length === 0 ? OUTREACH_TEXT.empty : { title: "Nicio listă găsită", description: "Schimbă căutarea." },
    site: [site(base, "/superadmin/campanii-email", "Campanii email pe site", "Importul listelor din fișiere CSV se face pe site.")],
  });
}

export type OutreachScreen = { listId: string; detail: OutreachDetail; campaign: OutreachCampaign | null; recipient: OutreachPreviewRecipient | null; progress: OutreachProgress | null };
export const outreachLocked = (campaign: Pick<OutreachCampaign, "status"> | null) => Boolean(campaign && campaign.status !== "draft" && campaign.status !== "ready");
/** Întrebarea de la pornire, cu numărul de destinatari care așteaptă acum. */
export function outreachStartAsk(p: OutreachProgress): Ask {
  const pending = p.counts["pending"] ?? 0;
  const days = estimateDays(pending, p.daily_limit, p.window_start, p.window_end, p.delay_seconds);
  return ask(
    `Pornești trimiterea către ${recipientsPhrase(pending)}?`,
    `Mesajele pleacă de pe ${OUTREACH_SENDER_ADDRESS}, în intervalul ${p.window_start}–${p.window_end}${p.weekdays_only ? ", doar în zilele lucrătoare" : ""}. Limită zilnică: ${p.daily_limit}. Durată estimată: ${days} zile de trimitere.`,
    "Pornește", "Se pornește…",
  );
}
export function outreachListView(data: OutreachScreen, input: { search?: string | undefined; offset?: number | undefined; filters?: Record<string, string> | undefined }, base: string): ToolView {
  const { campaign, progress: p, detail } = data;
  const locked = outreachLocked(campaign);
  const message: Item[] = campaign
    ? [
        line("Nume", campaign.name), line("Subiect", campaign.subject), line("Stare", CAMPAIGN_STATUS_LABELS[campaign.status] ?? campaign.status),
        ...(locked ? [text("locked", OUTREACH_TEXT.locked)] : [openForm("message", "Editează mesajul")]),
        open("preview", "Previzualizare", ref("outreach-preview", data.listId), "Mesajul, cu datele primului destinatar."),
        ...(data.recipient ? [openForm("test", "Trimite test", "La o singură adresă, scrisă de tine.")] : []),
      ]
    : [text("none", "Lista nu are încă un mesaj."), openForm("message", "Scrie mesajul")];
  const pending = p?.counts["pending"] ?? 0;
  const editable = p ? p.status === "draft" || p.status === "ready" || p.status === "paused" : false;
  const sending: Item[] = !campaign || !p
    ? [text("no-campaign", OUTREACH_TEXT.noCampaign)]
    : [
        line("Stare", CAMPAIGN_STATUS_LABELS[p.status] ?? p.status),
        ...outreachStatuses.map((s) => line(outreachStatusLabels[s], p.counts[s] ?? 0)),
        line("Trimise azi (inclusiv eșuate)", `${p.sent_today} / ${p.daily_limit}`),
        line("Ultima trimitere", when(p.last_sent_at)),
        line("Ultima eroare", p.last_error),
        ...(p.paused_reason && p.status === "paused" ? [text("paused-reason", `Motiv pauză: ${p.paused_reason}`, true)] : []),
        line("Interval", `${p.window_start}–${p.window_end}${p.weekdays_only ? ", zile lucrătoare" : ""} · pauză ${p.delay_seconds} s`),
        ...(editable ? [openForm("settings", "Setări de trimitere")] : []),
        ...(p.status === "ready" ? [action("start", "Pornește trimiterea", { ask: outreachStartAsk(p), target: countTarget(pending), refusal: pending === 0 ? "Niciun destinatar în așteptare." : null })] : []),
        ...(p.status === "sending" ? [action("pause", "Pauză")] : []),
        ...(p.status === "paused" ? [action("resume", "Reia")] : []),
        ...(p.status === "draft" ? [text("draft-hint", OUTREACH_TEXT.draftHint)] : []),
      ];
  const offset = input.offset ?? 0;
  return view("outreach-list", detail.name, {
    id: data.listId,
    subtitle: OUTREACH_TEXT.title,
    search: { label: "Caută agenție sau email", placeholder: "Agenție sau email" },
    filters: [
      choice("status", "Stare", input.filters?.["status"] ?? "", [{ value: "", label: "Toate stările" }, ...outreachStatuses.map((s) => ({ value: s, label: outreachStatusLabels[s] }))]),
      ...(detail.cities.length > 0 ? [choice("city", "Oraș", input.filters?.["city"] ?? "", [{ value: "", label: "Toate orașele" }, ...detail.cities.map((c) => ({ value: c, label: c }))])] : []),
    ],
    sections: [{ title: "Mesaj", note: null, items: message }, { title: "Trimitere", note: null, items: sending }, { title: "Destinatari", note: null, items: [line("Pentru filtrele alese", recipientsPhrase(detail.total))] }],
    rows: detail.rows.map((r) => ({
      id: r.id, title: r.agency_name || r.email, logo: null,
      badge: { label: outreachStatusLabels[r.status] ?? r.status, tone: r.status === "failed" || r.status === "bounced" ? "danger" : r.status === "sent" ? "success" : "muted" },
      lines: [r.agency_name ? r.email : null, [r.city, r.region].filter(Boolean).join(", ") || null, r.error ? cut(r.error, 160) : null].filter((v): v is string => Boolean(v)),
      more: [], open: ref("outreach-recipient", `${data.listId}:${r.id}`),
    })),
    next: offset + OUTREACH_PAGE < detail.total ? offset + OUTREACH_PAGE : null,
    empty: { title: "Niciun destinatar pentru filtrele alese.", description: "Schimbă căutarea sau filtrele." },
    site: [site(base, `/superadmin/campanii-email/${data.listId}`, "Lista pe site", "Adăugarea de destinatari din fișiere CSV se face pe site.")],
  });
}
export function outreachRecipientView(listId: string, listName: string, r: OutreachRecipient): ToolView {
  return view("outreach-recipient", r.agency_name || r.email, {
    id: `${listId}:${r.id}`,
    subtitle: listName,
    badge: { label: outreachStatusLabels[r.status] ?? r.status, tone: r.status === "failed" || r.status === "bounced" ? "danger" : "muted" },
    sections: [
      { title: "Destinatar", note: null, items: [line("Email", r.email), line("Oraș", r.city), line("Regiune", r.region), line("Telefon", r.phone), line("Website", r.website), line("Sursă", r.source_url), line("Tip adresă", r.address_type), line("Trimis la", when(r.sent_at)), ...(r.error ? [text("error", r.error, true)] : [])] },
      {
        title: "Acțiuni", note: null,
        items: [
          ...(r.status === "failed" ? [action("retry", "Retrimite")] : []),
          ...(r.status !== "bounced" && r.status !== "unsubscribed" ? [action("bounce", "Marchează bounce")] : []),
          action("exclude", "Exclude", { danger: true, refusal: r.status === "unsubscribed" ? "Destinatarul este deja exclus." : null, ask: ask("Exclude destinatarul?", `${r.email} va fi exclus din toate listele și din importurile viitoare.`, "Exclude", "Se exclude…") }),
        ],
      },
    ],
  });
}
export function outreachPreviewView(listId: string, listName: string, campaign: OutreachCampaign | null, recipient: OutreachPreviewRecipient | null): ToolView {
  const rendered = campaign && recipient ? renderCampaign(campaign, recipient) : null;
  return view("outreach-preview", "Previzualizare", {
    id: listId, subtitle: listName,
    sections: [{
      title: "Mesajul", note: null,
      items: rendered ? [line("De la", rendered.from), line("Către", recipient?.email), line("Subiect", rendered.subject), body("body", rendered.text)] : [text("none", campaign ? OUTREACH_TEXT.noRecipient : "Lista nu are încă un mesaj.")],
    }],
  });
}
export function outreachMessageForm(campaign: OutreachCampaign | null): Form {
  return form("message", campaign ? "Editează mesajul" : "Scrie mesajul", [
    field("name", "Numele campaniei", campaign?.name ?? "", "text", 160),
    field("subject", "Subiect", campaign?.subject ?? "", "text", 200),
    field("body_text", "Mesaj (text simplu)", campaign?.body_text ?? "", "multiline", 20000, { hint: `Câmpuri disponibile: ${outreachMergeFields.map((f) => `{{${f}}}`).join(", ")}` }),
    field("sender_name", "Nume expeditor", campaign?.sender_name ?? "Habitoo", "text", 80),
    field("status", "Stare", campaign?.status === "ready" ? "ready" : "draft", "choice", 10, { choices: [{ value: "draft", label: "Ciornă" }, { value: "ready", label: "Gata" }] }),
    field("footer_text", "Text de subsol", campaign?.footer_text ?? "", "multiline", 2000, { hint: "Sub acest text se adaugă automat „Dezabonare: {{unsubscribe_url}}”." }),
  ]);
}
export const outreachTestForm = (): Form => form("test", "Trimite test", [field("to", "Adresă de test", "", "email", 254)], { note: OUTREACH_TEXT.testNote, save: "Trimite", busy: "Se trimite…" });
export function outreachSettingsForm(p: OutreachProgress): Form {
  return form("settings", "Setări de trimitere", [
    field("daily_limit", "Limită zilnică (max. 1500)", String(p.daily_limit), "number", 4),
    field("delay_seconds", "Pauză între mesaje (secunde)", String(p.delay_seconds), "number", 4),
    field("window_start", "Început interval (ora României)", p.window_start, "text", 5, { hint: "HH:MM" }),
    field("window_end", "Sfârșit interval", p.window_end, "text", 5, { hint: "HH:MM" }),
    toggle("weekdays_only", "Doar în zilele lucrătoare", p.weekdays_only),
  ], { save: "Salvează setările" });
}

/* ------------------------------ Newsletter ------------------------------ */

export const NEWSLETTER_TEXT = {
  title: "Newsletter",
  description: "E-mailuri către agențiile cu cont Habitoo: versiuni noi, portaluri noi, sfaturi, mentenanță și anunțuri importante.",
  empty: { title: "Niciun newsletter încă.", description: "Apasă „Newsletter nou” ca să scrii primul." },
  gone: "Newsletterul nu a fost găsit.",
  notDraft: "Newsletterul nu mai este ciornă și nu se mai poate modifica.",
  noSubject: "Fără subiect",
  saved: "Ciorna a fost salvată.",
  deleted: "Ciorna a fost ștearsă.",
  noRecipients: "Niciun destinatar pentru alegerea făcută.",
  already: "Trimiterea a pornit deja.",
  unscheduled: "Programarea a fost anulată; newsletterul e din nou ciornă.",
  sendWarning: "E-mailurile pleacă pe rând, în fundal. După pornire, newsletterul nu mai poate fi modificat sau oprit.",
  legacy: "Acest newsletter este scris în forma veche, fără secțiuni. Textul lui se editează pe site.",
  excluded: "Agențiile anulate, cele suspendate de SuperAdmin și organizațiile demo sunt excluse mereu.",
  news: "Noutate: are link de dezabonare. Cine s-a dezabonat de la noutăți nu îl primește.",
  service: "Mesaj de serviciu: nu are link de dezabonare. Ajunge la toți destinatarii aleși, și la cei dezabonați de la noutăți.",
  scheduleWhen: "Alege data și ora programării.",
  scheduleFuture: "Alege o dată și o oră din viitor.",
  nothingToRetry: "Nimic de reluat.",
  filesOnSite: "Fișierele de descărcat se aleg și se schimbă pe site.",
  imageOnSite: "Imaginea se alege pe site; aici se poate schimba textul ei alternativ.",
} as const;
export type NewsletterListRow = {
  id: string; category: string; subject: string; status: string; scheduled_at: string | null; started_at: string | null; created_at: string;
  total: number; accepted: number; failed: number; delivered: number | null; clicked_agencies: number | null; unsubscribed: number | null; hold?: string | null;
};
export type NewsletterOverview = { agencies_total: number | null; agencies_subscribed: number | null; sent_this_month: number | null; last_subject: string | null; last_clicked_agencies: number | null };
export type RecipientPreview = { recipients: number; unsubscribed: number; agencies: number };
const listStatus = (s: string) => (s === "sent" ? "Trimis" : s === "scheduled" ? "Programat" : (ANNOUNCEMENT_STATUS_LABELS[s] ?? s));
const toneOf = (tone: string) => (tone === "bad" ? "danger" : tone === "ok" ? "success" : tone === "wait" ? "warning" : "muted");

export function newsletterView(rows: readonly NewsletterListRow[], overview: NewsletterOverview | null, base: string): ToolView {
  const o = overview;
  const live = (a: NewsletterListRow) => a.status === "sending" || a.status === "sent";
  return view("newsletter", NEWSLETTER_TEXT.title, {
    note: NEWSLETTER_TEXT.description,
    add: { label: "Newsletter nou", form: "new" },
    sections: [{
      title: "Rezumat", note: o?.last_subject ? `Ultimul trimis: ${o.last_subject}` : null,
      items: [
        line("Agenții abonate", o && typeof o.agencies_total === "number" && typeof o.agencies_subscribed === "number" ? `${o.agencies_subscribed} din ${o.agencies_total}` : NO_DATA),
        line("Trimise luna aceasta", orDash(o?.sent_this_month)),
        line("Au apăsat butonul", agenciesCount(o?.last_clicked_agencies)),
      ],
    }],
    rows: rows.map((a) => {
      const st = newsletterState(a);
      const special = st.tone === "bad" || st.label === "Continuă mâine";
      const whenOf = a.status === "scheduled" ? `pleacă ${formatBucharest(a.scheduled_at)}` : a.status === "draft" ? "" : formatBucharest(a.started_at);
      return {
        id: a.id, title: a.subject.trim() || NEWSLETTER_TEXT.noSubject, logo: null,
        badge: { label: special ? st.label : listStatus(a.status), tone: special ? toneOf(st.tone) : a.status === "sent" ? "success" : a.status === "draft" ? "muted" : "warning" },
        lines: [
          [categoryLabel(a.category), whenOf].filter(Boolean).join(" · "),
          live(a) ? `Livrate: ${deliveredOf(a.delivered, a.accepted)} · Au apăsat: ${orDash(a.clicked_agencies)} · Dezabonați: ${orDash(a.unsubscribed)}` : null,
          live(a) && a.failed ? `${a.failed} eșuate` : null,
          holdNotice(a.status, a.hold) || null,
        ].filter((v): v is string => Boolean(v)),
        more: [], open: ref("newsletter-item", a.id),
      };
    }),
    empty: NEWSLETTER_TEXT.empty,
    site: [site(base, "/superadmin/comunicari", "Newsletter pe site", "„Scrie cu Habi”, imaginile, fișierele de descărcat și alegerea agențiilor una câte una rămân pe site.")],
  });
}
export const newsletterNewForm = (): Form =>
  form("new", "Newsletter nou", [field("template", "Alege modelul", "", "choice", 20, { choices: [{ value: "", label: "Fără model" }, ...NEWSLETTER_TEMPLATES.map((t) => ({ value: t.id, label: t.label }))], hint: "Modelul pune doar texte de completat." })], { save: "Creează ciorna", busy: "Se creează…", ready: true });

export type NewsletterRowData = { id: string; status: string; category: string; subject: string; audience: string; organization_ids: string[] | null; scheduled_at: string | null; send_hold: string | null; send_hold_until: string | null };
/** Ce oprește trimiterea și programarea unei ciorne; gol când poate pleca. */
export function newsletterSendProblems(draft: NewsletterDraft): string[] {
  const errors = [...announcementErrors(draftContent(draft)), ...placeholderErrors(draft.subject, draft.sections)];
  if (!draft.allAgencies && draft.organizationIds.length === 0) errors.push("Alege cel puțin o agenție.");
  return errors;
}
export const newsletterSendAsk = (p: RecipientPreview): Ask => ask(`Trimiți către ${recipientsPhrase(p.recipients)} din ${agenciesPhrase(p.agencies)}?`, NEWSLETTER_TEXT.sendWarning, "Trimite", "Se pornește…");
const sendItem = (label: string, p: RecipientPreview | null, problem: string | null): Item =>
  action("send", label, p
    ? { ask: newsletterSendAsk(p), target: countTarget(p.recipients), refusal: problem ?? (p.recipients === 0 ? NEWSLETTER_TEXT.noRecipients : null) }
    : { refusal: "Numărul de destinatari nu a putut fi calculat." });
const audienceLines = (row: Pick<NewsletterRowData, "audience" | "organization_ids">, p: RecipientPreview | null): Item[] => [
  line("Destinatari", ANNOUNCEMENT_AUDIENCE_LABELS[row.audience as AnnouncementAudience] ?? row.audience),
  line("Agenții", row.organization_ids === null ? "Toate agențiile" : `${agenciesPhrase(row.organization_ids.length)} alese`),
  text("count", p ? `${recipientsPhrase(p.recipients)} din ${agenciesPhrase(p.agencies)}.${p.unsubscribed ? ` ${p.unsubscribed === 1 ? "Un dezabonat este sărit." : `${p.unsubscribed} dezabonați sunt săriți.`}` : ""} ${NEWSLETTER_TEXT.excluded}` : "Numărul de destinatari nu a putut fi calculat.", !p),
];

export function newsletterDraftView(row: NewsletterRowData, draft: NewsletterDraft, preview: RecipientPreview | null, base: string): ToolView {
  const legacy = isLegacyDraft(draft);
  const todo = placeholderSections(draft.sections);
  const problem = newsletterSendProblems(draft)[0] ?? null;
  const content: Item[] = legacy
    ? [text("legacy", NEWSLETTER_TEXT.legacy)]
    : [
        ...draft.sections.map((s, i) => open(`section:${i}`, `${i + 1}. ${SECTION_TYPE_LABELS[s.type]}`, ref("newsletter-section", `${row.id}:${i}`), `${sectionSummary(s)}${todo.includes(i) ? " · are texte de completat" : ""}`)),
        ...(draft.sections.length === 0 ? [text("empty", "Newsletterul nu are încă nicio secțiune.")] : []),
        ...(draft.sections.length < SECTION_LIMITS.sections ? [openForm("add", "Adaugă o secțiune")] : []),
        ...(todo.length ? [text("todo", todo.length === 1 ? "O secțiune are încă texte de completat." : `${todo.length} secțiuni au încă texte de completat.`)] : []),
      ];
  return view("newsletter-item", draft.subject.trim() || "Newsletter nou", {
    id: row.id, subtitle: NEWSLETTER_TEXT.title, badge: { label: "Ciornă", tone: "muted" },
    sections: [
      { title: "Mesaj", note: isNewsCategory(draft.category) ? NEWSLETTER_TEXT.news : NEWSLETTER_TEXT.service, items: [line("Categorie", ANNOUNCEMENT_CATEGORY_LABELS[draft.category] ?? draft.category), line("Subiect", draft.subject.trim() || NEWSLETTER_TEXT.noSubject), openForm("content", "Editează subiectul și categoria")] },
      { title: "Conținut", note: null, items: content },
      { title: "Cui trimiți", note: null, items: [...audienceLines(row, preview), line("Notificare în Habitoo", draft.inApp ? "Da" : "Nu"), openForm("audience", "Schimbă destinatarii")] },
      {
        title: "Trimitere", note: problem,
        items: [
          open("preview", "Previzualizare", ref("newsletter-preview", row.id), "E-mailul, așa cum ajunge la agenții."),
          action("test", "Trimite-mi un test", { detail: "Un singur e-mail, la adresa contului tău." }),
          ...(problem ? [] : [openForm("schedule", "Programează")]),
          sendItem(preview ? `Trimite la ${agenciesPhrase(preview.agencies)}` : "Trimite", preview, problem),
          action("delete", "Șterge ciorna", { danger: true, ask: ask("Ștergi această ciornă?", `„${cut(draft.subject.trim() || "Newsletter nou", 80)}” va fi ștearsă definitiv.`, "Șterge", "Se șterge…") }),
        ],
      },
    ],
    site: [site(base, `/superadmin/comunicari/${row.id}`, "Newsletterul pe site", "„Scrie cu Habi”, imaginile, fișierele și alegerea agențiilor una câte una.")],
  });
}
export function newsletterContentForm(draft: NewsletterDraft): Form {
  return form("content", "Subiectul și categoria", [
    field("subject", "Subiect", draft.subject, "text", 200),
    field("category", "Categorie", draft.category, "choice", 20, { choices: ANNOUNCEMENT_CATEGORIES.map((c) => ({ value: c, label: ANNOUNCEMENT_CATEGORY_LABELS[c] })) }),
  ]);
}
export function newsletterAudienceForm(draft: NewsletterDraft): Form {
  const chosen = draft.organizationIds.length;
  return form("audience", "Cui trimiți", [
    field("audience", "Destinatari", draft.audience, "choice", 20, { choices: ANNOUNCEMENT_AUDIENCES.map((a) => ({ value: a, label: ANNOUNCEMENT_AUDIENCE_LABELS[a] })) }),
    field("agencies", "Agenții", draft.allAgencies ? "all" : "chosen", "choice", 10, {
      choices: [{ value: "all", label: "Toate agențiile" }, ...(draft.allAgencies ? [] : [{ value: "chosen", label: `${agenciesPhrase(chosen)} alese pe site` }])],
      hint: "Agențiile se aleg una câte una pe site.",
    }),
    toggle("in_app", "Arată-l și ca notificare în Habitoo", draft.inApp, { hint: "O notificare pe utilizator, cu link către textul complet." }),
  ]);
}
export function newsletterScheduleForm(scheduledLocal: string, preview: RecipientPreview | null): Form {
  const [day = "", time = ""] = scheduledLocal.split("T");
  return form("schedule", "Programează", [
    field("day", "Data", day, "text", 10, { hint: "AAAA-LL-ZZ, de exemplu 2027-01-15" }),
    field("time", "Ora (ora României)", time, "text", 5, { hint: "HH:MM" }),
  ], {
    save: "Programează", busy: "Se programează…",
    ask: preview ? ask(`Programezi pentru ${recipientsPhrase(preview.recipients)} din ${agenciesPhrase(preview.agencies)}?`, `Destinatarii se stabilesc la ora trimiterii, după aceleași reguli; acum sunt ${preview.recipients}.`, "Programează", "Se programează…") : null,
  });
}
export const newsletterAddForm = (sections: AnnouncementSection[]): Form =>
  form("add", "Adaugă o secțiune", [field("type", "Fel", (["text", "lista", "buton", "titlu"] as const).find((t) => canAddSection(sections, t)) ?? "text", "choice", 10, {
    choices: (["titlu", "text", "lista", "buton"] as const).filter((t) => canAddSection(sections, t)).map((t) => ({ value: t, label: SECTION_TYPE_LABELS[t] })),
    hint: "Imaginile și fișierele se adaugă pe site.",
  })], { save: "Adaugă", busy: "Se adaugă…", ready: true });

export function newsletterScheduledView(row: NewsletterRowData, preview: RecipientPreview | null): ToolView {
  return view("newsletter-item", row.subject.trim() || "Newsletter nou", {
    id: row.id, subtitle: NEWSLETTER_TEXT.title, badge: { label: `Programată · ${formatBucharest(row.scheduled_at)}`, tone: "warning" },
    sections: [{
      title: "Programare", note: null,
      items: [
        text("when", `Pleacă la ${formatBucharest(row.scheduled_at)} (ora României). Destinatarii se stabilesc la trimitere.`),
        ...audienceLines(row, preview),
        open("preview", "Previzualizare", ref("newsletter-preview", row.id)),
        action("unschedule", "Anulează programarea"),
        sendItem("Trimite acum", preview, null),
      ],
    }],
  });
}
export type SentCounts = { total: number; sent: number; failed: number; skipped: number; pending: number; retryable: number };
export function newsletterSentView(row: NewsletterRowData, counts: SentCounts | null, results: readonly AgencyResult[], input: { filters?: Record<string, string> | undefined }): ToolView {
  const st = counts ? newsletterState({ status: row.status, accepted: counts.sent, failed: counts.failed, hold: row.send_hold }) : null;
  const notice = holdNotice(row.status, row.send_hold);
  const needsAction = Boolean(notice) && isSendHold(row.send_hold) && holdNeedsAction(row.send_hold);
  const until = notice && !needsAction ? row.send_hold_until : null;
  const retry = counts ? (counts.retryable > 0 ? counts.retryable : needsAction ? counts.pending : 0) : 0;
  const filter: ResultFilter = (RESULT_FILTERS as readonly string[]).includes(input.filters?.["result"] ?? "") ? (input.filters?.["result"] as ResultFilter) : "all";
  const shown = results.filter((r) => matchesResultFilter(r, filter));
  return view("newsletter-item", row.subject.trim() || "Newsletter nou", {
    id: row.id, subtitle: NEWSLETTER_TEXT.title,
    badge: { label: st?.label ?? ANNOUNCEMENT_STATUS_LABELS[row.status] ?? row.status, tone: st ? toneOf(st.tone) : "muted" },
    note: DELIVERED_NOTE,
    filters: [choice("result", "Agenții", filter, RESULT_FILTERS.map((f) => ({ value: f, label: `${RESULT_FILTER_LABELS[f]} ${results.filter((r) => matchesResultFilter(r, f)).length}` })))],
    sections: [{
      title: "Trimitere", note: null,
      items: [
        line("Destinatari", counts?.total ?? null), line("Trimise", counts?.sent ?? null), line("Eșuate", counts?.failed ?? null), line("Sărite", counts?.skipped ?? null), line("În așteptare", counts?.pending ?? null),
        ...(notice
          ? [text("hold", `${notice}${until ? ` Cel mai devreme: ${formatBucharest(until)} (ora României).` : ""}${needsAction && counts?.pending ? ` ${counts.pending} ${counts.pending === 1 ? "destinatar nu a fost atins" : "destinatari nu au fost atinși"}.` : ""}`, true)]
          : counts && row.status === "sent" && counts.sent === 0 && counts.failed > 0
            ? [text("none-sent", "Niciun e-mail nu a plecat. Motivul este scris la fiecare destinatar.", true)]
            : row.status === "sending" ? [text("live", "Trimiterea e în curs.")] : []),
        ...(retry > 0 ? [action("retry", `Reia cei eșuați (${retry})`, { ask: ask(`Reiei trimiterea către ${recipientsPhrase(retry)}?`, "Pleacă numai e-mailurile care sigur nu au ajuns; nimeni nu primește de două ori.", "Reia", "Se reia…"), target: countTarget(retry) })] : []),
        open("recipients", "Destinatari", ref("newsletter-recipients", row.id), "Fiecare adresă, cu starea ei."),
        open("preview", "Previzualizare", ref("newsletter-preview", row.id)),
      ],
    }],
    rows: shown.map((r) => {
      const state = agencyResultState(r);
      return {
        id: r.organization_id, title: r.agency, logo: null, badge: { label: state.label, tone: toneOf(state.tone) },
        lines: [`Livrate: ${deliveredOf(r.delivered, r.accepted)} · A apăsat butonul: ${r.clicked === null ? NO_DATA : r.clicked > 0 ? "Da" : "Nu"} · Dezabonați: ${orDash(r.unsubscribed)}`, r.failed ? `${r.failed} eșuate` : null, r.complained ? "Marcat ca spam" : null].filter((v): v is string => Boolean(v)),
        more: [], open: null,
      };
    }),
    empty: filter === "all" ? { title: "Niciun destinatar.", description: "Rezultatele apar după ce pleacă primele e-mailuri." } : { title: "Nicio agenție pentru acest filtru.", description: "Alege alt filtru." },
  });
}
export type RecipientRow = { id: string; email: string; status: string; error: string | null; sent_at: string | null; agency: string };
export function newsletterRecipientsView(row: Pick<NewsletterRowData, "id" | "subject">, list: { rows: readonly RecipientRow[]; count: number }, input: { offset?: number | undefined; filters?: Record<string, string> | undefined }): ToolView {
  const offset = input.offset ?? 0;
  return view("newsletter-recipients", "Destinatari", {
    id: row.id, subtitle: row.subject.trim() || "Newsletter nou",
    filters: [choice("status", "Stare", input.filters?.["status"] ?? "", [{ value: "", label: "Toți" }, ...["sent", "failed", "skipped", "pending"].map((s) => ({ value: s, label: RECIPIENT_STATUS_LABELS[s] ?? s }))])],
    rows: list.rows.map((r) => ({
      id: r.id, title: r.email, logo: null, badge: { label: RECIPIENT_STATUS_LABELS[r.status] ?? r.status, tone: r.status === "failed" ? "danger" : r.status === "sent" ? "success" : "muted" },
      lines: [r.agency, r.error ? cut(r.error, 200) : r.sent_at ? formatBucharest(r.sent_at) : null].filter((v): v is string => Boolean(v)), more: [], open: null,
    })),
    next: offset + COMM_PAGE < list.count ? offset + COMM_PAGE : null,
    empty: { title: "Niciun destinatar.", description: "Alege alt filtru." },
  });
}

/* Secțiunile unei ciorne */
export const sectionId = (id: string, index: number) => `${id}:${index}`;
export function parseSectionId(value: string | undefined): { id: string; index: number } | null {
  const m = /^([0-9a-f-]{36}):(\d{1,2})$/i.exec(value ?? "");
  return m ? { id: m[1] as string, index: Number(m[2]) } : null;
}
export function newsletterSectionView(id: string, subject: string, sections: AnnouncementSection[], index: number): ToolView | null {
  const s = sections[index];
  if (!s) return null;
  const shown: Item[] =
    s.type === "titlu" ? [line("Etichetă", s.label), line("Titlu", s.title), line("Subtitlu", s.subtitle), line("Cu Habi", s.habi ? "Da" : "Nu")]
    : s.type === "text" ? [body("text", s.text)]
    : s.type === "buton" ? [line("Text", s.label), line("Link", s.url)]
    : s.type === "imagine" ? [line("Text alternativ", s.alt), text("image", NEWSLETTER_TEXT.imageOnSite)]
    : s.type === "lista" ? s.rows.map((r, i) => line(`${i + 1}. ${SECTION_ICON_LABELS[r.icon]} · ${r.title}`, r.text))
    : [...s.files.map((f, i) => line(`Fișierul ${i + 1}`, f.name)), text("files", NEWSLETTER_TEXT.filesOnSite)];
  const actions: Item[] = [
    ...(s.type === "fisiere" ? [] : [openForm("edit", "Editează")]),
    ...(s.type === "lista" && s.rows.length < SECTION_LIMITS.rows ? [action("row-add", "Adaugă un rând")] : []),
    ...(s.type === "lista" && s.rows.length > 1 ? [action("row-remove", "Șterge ultimul rând", { ask: ask("Ștergi ultimul rând?", `„${cut(s.rows[s.rows.length - 1]?.title ?? "", 80)}” va fi șters din listă.`, "Șterge", "Se șterge…") })] : []),
    ...(canMoveSection(sections, index, index - 1) ? [action("up", "Mută mai sus")] : []),
    ...(canMoveSection(sections, index, index + 1) ? [action("down", "Mută mai jos")] : []),
    action("remove", "Șterge secțiunea", { danger: true, ask: ask("Ștergi secțiunea?", `Secțiunea ${index + 1} (${SECTION_TYPE_LABELS[s.type]}) va fi ștearsă din newsletter.`, "Șterge", "Se șterge…") }),
  ];
  return view("newsletter-section", `${index + 1}. ${SECTION_TYPE_LABELS[s.type]}`, {
    id: sectionId(id, index), subtitle: subject.trim() || "Newsletter nou",
    sections: [{ title: "Conținut", note: null, items: shown }, { title: "Acțiuni", note: null, items: actions }],
  });
}
export function newsletterSectionForm(s: AnnouncementSection): Form | null {
  const L = SECTION_LIMITS;
  if (s.type === "titlu") return form("edit", "Titlu", [field("label", "Etichetă", s.label, "text", L.label), field("title", "Titlu", s.title, "text", L.title), field("subtitle", "Subtitlu", s.subtitle, "multiline", L.subtitle), toggle("habi", "Cu Habi", s.habi)]);
  if (s.type === "text") return form("edit", "Text", [field("text", "Text", s.text, "multiline", L.text, { hint: "{prenume} devine prenumele destinatarului." })]);
  if (s.type === "buton") return form("edit", "Buton", [field("label", "Textul butonului", s.label, "text", L.buttonLabel), field("url", "Link", s.url, "url", L.url, { hint: "Începe cu https://" })]);
  if (s.type === "imagine") return form("edit", "Imagine", [field("alt", "Text alternativ", s.alt, "text", L.alt)], { note: NEWSLETTER_TEXT.imageOnSite });
  if (s.type === "lista")
    return form("edit", "Listă cu iconițe", s.rows.map((r, i) => ({
      title: `Rândul ${i + 1}`,
      fields: [
        field(`icon${i}`, "Iconiță", r.icon, "choice", 10, { choices: SECTION_ICONS.map((icon) => ({ value: icon, label: SECTION_ICON_LABELS[icon] })) }),
        field(`title${i}`, "Titlu", r.title, "text", L.rowTitle),
        field(`text${i}`, "Descriere", r.text, "multiline", L.rowText),
      ],
    })));
  return null;
}
/** Secțiunea cu valorile formularului puse peste ea; ce nu are câmp rămâne neatins. */
export function sectionWithValues(s: AnnouncementSection, values: Record<string, string>): AnnouncementSection {
  const v = (key: string, before: string) => values[key] ?? before;
  if (s.type === "titlu") return { ...s, label: v("label", s.label), title: v("title", s.title), subtitle: v("subtitle", s.subtitle), habi: values["habi"] === undefined ? s.habi : bool(values["habi"]) };
  if (s.type === "text") return { ...s, text: v("text", s.text) };
  if (s.type === "buton") return { ...s, label: v("label", s.label), url: v("url", s.url) };
  if (s.type === "imagine") return { ...s, alt: v("alt", s.alt) };
  if (s.type === "lista")
    return { ...s, rows: s.rows.map((r, i): SectionRow => { const icon = values[`icon${i}`]; return { icon: isSectionIcon(icon) ? icon : r.icon, title: v(`title${i}`, r.title), text: v(`text${i}`, r.text) }; }) };
  return s;
}
/** Data și ora scrise în formular, în forma cerută de regula programării. */
export function scheduleLocal(values: Record<string, string>): string | null {
  const day = (values["day"] ?? "").trim(), time = (values["time"] ?? "").trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(day) && /^([01]\d|2[0-3]):[0-5]\d$/.test(time) ? `${day}T${time}` : null;
}

/* ------------------------------ Noutăți ------------------------------ */

export type NewsRow = { id: string; title: string; body: string; link_url: string | null; published: boolean; published_at: string | null; created_at: string };
export const NEWS_GONE = "Noutatea nu a fost găsită.";
const newsBadge = (r: NewsRow) => ({ label: r.published ? "Publicată" : "Nepublicată", tone: r.published ? "success" : "muted" });
const newsDate = (r: NewsRow) => (r.published_at ? `Data publicării: ${when(r.published_at, true)}` : "Fără dată de publicare");
export function newsView(rows: readonly NewsRow[], base: string): ToolView {
  return view("news", "Noutăți", {
    note: NEWS_TEXT.description,
    add: { label: "Noutate nouă", form: "new" },
    rows: rows.map((r) => ({ id: r.id, title: r.title, logo: null, badge: newsBadge(r), lines: [cut(r.body, 200), `${newsDate(r)}${r.link_url ? ` · ${r.link_url}` : ""}`].filter(Boolean), more: [], open: ref("news-item", r.id) })),
    empty: { title: NEWS_TEXT.empty, description: "Apasă „Noutate nouă” ca să scrii prima." },
    site: [site(base, "/superadmin/noutati", "Noutăți pe site", "Tarifele calculatorului de pe Acasă se schimbă pe site.")],
  });
}
export function newsItemView(r: NewsRow): ToolView {
  return view("news-item", r.title, {
    id: r.id, subtitle: "Noutăți", badge: newsBadge(r),
    sections: [
      { title: "Noutatea", note: null, items: [body("body", r.body || NOTHING), line("Link", r.link_url), line("Data publicării", when(r.published_at, true))] },
      { title: "Acțiuni", note: null, items: [openForm("edit", "Editează"), action("toggle", r.published ? "Retrage" : "Publică", { detail: r.published ? "Nu mai apare pe Acasă la agenții." : "Apare pe Acasă, la toate agențiile." })] },
    ],
  });
}
export function newsForm(r: NewsRow | null, today: string): Form {
  return form(r ? "edit" : "new", r ? "Editează noutatea" : "Noutate nouă", [
    field("title", "Titlu", r?.title ?? "", "text", NEWS_TITLE_MAX),
    field("body", "Text scurt", r?.body ?? "", "multiline", NEWS_BODY_MAX, { hint: `Cel mult ${NEWS_BODY_MAX} de caractere.` }),
    field("link_url", "Link (opțional)", r?.link_url ?? "", "url", 2000, { hint: "https://" }),
    field("published_at", "Data publicării", r ? (r.published_at?.slice(0, 10) ?? "") : today, "text", 10, { hint: "AAAA-LL-ZZ" }),
  ]);
}

/* ------------------------------ Blog ------------------------------ */

export const BLOG_TEXT = {
  title: "Blog",
  description: "Scrie, previzualizează și publică articolele Habitoo.",
  empty: { title: "Niciun articol", description: "Creează primul articol pentru blog." },
  gone: "Articolul nu a fost găsit.",
  saved: "Articolul a fost salvat.",
  published: "Articolul a fost publicat.",
  retracted: "Articolul a fost retras din publicare.",
  deleted: "Articolul a fost șters.",
  nothing: "Nu ai schimbat nimic.",
  format: "Textul este scris cu semnele site-ului (## titlu, **aldin**, - listă, > citat, [text](link)). Ce nu schimbi rămâne exact cum este.",
  share: "Imaginea de distribuire a articolului se reface numai la salvarea de pe site.",
} as const;
const blogBadge = (p: Pick<BlogPost, "status">) => ({ label: p.status === "published" ? "Publicat" : "Ciornă", tone: p.status === "published" ? "success" : "muted" });
export function blogView(posts: readonly BlogPost[], input: { search?: string | undefined; offset?: number | undefined }, base: string): ToolView {
  const found = posts.filter((p) => matches(p.title, input.search));
  const offset = input.offset ?? 0;
  const page = found.slice(offset, offset + COMM_PAGE);
  return view("blog", BLOG_TEXT.title, {
    note: BLOG_TEXT.description,
    add: { label: "Articol nou", form: "new" },
    search: { label: "Caută un articol", placeholder: "Caută un articol" },
    rows: page.map((p) => ({ id: p.id, title: p.title, logo: null, badge: blogBadge(p), lines: [`${p.category} · ${p.author_name}`, `${when(p.published_at ?? p.updated_at, true) ?? NOTHING} · ${p.reading_minutes} min de citit`], more: [], open: ref("blog-post", p.id) })),
    next: offset + COMM_PAGE < found.length ? offset + COMM_PAGE : null,
    empty: posts.length === 0 ? BLOG_TEXT.empty : { title: "Niciun articol găsit", description: "Schimbă căutarea." },
    site: [site(base, "/superadmin/blog", "Blog pe site", "Coperta, întrebările frecvente, data publicării și butoanele de formatare rămân pe site.")],
  });
}
export function blogPostView(p: BlogPost, base: string): ToolView {
  const published = p.status === "published";
  return view("blog-post", p.title, {
    id: p.id, subtitle: BLOG_TEXT.title, badge: blogBadge(p),
    sections: [
      {
        title: "Articol", note: null,
        items: [
          line("Categorie", p.category), line("Autor", p.author_name), line("Adresă", `/blog/${p.slug}`), line("Publicat la", when(p.published_at)), line("Timp de citit", `${p.reading_minutes} min`),
          body("excerpt", p.excerpt),
          line("Pe scurt", (p.summary_points ?? []).length ? `${(p.summary_points ?? []).length} puncte` : null),
          line("Întrebări frecvente", (p.faq ?? []).length ? `${(p.faq ?? []).length} (se editează pe site)` : null),
          line("Copertă", p.cover_image_url ? "Aleasă (se schimbă pe site)" : null),
        ],
      },
      {
        title: "Acțiuni", note: BLOG_TEXT.share,
        items: [
          openForm("fields", "Editează câmpurile", "Titlu, rezumat, categorie, autor, „Pe scurt” și textele de căutare."),
          openForm("content", "Editează textul", "Textul articolului, cu formatarea lui."),
          open("preview", "Previzualizare", ref("blog-preview", p.id), "Articolul, așa cum apare pe blog."),
          action("toggle", published ? "Retrage din publicare" : "Publică", {
            ask: published ? ask("Retragi articolul din publicare?", `„${p.title}” nu va mai fi vizibil pe blog.`, "Retrage", "Se retrage…") : ask("Publici articolul acum?", `„${p.title}” va apărea imediat pe blog.`, "Publică", "Se publică…"),
          }),
          action("delete", "Șterge articolul", { danger: true, ask: ask("Ștergi articolul?", `„${p.title}” va fi șters definitiv.`, "Șterge", "Se șterge…") }),
        ],
      },
    ],
    site: [site(base, "/superadmin/blog", "Blog pe site", "Coperta, întrebările frecvente și data publicării se schimbă pe site.")],
  });
}
export function blogFieldsForm(p: BlogPost): Form {
  return form("fields", "Câmpurile articolului", [
    { title: "Articol", fields: [
      field("title", "Titlu", p.title, "text", 180), field("slug", "Slug", p.slug, "text", 180, { hint: "Litere mici, cifre și cratime." }),
      field("excerpt", "Rezumat", p.excerpt, "multiline", 500),
      field("summary_points", "Pe scurt", (p.summary_points ?? []).join("\n"), "multiline", 1300, { hint: "3–5 idei-cheie din articol, câte una pe rând." }),
      field("category", "Categorie", p.category, "text", 80), field("author_name", "Autor", p.author_name, "text", 100),
    ] },
    { title: "Căutare", fields: [field("seo_title", "Titlu SEO", p.seo_title ?? "", "text", 180), field("seo_description", "Descriere SEO", p.seo_description ?? "", "multiline", 320)] },
  ]);
}
export const blogContentForm = (p: BlogPost): Form => form("content", "Textul articolului", [field("content", "Conținut", p.content, "multiline", 200_000)], { note: BLOG_TEXT.format });
export const blogNewForm = (): Form =>
  form("new", "Articol nou", [
    field("title", "Titlu", "", "text", 180), field("slug", "Slug", "", "text", 180, { hint: "Gol = făcut din titlu." }),
    field("excerpt", "Rezumat", "", "multiline", 500), field("category", "Categorie", "CRM", "text", 80), field("author_name", "Autor", "Echipa Habitoo", "text", 100),
    field("content", "Conținut", "", "multiline", 200_000),
  ], { note: `Articolul se salvează ca ciornă. ${BLOG_TEXT.format}`, save: "Salvează ciorna" });
const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c);
/** Pagina de previzualizare a unui articol: textul deja curățat de server, într-un document fără scripturi. */
export function blogPreviewHtml(p: Pick<BlogPost, "title" | "excerpt" | "category" | "author_name">, contentHtml: string, base: string): string {
  const origin = base.replace(/\/+$/, "");
  const body = contentHtml.replace(/(<img\b[^>]*?\ssrc=")\/(?!\/)/gi, `$1${origin}/`);
  return `<!doctype html><html lang="ro"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>body{margin:0;padding:18px;font-family:-apple-system,"Segoe UI",Roboto,Arial,sans-serif;font-size:17px;line-height:1.6;color:#16223c;background:#fff}h1{font-size:26px;line-height:1.2;margin:6px 0 10px}h2{font-size:21px;margin:26px 0 8px}h3{font-size:18px;margin:20px 0 6px}p.meta{color:#55575d;font-size:14px;margin:0}p.lead{color:#55575d}img{max-width:100%;height:auto;border-radius:12px}blockquote{margin:16px 0;padding:2px 14px;border-left:3px solid #c9a227;color:#55575d}a{color:#16223c}</style></head><body><p class="meta">${escapeHtml(p.category)} · ${escapeHtml(p.author_name)}</p><h1>${escapeHtml(p.title)}</h1><p class="lead">${escapeHtml(p.excerpt)}</p>${body}</body></html>`;
}
export const previewView = (tool: "newsletter-preview" | "blog-preview", id: string, subtitle: string, html: string): ToolView => view(tool, "Previzualizare", { id, subtitle, html });
