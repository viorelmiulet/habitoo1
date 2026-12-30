/**
 * Ghidurile de pagină (TR2): registrul și regulile lor. Definițiile sunt în `page-guides.ts`; aici stau potrivirea
 * cu pagina, filtrarea pe rol și funcții și regula replicii de primă deschidere. Modul pur, sigur în browser.
 */
import type { AppRole } from "@/hooks/use-session";
import type { AiFeatureMap } from "@/lib/ai/features/keys";
import { pageGuides, type GuideDefinition, type TourStep } from "./page-guides";

export type { GuideDefinition, TourStep } from "./page-guides";
export { GUIDE_MAX_STEPS } from "./page-guides";

/** Identificatorii acceptați de server pentru progres; cei fără ghid rămân pentru progresul deja salvat. */
export const GUIDE_IDS = [
  "team", "team-member", "comisioane", "reports", "goals", "settings", "settings-integrations", "abonament",
  "anunturi-particulari", "anunturi-particulari-detail", "anunturi-import", "acp-new", "acp-saved", "acp-detail", "ai-crm", "ai-marketing", "ai-media", "ai-manager", "habitoo-ai", "agent-chat", "topbar-tools",
  "first-steps", "properties-list", "property-create",
  "properties-tools", "property-detail", "property-edit", "property-media",
  "property-publishing", "property-promotions", "property-video-social",
  "property-leads", "property-documents", "property-acp", "property-marketing",
  "collaboration",
  "contacts-list", "contact-detail", "contact-create", "requests-list", "request-detail", "leads-list", "contracts-list", "contract-detail", "activities", "calendar", "matching", "notifications", "clipurile-mele", "support",
  "whatsapp", "developments", "floor-planner", "active-matches", "my-habi",
] as const;
export type GuideId = (typeof GUIDE_IDS)[number];

export const implementedGuides: GuideDefinition[] = pageGuides;

/** Replica robotului din colț la prima deschidere a unei pagini și cât rămâne pe ecran. */
export const GUIDE_HINT_TEXT = "Prima dată aici? Îți arăt.";
export const GUIDE_HINT_MS = 8000;
/** Butonul din conversația cu Habi care pornește ghidul paginii. */
export const GUIDE_SHOW_LABEL = "Arată-mi";

/** `:id` și orice segment care începe cu `:` se potrivește cu o valoare oarecare. */
export function guidePathMatches(guidePath: string, pathname: string): boolean {
  const path = pathname.replace(/\/$/, "") || "/";
  const want = guidePath.split("/").filter(Boolean);
  const have = path.split("/").filter(Boolean);
  if (guidePath === "/app/*") return path === "/app" || path.startsWith("/app/");
  if (want.length !== have.length) return false;
  return want.every((segment, i) => segment.startsWith(":") || segment === have[i]);
}

export function guideForPath(pathname: string): GuideDefinition | undefined {
  return implementedGuides.find((g) => !g.context && guidePathMatches(g.path, pathname));
}

/** Toate ghidurile legate de un context, în ordinea în care se propun. */
export function guidesForContext(pathname: string, context: string | null): GuideDefinition[] {
  if (!context) return [];
  return implementedGuides.filter((g) => {
    const contexts = Array.isArray(g.context) ? g.context : g.context ? [g.context] : [];
    return contexts.includes(context) && guidePathMatches(g.path, pathname);
  });
}

/** Pașii vizibili pentru un utilizator: rolul și funcțiile AI decid ce se arată. */
export function stepsForUser(guide: GuideDefinition, role: AppRole, features: AiFeatureMap): TourStep[] {
  return guide.steps.filter((s) => (!s.roles || s.roles.includes(role)) && (!s.feature || features[s.feature]));
}

export function accessibleGuides(guides: GuideDefinition[], role: AppRole, features: AiFeatureMap): GuideDefinition[] {
  return guides.filter((g) => g.roles.includes(role) && (!g.feature || features[g.feature]));
}

/** Ghidul poate fi arătat cu mâna pe pagină (nu este al unei ferestre deschise peste ea). */
export function guideIsShown(guide: GuideDefinition): boolean {
  return guide.inWindow !== true;
}

/**
 * Poate fi pornit acum, de pe pagina dată? Un ghid al unei pagini din meniu se deschide de oriunde; unul legat
 * de o înregistrare (`:id`) sau de o filă, numai de pe pagina lui.
 */
export function guideCanStartFrom(guide: GuideDefinition, pathname: string): boolean {
  if (!guideIsShown(guide)) return false;
  if (guide.path.includes(":") || guide.path.endsWith("*") || guide.context) return guidePathMatches(guide.path, pathname);
  return true;
}

/**
 * Replica „Prima dată aici? Îți arăt.”: o singură dată pe ghid, numai cu ghidurile automate pornite.
 * Pe Acasă apare abia după ce turul cu Habi a fost propus (`tourOffered`), ca să nu vină peste el.
 */
export function guideHintAllowed(input: { guide: GuideDefinition; autoStart: boolean; progress: { guide_id: string }[]; tourOffered: boolean }): boolean {
  const { guide } = input;
  if (!input.autoStart || guide.hint === false || !guideIsShown(guide)) return false;
  if (input.progress.some((row) => row.guide_id === guide.id)) return false;
  if (guide.id === "first-steps" && !input.tourOffered) return false;
  return true;
}

export const GUIDE_CONTEXT_EVENT = "habitoo:guide-context";
/** Paginile anunță contextul (filă deschisă, editare pornită) ca ghidul potrivit să poată fi propus. */
export function announceGuideContext(key: string): void {
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent(GUIDE_CONTEXT_EVENT, { detail: key }));
}
