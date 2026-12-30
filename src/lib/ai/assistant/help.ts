/**
 * Cunoștințele lui Habi despre folosirea Habitoo: ghidurile interactive existente în proiect (aceleași texte pe care
 * le vede utilizatorul în „Ghid”), filtrate după rol și funcțiile agenției. Modul pur. Ce nu este aici, Habi nu știe.
 */
import type { AiFeatureMap } from "@/lib/ai/features/keys";
import type { AiRole } from "@/lib/ai/gateway/types";
import { accessibleGuides, implementedGuides, stepsForUser, type GuideDefinition } from "@/lib/onboarding-tour";

export type HelpGuide = { id: string; title: string; group: string; path: string; steps: { title: string; text: string }[] };

/** Tipul sursei cu care un ghid ajunge în conversație. */
export const HELP_SOURCE_TYPE = "guide" as const;
/** Ghidurile din care s-a răspuns, ca surse ale mesajului. */
export function helpSources(guides: HelpGuide[]): { type: typeof HELP_SOURCE_TYPE; id: string; label: string }[] {
  return guides.map((guide) => ({ type: HELP_SOURCE_TYPE, id: guide.id, label: guide.title }));
}
/** Ghidurile unui mesaj primit, pentru butonul „Arată-mi”. */
export function guidesOfMessage(sources: readonly { type: string; id: string; label: string }[] | undefined): { id: string; label: string }[] {
  return (sources ?? []).filter((source) => source.type === HELP_SOURCE_TYPE && source.id !== "").map((source) => ({ id: source.id, label: source.label }));
}

const APP_ROLE = { agent: "agent", admin: "agency_admin", superadmin: "superadmin" } as const;

/** Litere mici, fără diacritice și fără semne: „Brașov” și „brasov” devin același text. */
export function foldText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Ghidurile pe care utilizatorul le poate deschide și el, cu pașii vizibili pentru rolul lui. */
export function helpIndexFor(role: AiRole, features: AiFeatureMap, guides: GuideDefinition[] = implementedGuides): HelpGuide[] {
  const appRole = APP_ROLE[role];
  return accessibleGuides(guides, appRole, features)
    .map((guide) => ({
      id: guide.id,
      title: guide.title,
      group: guide.group,
      path: guide.path,
      steps: stepsForUser(guide, appRole, features).map((step) => ({ title: step.title, text: step.text })),
    }))
    .filter((guide) => guide.steps.length > 0);
}

/** Cuvinte fără valoare de căutare în întrebările „cum fac…”. */
const STOP = new Set(["cum", "fac", "pot", "sa", "se", "un", "o", "pe", "la", "de", "din", "in", "si", "unde", "ce", "este", "e", "imi", "mi", "a", "al", "cu", "pentru", "care", "habitoo", "vreau", "trebuie"]);

/** Primele ghiduri potrivite întrebării, după cuvintele comune; titlul contează mai mult decât pașii. */
export function searchHelp(guides: HelpGuide[], topic: string, max = 3): HelpGuide[] {
  const words = [...new Set(foldText(topic).split(" ").filter((word) => word.length > 2 && !STOP.has(word)))];
  if (words.length === 0) return [];
  // Rădăcina cuvântului: „proprietatea”, „proprietăți” și „proprietate” se găsesc una pe alta.
  const stems = words.map((word) => (word.length > 5 ? word.slice(0, Math.max(5, word.length - 2)) : word));
  return guides
    .map((guide) => {
      const head = foldText(`${guide.title} ${guide.group}`);
      const body = foldText(guide.steps.map((step) => `${step.title} ${step.text}`).join(" "));
      const score = stems.reduce((sum, stem) => sum + (head.includes(stem) ? 3 : 0) + (body.includes(stem) ? 1 : 0), 0);
      return { guide, score };
    })
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, max)
    .map((item) => item.guide);
}

/** Lista scurtă din instrucțiuni: ce ghiduri există, pe secțiuni. Detaliile vin din instrumentul de ajutor. */
export function helpTopics(guides: HelpGuide[]): string[] {
  const groups = new Map<string, string[]>();
  for (const guide of guides) {
    const list = groups.get(guide.group) ?? [];
    if (!list.includes(guide.title)) list.push(guide.title);
    groups.set(guide.group, list);
  }
  return [...groups.entries()].map(([group, titles]) => `${group}: ${titles.join("; ")}`);
}
