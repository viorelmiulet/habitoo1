// AI on a listing's texts: the choices offered and the words shown around credits.
import type { GetMobileAiOverviewOutput, ProposeMobilePropertyDescriptionOutput } from "./api.gen";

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
