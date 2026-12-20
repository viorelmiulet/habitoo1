// AI on a listing's texts: the choices offered and the words shown around credits.
import type { AnalyzeMobileCallNoteOutput, GetMobileAiOverviewOutput, GetMobileLeadAiOutput, GetMobileListingCheckOutput, ProposeMobileAutofillOutput, ProposeMobilePropertyDescriptionOutput, SuggestMobileListingOutput } from "./api.gen";

export type AiOverview = GetMobileAiOverviewOutput;
export type Proposal = ProposeMobilePropertyDescriptionOutput;
export type Tone = "professional" | "warm" | "premium";
export type Length = "short" | "medium" | "long";
export type DescriptionChoice = { tone: Tone; length: Length; withPrice: boolean; withAddress: boolean; withPhotos: boolean };

export const TONES: { value: Tone; label: string }[] = [
  { value: "professional", label: "Profesional" },
  { value: "warm", label: "Cald" },
  { value: "premium", label: "Premium" },
];

export const LENGTHS: { value: Length; label: string }[] = [
  { value: "short", label: "Scurtă" },
  { value: "medium", label: "Medie" },
  { value: "long", label: "Lungă" },
];

export const DEFAULT_CHOICE: DescriptionChoice = { tone: "professional", length: "medium", withPrice: false, withAddress: false, withPhotos: true };

const MONTHS = ["ianuarie", "februarie", "martie", "aprilie", "mai", "iunie", "iulie", "august", "septembrie", "octombrie", "noiembrie", "decembrie"];

/** „de” between a number and its noun when the last two digits are 00 or 20–99, as everywhere in Habitoo. */
export function creditsWord(n: number): string {
  if (n === 1) return "1 credit";
  const last = n % 100;
  return `${n} ${n !== 0 && (last === 0 || last >= 20) ? "de " : ""}credite`;
}

/** „120 din 300 de credite AI folosite. Se resetează pe 1 ianuarie.” */
export function creditsLine(overview: Pick<AiOverview, "used" | "limit" | "resetOn">): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(overview.resetOn ?? "");
  const month = match ? MONTHS[Number(match[2]) - 1] : undefined;
  const reset = match && month ? ` Se resetează pe ${Number(match[3])} ${month}.` : "";
  return `${overview.used} din ${creditsWord(overview.limit)} AI folosite.${reset}`;
}

/** Replace both texts, or keep the title already written and add the description under the old one. Same as on the site. */
export function applyProposal(current: { title: string; description: string }, proposed: Pick<Proposal, "title" | "description">, mode: "replace" | "append") {
  return mode === "replace"
    ? { title: proposed.title, description: proposed.description }
    : { title: current.title || proposed.title, description: [current.description.trimEnd(), proposed.description].filter(Boolean).join("\n\n") };
}

/** The listing check: a score out of 100 and what to fix, by the site's fixed rules. */
export type ListingCheck = GetMobileListingCheckOutput;
export type CheckIssue = ListingCheck["issues"][number];
export type Suggestions = SuggestMobileListingOutput;
export type LeadAi = GetMobileLeadAiOutput;
export type LeadInsight = NonNullable<LeadAi["insight"]>;

const SEVERITIES: { key: CheckIssue["severity"]; label: string }[] = [
  { key: "required", label: "Obligatoriu" },
  { key: "recommended", label: "Recomandat" },
  { key: "optional", label: "Opțional" },
  // A kind of issue this copy of the app does not know yet is still listed.
  { key: "__unknown__", label: "Altele" },
];

/** Issues under the site's three headings, most serious first; empty headings are left out. */
export function issueGroups(issues: readonly CheckIssue[]): { label: string; issues: CheckIssue[] }[] {
  return SEVERITIES.map(({ key, label }) => ({ label, issues: issues.filter((issue) => issue.severity === key) })).filter((group) => group.issues.length > 0);
}

/** Same thresholds as the site: 80 and up is good, under 50 needs work. */
export function scoreTone(score: number): "good" | "fair" | "poor" {
  return score >= 80 ? "good" : score >= 50 ? "fair" : "poor";
}

export function hasSuggestions(s: Suggestions): boolean {
  return Boolean(s.title || s.description || s.fields.length || s.questions.length || s.price);
}

/**
 * What is missing before the ticked proposals can become a request, as on the site: a new request needs its kind,
 * and a budget needs its currency. The server checks the same.
 */
export function leadRequestProblem(selected: readonly string[], insight: Pick<LeadInsight, "hasRequest">): string | null {
  if (selected.length === 0) return "Bifează ce vrei să salvezi în cerere.";
  if (!insight.hasRequest && !selected.includes("kind")) return "O cerere nouă are nevoie de tip: bifează dacă clientul cumpără sau închiriază.";
  if ((selected.includes("budget_min") || selected.includes("budget_max")) && !selected.includes("currency")) return "Bugetul are nevoie de monedă: bifează și moneda.";
  return null;
}

export function toggled(selected: readonly string[], field: string, on: boolean): string[] {
  return on ? [...selected.filter((f) => f !== field), field] : selected.filter((f) => f !== field);
}

type HandedTexts = { title?: string; description?: string };
let handed: { id: string; texts: HandedTexts } | null = null;

/** A suggested text on its way to the "Titlu și descriere" form of one listing. It is only placed in the form, never saved. */
export function handTexts(id: string, texts: HandedTexts): void {
  handed = { id, texts };
}

/** The text waiting for this listing's form, once. */
export function takeTexts(id: string): HandedTexts | null {
  if (handed?.id !== id) return null;
  const { texts } = handed;
  handed = null;
  return texts;
}

/** „Anunț din poze și voce”: proposals for the listing's empty fields, from its photos and the agent's words. */
export type Autofill = ProposeMobileAutofillOutput;

/** Ticked from the start: what the agent said outright. What Habi only read from photos or deduced waits for a tick. */
export function autofillDefaults(proposal: Pick<Autofill, "fields">): string[] {
  return proposal.fields.filter((field) => !field.formOnly && !field.review).map((field) => field.key);
}

/** The ticked values as the save sends them; a ticked difference from what is saved is named as a replacement. */
export function autofillChoice(proposal: Pick<Autofill, "fields" | "corrections">, selected: readonly string[]) {
  const values: Record<string, Autofill["fields"][number]["value"]> = {};
  const overrides: string[] = [];
  for (const field of proposal.fields) if (!field.formOnly && selected.includes(field.key)) values[field.key] = field.value;
  for (const item of proposal.corrections) {
    if (item.formOnly || !selected.includes(item.key)) continue;
    values[item.key] = item.value;
    overrides.push(item.key);
  }
  return { values, overrides };
}

/** A call note: the activity, the next step and the request found in what the agent wrote. */
export type CallNote = AnalyzeMobileCallNoteOutput;

export const CALL_NOTE_MIN = 10;

/** The ticked proposals of a call note as the confirmation sends them. */
export function callRequestValues(note: Pick<CallNote, "changes">, selected: readonly string[]) {
  return Object.fromEntries(note.changes.filter((change) => selected.includes(change.field)).map((change) => [change.field, change.value]));
}
