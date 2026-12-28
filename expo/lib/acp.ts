// „ACP” (analiza comparativă de piață) on the phone: shapes from the generated contract and the few rules the screens
// need. Every value, price, score and sentence comes written by the CRM; nothing here computes a price or a score.
import type {
  GetMobileAcpFormOutput,
  GetMobileAcpOutput,
  ListMobileAcpOutput,
  ListMobileAcpReportsOutput,
  ListMobileAcpVersionsOutput,
} from "./api.gen";
import type { OwnerProblem } from "./owner-listings";
import { PROBLEM_TEXTS, type ProblemKind } from "./problems";

export type AcpPage = ListMobileAcpOutput;
export type AcpSummary = AcpPage["analyses"][number];
export type AcpForm = GetMobileAcpFormOutput;
export type AcpProperty = AcpForm["properties"][number];
export type AcpDetail = GetMobileAcpOutput;
export type AcpComparable = AcpDetail["comparables"][number];
export type AcpVersions = ListMobileAcpVersionsOutput;
export type AcpReports = ListMobileAcpReportsOutput;
export type AcpReport = AcpReports["reports"][number];
export type AcpOverride = "include" | "exclude" | "auto";

export const ACP_TITLE = "ACP";
export const ACP_LIST_TITLE = "Analize salvate";
export const ACP_NEW = "Analiză nouă";
export const ACP_CREATE = "Analizează piața";
export const ACP_CREATING = "Se creează…";
export const ACP_RERUNNING = "Se recalculează…";
export const ACP_REVIEWING = "Se verifică…";
export const ACP_GENERATING = "Se generează…";
export const ACP_VERSIONS = "Versiuni";
export const ACP_REPORT = "Raport";
export const ACP_OPEN = "Deschide";
export const ACP_SHARE = "Distribuie";
export const ACP_EMPTY_TITLE = "Nicio analiză încă";
export const ACP_EMPTY_NOTE = "Creează prima analiză comparativă pentru a estima valoarea unei proprietăți pe baza pieței.";
export const ACP_PROPERTY_NOTE = "Analiza pornește de la o proprietate din portofoliu, ca pe site. Datele ei se salvează ca snapshot în analiză.";
export const ACP_DETAILS = "Detalii scor și ajustări";

/** What the list asks the server for; an empty search is left out. */
export function acpListInput(q: string, offset: number, propertyId?: string | null): { q?: string; offset?: number; propertyId?: string } {
  const term = q.trim().slice(0, 100);
  return { ...(term ? { q: term } : {}), ...(offset > 0 ? { offset } : {}), ...(propertyId ? { propertyId } : {}) };
}

export function acpTotal(total: number): string {
  if (total === 0) return "Nicio analiză";
  if (total === 1) return "1 analiză";
  return `${total} ${total % 100 === 0 || total % 100 >= 20 ? "de analize" : "analize"}`;
}

/** The pill colours the app has; the site's „warning” is the app's brass. An unknown tone stays neutral. */
export function acpTone(tone: string): string {
  if (tone === "warning") return "primary";
  return tone === "success" || tone === "info" || tone === "danger" ? tone : "neutral";
}

/** The override a comparable's button asks for; a value a newer server may add is never sent. */
export function acpOverride(value: string): AcpOverride | null {
  return value === "include" || value === "exclude" || value === "auto" ? value : null;
}

/** The sources as ticked on the form: all of them travel, ticked or not, as the site sends them. */
export function acpSourcesInput(sources: readonly { key: string }[], off: ReadonlySet<string>): Record<string, boolean> {
  return Object.fromEntries(sources.map((source) => [source.key, !off.has(source.key)]));
}

export function toggleAcpSource(off: ReadonlySet<string>, key: string): Set<string> {
  const next = new Set(off);
  if (next.has(key)) next.delete(key);
  else next.add(key);
  return next;
}

/** „Verificare AI · 2 credite”: the cost is said on the button, before the tap. */
export function acpReviewLabel(review: { label: string; cost: number }, busy: boolean): string {
  if (busy) return ACP_REVIEWING;
  return `${review.label} · ${review.cost} ${review.cost === 1 ? "credit" : "credite"}`;
}

/** The reports of the version chosen, and how many the other versions hold. */
export function acpReportsOf(reports: readonly AcpReport[], versionId: string): { mine: AcpReport[]; others: number } {
  const mine = reports.filter((report) => report.analysisId === versionId);
  return { mine, others: reports.length - mine.length };
}

export function acpOtherReportsLine(others: number): string | null {
  if (others <= 0) return null;
  return others === 1
    ? "Alte versiuni ale acestei analize au 1 raport generat; schimbă versiunea pentru a-l deschide."
    : `Alte versiuni ale acestei analize au ${others} rapoarte generate; schimbă versiunea pentru a le deschide.`;
}

export const acpShareText = (title: string, url: string): string => `${title}\n${url}`;

/** One request at a time: a second tap while the first is on its way does nothing. */
export function acpLock(): { take: () => boolean; free: () => void } {
  let held = false;
  return {
    take: () => {
      if (held) return false;
      held = true;
      return true;
    },
    free: () => {
      held = false;
    },
  };
}

export function acpProblem(kind: ProblemKind, what: "list" | "analysis" | "form" | "versions" | "reports", sentence?: string | null): OwnerProblem {
  const said = sentence?.trim();
  if (kind === "offline") return { kind: "offline", title: "Fără internet", message: "Verifică conexiunea și încearcă din nou.", retry: true };
  if (kind === "session") return { kind: "session", title: "Sesiunea a expirat", message: "Ieși din cont și intră din nou.", retry: false };
  if (kind === "access") return { kind: "access", title: "Nu ai acces", message: said || "Contul agenției nu are acces la ACP.", retry: false };
  if (kind === "preview") return { kind: "preview", title: "Indisponibil în previzualizare", message: PROBLEM_TEXTS.preview, retry: false };
  if (kind === "missing") return { kind: "gone", title: "Analiza nu mai există", message: said || "A fost ștearsă sau aparține altei agenții.", retry: false };
  const names = { list: "Analizele nu au putut fi încărcate", analysis: "Analiza nu a putut fi încărcată", form: "Proprietățile nu au putut fi încărcate", versions: "Versiunile nu au putut fi încărcate", reports: "Rapoartele nu au putut fi încărcate" };
  return { kind: "server", title: names[what], message: said || "Încearcă din nou peste câteva momente.", retry: true };
}
