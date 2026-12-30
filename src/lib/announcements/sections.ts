/**
 * NW1 — secțiunile unui newsletter: lista ordonată salvată în `agency_announcements.sections`.
 * Reguli pure (fără rețea), aceleași în editor, pe server și, ca plasă de siguranță, în baza de date
 * (`agency_announcement_sections_ok`). Redarea lor este în `content.ts`.
 */
import { HB_GLYPHS } from "@/components/icons/hb-glyphs";
import {
  ANNOUNCEMENT_MATERIALS_MAX, announcementMediaMime, isAnnouncementImageMime, isAnnouncementMediaPath, isValidMaterial,
  parseAnnouncementMaterials, type AnnouncementMaterial,
} from "./media";

/** Limitele secțiunilor; aceleași numere sunt în verificarea din baza de date. */
export const SECTION_LIMITS = {
  sections: 12, label: 40, title: 80, subtitle: 200, text: 4000, alt: 200,
  rows: 8, rowTitle: 80, rowText: 200, buttonLabel: 60, url: 500, files: ANNOUNCEMENT_MATERIALS_MAX,
} as const;

/** Lista fixă de iconițe: desenele platformei (`hb-glyphs.ts`), ca PNG în `public/assets/newsletter`. */
export const SECTION_ICON_LABELS = {
  hom: "Casă", usr: "Echipă", obi: "Țintă", con: "Contract", por: "Portal", cal: "Calendar",
  habi: "Asistent AI", tel: "Telefon", rap: "Raport", lea: "Lead-uri", pro: "Proprietate", meg: "Anunț",
  sca: "Siguranță", nou: "Noutate", clip: "Video", stu: "Imagine", set: "Setări", cli: "Client",
} as const;
export type SectionIcon = keyof typeof SECTION_ICON_LABELS;
export const SECTION_ICONS = Object.keys(SECTION_ICON_LABELS) as SectionIcon[];
export const isSectionIcon = (v: unknown): v is SectionIcon => typeof v === "string" && Object.hasOwn(SECTION_ICON_LABELS, v);
/** Culoarea de sub iconiță, vizibilă și când imaginile sunt blocate. */
export const sectionIconColor = (icon: SectionIcon): string => HB_GLYPHS[icon][1];

export const SECTION_TYPES = ["titlu", "text", "imagine", "lista", "buton", "fisiere"] as const;
export type SectionType = (typeof SECTION_TYPES)[number];
export const SECTION_TYPE_LABELS: Record<SectionType, string> = {
  titlu: "Titlu", text: "Text", imagine: "Imagine", lista: "Listă cu iconițe", buton: "Buton", fisiere: "Fișiere",
};

export type SectionRow = { icon: SectionIcon; title: string; text: string };
export type AnnouncementSection =
  | { type: "titlu"; label: string; title: string; subtitle: string; habi: boolean }
  | { type: "text"; text: string }
  | { type: "imagine"; path: string; alt: string }
  | { type: "lista"; rows: SectionRow[] }
  | { type: "buton"; label: string; url: string }
  | { type: "fisiere"; files: AnnouncementMaterial[] };

