/**
 * NW2 — regulile pure ale editorului de newsletter: cele patru modele, textele de completat, lista de secțiuni
 * (adăugare, mutare, ștergere), trecerea unei comunicări vechi la secțiuni și forma în care se salvează ciorna.
 * Fără rețea; folosit de editor, de server (blocarea trimiterii) și de teste.
 */
import { CRM_URL } from "@/lib/host";
import { needsDe } from "@/lib/ro-numbers";
import type { HbGlyph } from "@/components/icons/hb-glyphs";
import {
  announcementMediaErrors, announcementSectionsText, type AnnouncementAudience, type AnnouncementCategory, type AnnouncementContent,
} from "./content";
import { parseAnnouncementMaterials } from "./media";
import type { AnnouncementMaterial } from "./media";
import {
  SECTION_LIMITS, SECTION_TYPE_LABELS, announcementSectionErrors, parseAnnouncementSections,
  type AnnouncementSection, type SectionType,
} from "./sections";

type Category = "features" | "portals" | "maintenance" | "important";

/** Textele de completat: se văd în previzualizare, dar un mesaj care le mai conține nu pleacă. */
const PLACEHOLDERS = new Set<string>();
const ph = (text: string) => { PLACEHOLDERS.add(text); return text; };
const GREETING = "Bună, {prenume},";
const OPEN = { type: "buton", label: "Deschide Habitoo", url: `${CRM_URL}/app` } as const;
const P = {
  text: ph("Scrie aici textul."), alt: ph("Descrie ce se vede în imagine."),
  rowTitle: ph("Scrie titlul rândului"), rowText: ph("Scrie o propoziție despre el."),
  button: ph("Scrie textul butonului"), title: ph("Scrie titlul"),
};

export type NewsletterTemplateId = "version" | "portal" | "tip" | "important";
export type NewsletterTemplate = {
  id: NewsletterTemplateId; label: string; glyph: HbGlyph; category: Category;
  /** Noutate (cu dezabonare) sau mesaj de serviciu (fără). */
  kind: "noutate" | "serviciu"; sections: AnnouncementSection[];
};

/** Modelele pun doar structura și texte de completat; nicio afirmație despre platformă nu e scrisă dinainte. */
export const NEWSLETTER_TEMPLATES: NewsletterTemplate[] = [
  { id: "version", label: "Versiune nouă", glyph: "hom", category: "features", kind: "noutate", sections: [
    { type: "titlu", label: "Funcții noi", title: ph("Scrie numele versiunii"), subtitle: ph("Scrie într-o propoziție ce aduce versiunea."), habi: true },
    { type: "text", text: `${GREETING}\n\n${ph("Scrie aici o introducere scurtă.")}` },
    { type: "lista", rows: [
      { icon: "nou", title: ph("Scrie prima noutate"), text: ph("Descrie noutatea într-o propoziție.") },
      { icon: "nou", title: ph("Scrie a doua noutate"), text: ph("Descrie noutatea într-o propoziție.") },
      { icon: "nou", title: ph("Scrie a treia noutate"), text: ph("Descrie noutatea într-o propoziție.") },
    ] },
    OPEN,
  ] },
  { id: "portal", label: "Portal nou", glyph: "por", category: "portals", kind: "noutate", sections: [
    { type: "titlu", label: "Portal nou", title: ph("Scrie numele portalului"), subtitle: ph("Scrie ce poate face agenția cu acest portal."), habi: true },
    { type: "text", text: `${GREETING}\n\n${ph("Scrie aici ce portal a fost adăugat.")}` },
    { type: "lista", rows: [
      { icon: "por", title: ph("Scrie primul pas de activare"), text: ph("Descrie pasul într-o propoziție.") },
      { icon: "set", title: ph("Scrie al doilea pas de activare"), text: ph("Descrie pasul într-o propoziție.") },
    ] },
    OPEN,
  ] },
  { id: "tip", label: "Sfat pentru agenți", glyph: "obi", category: "features", kind: "noutate", sections: [
    { type: "titlu", label: "Sfat pentru agenți", title: ph("Scrie sfatul pe scurt"), subtitle: ph("Scrie la ce îl ajută pe agent."), habi: true },
    { type: "text", text: `${GREETING}\n\n${ph("Scrie aici sfatul, în câteva propoziții.")}` },
    { type: "lista", rows: [
      { icon: "obi", title: ph("Scrie primul pas"), text: ph("Descrie pasul într-o propoziție.") },
      { icon: "obi", title: ph("Scrie al doilea pas"), text: ph("Descrie pasul într-o propoziție.") },
    ] },
    OPEN,
  ] },
  { id: "important", label: "Anunț important", glyph: "cal", category: "important", kind: "serviciu", sections: [
    { type: "titlu", label: "Anunț important", title: ph("Scrie ce se întâmplă"), subtitle: ph("Scrie când și pe cine privește."), habi: false },
    { type: "text", text: `${GREETING}\n\n${ph("Scrie aici ce trebuie să știe agențiile și ce au de făcut.")}` },
  ] },
];
export const NEWSLETTER_PLACEHOLDERS: readonly string[] = [...PLACEHOLDERS];