const IMAGE_LINE = /^!\[[^\]\n]*\]\([^()\s]*\)$/m;
const isHttpsUrl = (u: string) => /^https:\/\/[^\s<>"']+$/.test(u);
const obj = (v: unknown): Record<string, unknown> | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
/** Text opțional: lipsă sau gol = ""; altceva decât text = nevalid (null). */
const str = (v: unknown): string | null => (v === undefined || v === null ? "" : typeof v === "string" ? v.trim() : null);
const within = (s: string | null, min: number, max: number): s is string => s !== null && s.length >= min && s.length <= max;

type Checked = { section: AnnouncementSection } | { error: string };

/** O secțiune salvată, verificată și adusă la forma ei curată; `error` spune ce lipsește. */
function checkSection(raw: unknown, index: number, announcementId?: string | null): Checked {
  const s = obj(raw);
  const type = s?.["type"];
  if (!s || typeof type !== "string" || !(SECTION_TYPES as readonly string[]).includes(type)) return { error: `Secțiunea ${index + 1} are un tip necunoscut.` };
  const name = `Secțiunea ${index + 1} (${SECTION_TYPE_LABELS[type as SectionType]})`;
  const L = SECTION_LIMITS;
  const own = (path: string) => !announcementId || path.startsWith(`${announcementId.toLowerCase()}/`);
  if (type === "titlu") {
    const label = str(s["label"]), title = str(s["title"]), subtitle = str(s["subtitle"]), habi = s["habi"] ?? false;
    if (index !== 0) return { error: `${name}: titlul poate fi doar prima secțiune.` };
    if (!within(title, 1, L.title)) return { error: `${name}: titlul e obligatoriu, de cel mult ${L.title} de caractere.` };
    if (!within(label, 0, L.label)) return { error: `${name}: eticheta are cel mult ${L.label} de caractere.` };
    if (!within(subtitle, 0, L.subtitle)) return { error: `${name}: subtitlul are cel mult ${L.subtitle} de caractere.` };
    if (typeof habi !== "boolean") return { error: `${name}: alegerea „cu Habi” nu e validă.` };
    return { section: { type, label, title, subtitle, habi } };
  }
  if (type === "text") {
    const text = str(s["text"]);
    if (!within(text, 1, L.text)) return { error: `${name}: textul e obligatoriu, de cel mult ${L.text.toLocaleString("ro-RO")} de caractere.` };
    if (IMAGE_LINE.test(text)) return { error: `${name}: imaginile se adaugă ca secțiune separată.` };
    return { section: { type, text } };
  }
  if (type === "imagine") {
    const path = s["path"], alt = str(s["alt"]);
    if (!isAnnouncementMediaPath(path) || !isAnnouncementImageMime(announcementMediaMime(path) ?? "") || !own(path)) return { error: `${name}: alege un fișier JPG sau PNG încărcat din editor.` };
    if (!within(alt, 1, L.alt)) return { error: `${name}: textul alternativ e obligatoriu, de cel mult ${L.alt} de caractere.` };
    return { section: { type, path, alt } };
  }
  if (type === "lista") {
    const list = s["rows"];
    if (!Array.isArray(list) || list.length < 1 || list.length > L.rows) return { error: `${name}: lista are între 1 și ${L.rows} rânduri.` };
    const rows: SectionRow[] = [];
    for (const r of list) {
      const row = obj(r), icon = row?.["icon"], title = str(row?.["title"]), text = str(row?.["text"]);
      if (!row || !isSectionIcon(icon)) return { error: `${name}: fiecare rând are nevoie de o iconiță din listă.` };
      if (!within(title, 1, L.rowTitle)) return { error: `${name}: fiecare rând are nevoie de un titlu de cel mult ${L.rowTitle} de caractere.` };
      if (!within(text, 0, L.rowText)) return { error: `${name}: descrierea unui rând are cel mult ${L.rowText} de caractere.` };
      rows.push({ icon, title, text });
    }
    return { section: { type, rows } };
  }
  if (type === "buton") {
    const label = str(s["label"]), url = str(s["url"]);
    if (!within(label, 1, L.buttonLabel)) return { error: `${name}: textul butonului e obligatoriu, de cel mult ${L.buttonLabel} de caractere.` };
    if (!within(url, 1, L.url) || !isHttpsUrl(url)) return { error: `${name}: linkul trebuie să înceapă cu https://.` };
    return { section: { type, label, url } };
  }
  const list = s["files"];
  const files = parseAnnouncementMaterials(list);
  if (!Array.isArray(list) || list.length < 1 || list.length > L.files) return { error: `${name}: adaugă între 1 și ${L.files} fișiere.` };
  if (files.length !== list.length || !files.every((f) => isValidMaterial(f) && own(f.path))) return { error: `${name}: acceptăm PDF, JPG, PNG, PPTX și DOCX încărcate din editor, de cel mult 15 MB.` };
  return { section: { type: "fisiere", files } };
}

/** Erorile listei de secțiuni; blochează salvarea, testul și trimiterea. Lista goală este validă (comunicare veche). */
export function announcementSectionErrors(value: unknown, announcementId?: string | null): string[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) return ["Secțiunile nu au forma așteptată."];
  if (value.length > SECTION_LIMITS.sections) return [`Un newsletter are cel mult ${SECTION_LIMITS.sections} secțiuni.`];
  const errors: string[] = [];
  value.forEach((raw, i) => { const c = checkSection(raw, i, announcementId); if ("error" in c) errors.push(c.error); });
  return errors;
}

/** Secțiunile salvate, citite defensiv: o listă cu orice greșeală nu se redă deloc (rămâne textul comunicării). */
export function parseAnnouncementSections(value: unknown): AnnouncementSection[] {
  if (!Array.isArray(value) || value.length > SECTION_LIMITS.sections) return [];
  const out: AnnouncementSection[] = [];
  for (let i = 0; i < value.length; i++) {
    const c = checkSection(value[i], i);
    if ("error" in c) return [];
    out.push(c.section);
  }
  return out;
}

/** Prenumele din numele complet: primul cuvânt, doar litere, cratimă și apostrof; null când nu rămâne nimic. */
export function firstNameOf(fullName: string | null | undefined): string | null {
  const first = (fullName ?? "").normalize("NFC").trim().split(/\s+/)[0] ?? "";
  const clean = first.replace(/[^\p{L}'’-]/gu, "").replace(/^['’-]+|['’-]+$/g, "").slice(0, 40);
  return clean || null;
}

/** `{prenume}` → prenumele; fără prenume dispare împreună cu virgula și spațiul dinaintea lui („Bună, {prenume},” → „Bună,”). */
export function withFirstName(text: string, firstName?: string | null): string {
  const name = firstNameOf(firstName);
  if (name) return text.replace(/\{prenume\}/g, name);
  return text.replace(/[ \t]*,?[ \t]*\{prenume\}/g, "").replace(/^[ \t]*,[ \t]*/gm, "");
}

/** Secțiunile cu `{prenume}` înlocuit în toate textele scrise de autor. */
export function personalizeSections(sections: AnnouncementSection[], firstName?: string | null): AnnouncementSection[] {
  const t = (s: string) => withFirstName(s, firstName);
  return sections.map((s): AnnouncementSection => {
    if (s.type === "titlu") return { ...s, label: t(s.label), title: t(s.title), subtitle: t(s.subtitle) };
    if (s.type === "text") return { ...s, text: t(s.text) };
    if (s.type === "lista") return { ...s, rows: s.rows.map((r) => ({ ...r, title: t(r.title), text: t(r.text) })) };
    if (s.type === "buton") return { ...s, label: t(s.label) };
    return s;
  });
}

/** Căile fișierelor folosite de secțiuni (imagini și fișiere de descărcat). */
export const sectionMediaPaths = (sections: AnnouncementSection[]): string[] =>
  sections.flatMap((s) => (s.type === "imagine" ? [s.path] : s.type === "fisiere" ? s.files.map((f) => f.path) : []));