/** Secțiunile de pornire ale unui model, ca listă nouă (modelul nu se modifică la editare). */
export const templateSections = (id: NewsletterTemplateId): AnnouncementSection[] =>
  structuredClone(NEWSLETTER_TEMPLATES.find((t) => t.id === id)?.sections ?? []);

/** Etichetele „Anunț important” și „Mentenanță” ale zonei de titlu se schimbă odată cu felul mesajului de serviciu. */
export const SERVICE_LABELS: Record<"important" | "maintenance", string> = { important: "Anunț important", maintenance: "Mentenanță" };

/** Modelul care se potrivește ciornei: după eticheta titlului, apoi după categorie; null pentru o ciornă goală. */
export function templateOf(category: string, sections: AnnouncementSection[]): NewsletterTemplateId | null {
  if (!sections.length) return null;
  if (category === "important" || category === "maintenance") return "important";
  if (category === "portals") return "portal";
  const first = sections[0];
  return first?.type === "titlu" && first.label.trim().toLowerCase() === "sfat pentru agenți" ? "tip" : "version";
}

const sectionTexts = (s: AnnouncementSection): string[] =>
  s.type === "titlu" ? [s.label, s.title, s.subtitle] : s.type === "text" ? [s.text] : s.type === "imagine" ? [s.alt]
    : s.type === "lista" ? s.rows.flatMap((r) => [r.title, r.text]) : s.type === "buton" ? [s.label] : [];
const hasPlaceholder = (text: string) => NEWSLETTER_PLACEHOLDERS.some((p) => text.includes(p));

/** Pozițiile (de la 0) ale secțiunilor care mai au texte de completat. */
export const placeholderSections = (sections: AnnouncementSection[]): number[] =>
  sections.flatMap((s, i) => (sectionTexts(s).some(hasPlaceholder) ? [i] : []));

/** Erorile care opresc programarea și trimiterea (nu și testul): texte de completat rămase din model. */
export function placeholderErrors(subject: string, sections: AnnouncementSection[]): string[] {
  const left = placeholderSections(sections);
  const errors = left.map((i) => `Secțiunea ${i + 1} (${SECTION_TYPE_LABELS[sections[i]?.type ?? "text"]}) are încă un text de completat.`);
  if (hasPlaceholder(subject)) errors.unshift("Subiectul are încă un text de completat.");
  return errors;
}

/** O secțiune nouă, validă din prima clipă (se poate salva), cu texte de completat. Imaginea și fișierele vin după încărcare. */
export function newSection(type: Exclude<SectionType, "imagine" | "fisiere">): AnnouncementSection {
  if (type === "titlu") return { type, label: "", title: P.title, subtitle: "", habi: true };
  if (type === "text") return { type, text: P.text };
  if (type === "lista") return { type, rows: [newRow()] };
  return { type, label: P.button, url: `${CRM_URL}/app` };
}
export const newRow = () => ({ icon: "nou" as const, title: P.rowTitle, text: P.rowText });
export const newImageSection = (path: string): AnnouncementSection => ({ type: "imagine", path, alt: P.alt });

/** Ce se mai poate adăuga: titlul o singură dată (mereu primul), restul până la limita de secțiuni. */
export function canAddSection(sections: AnnouncementSection[], type: SectionType): boolean {
  if (sections.length >= SECTION_LIMITS.sections) return false;
  return type !== "titlu" || !sections.some((s) => s.type === "titlu");
}
export function addSection(sections: AnnouncementSection[], section: AnnouncementSection): AnnouncementSection[] {
  if (!canAddSection(sections, section.type)) return sections;
  return section.type === "titlu" ? [section, ...sections] : [...sections, section];
}
/** Mutarea e posibilă doar în listă și fără să scoată titlul de pe primul loc. */
export function canMoveSection(sections: AnnouncementSection[], from: number, to: number): boolean {
  if (from === to || from < 0 || to < 0 || from >= sections.length || to >= sections.length) return false;
  if (sections[from]?.type === "titlu") return false;
  return !(sections[0]?.type === "titlu" && to === 0);
}
export function moveSection(sections: AnnouncementSection[], from: number, to: number): AnnouncementSection[] {
  if (!canMoveSection(sections, from, to)) return sections;
  const next = [...sections];
  const [item] = next.splice(from, 1);
  if (item) next.splice(to, 0, item);
  return next;
}
export const removeSection = (sections: AnnouncementSection[], index: number): AnnouncementSection[] => sections.filter((_s, i) => i !== index);

/** Rezumatul unei secțiuni, pe rândul ei din listă. */
export function sectionSummary(s: AnnouncementSection): string {
  const cut = (t: string) => { const one = t.replace(/\s+/g, " ").trim(); return one.length > 44 ? `${one.slice(0, 43)}…` : one; };
  if (s.type === "titlu") return cut(s.title);
  if (s.type === "text") return cut(s.text);
  if (s.type === "imagine") return cut(s.alt);
  if (s.type === "lista") return s.rows.length === 1 ? "1 rând" : `${s.rows.length} rânduri`;
  if (s.type === "buton") return cut(s.label);
  return s.files.length === 1 ? "1 fișier" : `${s.files.length} fișiere`;
}

/** Secțiunile care se pot reda acum; una scrisă pe jumătate lipsește din previzualizare, fără să le ascundă pe celelalte. */
export const renderableSections = (sections: AnnouncementSection[]): AnnouncementSection[] =>
  sections.filter((s) => parseAnnouncementSections([s]).length === 1);

export type LegacyContent = {
  subject: string; body: string; buttonLabel: string; buttonUrl: string; coverPath: string; coverAlt: string; materials: AnnouncementMaterial[];
};
const IMAGE_LINE = /^!\[([^\]\n]*)\]\(([^()\s]*)\)$/;

/**
 * O comunicare veche, trecută la secțiuni fără pierderi: subiectul devine titlu, coperta și imaginile din text devin
 * imagini, textul rămâne text (cu titlurile, listele și linkurile lui), butonul și materialele își păstrează conținutul.
 * `error` când nu încape în limite; atunci nu se schimbă nimic.
 */
export function legacyToSections(c: LegacyContent): { sections: AnnouncementSection[] } | { error: string } {
  const out: AnnouncementSection[] = [];
  const subject = c.subject.trim();
  if (subject) out.push({ type: "titlu", label: "", title: subject.slice(0, SECTION_LIMITS.title), subtitle: subject.length > SECTION_LIMITS.title ? subject.slice(SECTION_LIMITS.title) : "", habi: false });
  if (c.coverPath.trim()) out.push({ type: "imagine", path: c.coverPath.trim(), alt: c.coverAlt.trim() });
  let text: string[] = [];
  const flush = () => {
    const joined = text.join("\n").replace(/^\n+|\n+$/g, "");
    text = [];
    if (!joined.trim()) return;
    // Un text mai lung decât limita se împarte la paragrafe.
    let part = "";
    for (const para of joined.split(/\n{2,}/)) {
      if (part && part.length + para.length + 2 > SECTION_LIMITS.text) { out.push({ type: "text", text: part }); part = ""; }
      part = part ? `${part}\n\n${para}` : para;
    }
    if (part) out.push({ type: "text", text: part });
  };
  for (const line of c.body.replace(/\r\n?/g, "\n").split("\n")) {
    const image = IMAGE_LINE.exec(line.trim());
    if (image) { flush(); out.push({ type: "imagine", path: image[2] ?? "", alt: (image[1] ?? "").trim() }); }
    else text.push(line);
  }
  flush();
  if (c.materials.length) out.push({ type: "fisiere", files: c.materials });
  if (c.buttonLabel.trim() || c.buttonUrl.trim()) out.push({ type: "buton", label: c.buttonLabel.trim(), url: c.buttonUrl.trim() });
  const errors = announcementSectionErrors(out);
  if (errors[0]) return { error: `Mesajul nu poate fi trecut la secțiuni: ${errors[0]}` };
  return { sections: out };
}

/** „13 agenții”, „25 de agenții”, „1 agenție”. */
export const agenciesPhrase = (n: number) => (n === 1 ? "1 agenție" : `${n} ${needsDe(n) ? "de " : ""}agenții`);
export const recipientsPhrase = (n: number) => (n === 1 ? "1 destinatar" : `${n} ${needsDe(n) ? "de " : ""}destinatari`);

/* ---- Ciorna din editor ---- */

export type NewsletterDraft = LegacyContent & {
  category: AnnouncementCategory; sections: AnnouncementSection[];
  audience: AnnouncementAudience; allAgencies: boolean; organizationIds: string[]; inApp: boolean;
};
export type NewsletterRow = {
  id: string; category: string; subject: string; body: string; button_label: string | null; button_url: string | null;
  cover_path: string | null; cover_alt: string | null; materials: unknown; sections: unknown;
  audience: string; organization_ids: string[] | null; in_app: boolean; scheduled_at: string | null;
};
export const draftFromRow = (r: NewsletterRow): NewsletterDraft => ({
  category: r.category as AnnouncementCategory, subject: r.subject, body: r.body, sections: parseAnnouncementSections(r.sections),
  buttonLabel: r.button_label ?? "", buttonUrl: r.button_url ?? "", coverPath: r.cover_path ?? "", coverAlt: r.cover_alt ?? "",
  materials: parseAnnouncementMaterials(r.materials),
  audience: r.audience as AnnouncementAudience, allAgencies: r.organization_ids === null, organizationIds: r.organization_ids ?? [], inApp: r.in_app,
});
/** O comunicare veche: are text, copertă, materiale sau buton, dar nicio secțiune. */
export const isLegacyDraft = (d: Pick<NewsletterDraft, "sections" | "body" | "coverPath" | "materials" | "buttonLabel" | "buttonUrl">): boolean =>
  d.sections.length === 0 && Boolean(d.body.trim() || d.coverPath || d.materials.length || d.buttonLabel.trim() || d.buttonUrl.trim());

export const draftContent = (d: NewsletterDraft, sections: AnnouncementSection[] = d.sections): AnnouncementContent => ({
  category: d.category, subject: d.subject, body: sections.length ? announcementSectionsText(sections) : d.body,
  buttonLabel: d.buttonLabel || null, buttonUrl: d.buttonUrl || null, coverPath: d.coverPath || null, coverAlt: d.coverAlt || null,
  materials: d.materials, sections,
});

/** Ce se scrie în rândul ciornei. Aruncă motivul când ciorna nu poate fi salvată încă (o secțiune incompletă). */
export function draftPatch(d: NewsletterDraft, id: string) {
  const problem = announcementSectionErrors(d.sections, id)[0] ?? announcementMediaErrors(draftContent(d))[0];
  if (problem) throw new Error(problem);
  const sections = parseAnnouncementSections(d.sections);
  return {
    category: d.category, subject: d.subject.trim(), body: sections.length ? announcementSectionsText(sections) : d.body, sections,
    button_label: d.buttonLabel.trim() || null, button_url: d.buttonUrl.trim() || null,
    cover_path: d.coverPath || null, cover_alt: d.coverPath ? d.coverAlt.trim() : null, materials: d.materials,
    audience: d.audience, organization_ids: d.allAgencies ? null : d.organizationIds, in_app: d.inApp,
  };
}
