/** Browser-safe evidence guards; corrections never enter the automatic draft. */
import { extractStatedFacts, normalizeFactsText, plainRo, textDeniesOption } from "./facts";
import { houseTypeOptions } from "@/lib/property-taxonomy";
import type { AutofillSource, AutofillValue } from "./schema";

export const HOUSE_LEVELS: Record<string, string> = {
  has_basement: "subsol", has_semi_basement: "demisol", has_ground_floor: "parter", has_attic: "mansarda",
};
const HOUSE_LEVEL_NOTATION: Record<string, RegExp> = {
  has_basement: /\bs\s*\+\s*(?:d\s*\+\s*)?p\b/, has_semi_basement: /\bd\s*\+\s*p\b/, has_ground_floor: /\bp\s*\+\s*(?:\d|m\b)/, has_attic: /\+\s*m\b/,
};
function explicitlyNegated(text: string, phrase: string): boolean {
  const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`\\b(?:nu|fara)\\b[^,.;:\\n]{0,50}\\b${escaped}\\b`).test(plainRo(text));
}
export function newFieldEvidence(key: string, value: AutofillValue, text: string, type: unknown): boolean {
  const t = normalizeFactsText(text);
  if (key === "category") return ["house", "villa"].includes(String(type)) && typeof value === "string" && houseTypeOptions.some(v => v === value) && plainRo(text).includes(plainRo(value)) && !textDeniesOption(text, value) && !explicitlyNegated(text, plainRo(value));
  const level = HOUSE_LEVELS[key];
  if (level) {
    if (!["house", "villa"].includes(String(type))) return false;
    // Regimul de înălțime scris prescurtat: „S+P+1”, „D+P”, „P+1+M”.
    if (value !== false && HOUSE_LEVEL_NOTATION[key]?.test(t) && !textDeniesOption(text, level)) return true;
    return new RegExp(`\\b${level}\\b`).test(t) && (value === false ? textDeniesOption(text, level) : !textDeniesOption(text, level));
  }
  if (key === "recessed_floors") return typeof value === "number" && new RegExp(`\\b${value}\\s*(?:etaje?\\s*retrase?|niveluri?\\s*retrase?)\\b`).test(t) && !explicitlyNegated(text, String(value));
  if (key === "land_classification") return type === "land" && typeof value === "string" && new RegExp(`\\b${value}\\b`).test(t) && !textDeniesOption(text, value) && !explicitlyNegated(text, value);
  if (key === "flood_risk") {
    const negative = /\b(?:fara risc de inundati\w*|nu (?:exista|prezinta|are) risc de inundati\w*|nu (?:este|e) (?:in )?zona (?:cu risc de inundati\w*|inundabila)|neinundabil\w*)\b/.test(t);
    return value === false ? negative : !negative && /\b(?:risc de inundati\w*|zona inundabila)\b/.test(t);
  }
  return true;
}

/** `current: null` = câmpul este gol, iar valoarea nu a fost propusă din cauza unei nepotriviri de logică. */
export type AutofillCorrection = { key: string; current: AutofillValue | null; proposed: AutofillValue; source: AutofillSource; reason: string };
export type AutofillPortalTarget = { portalId: string; portalName: string; key: string; label: string; reason: string };
export function needsAutofillDescriptionSuggestion(description: string | undefined): boolean {
  return (description?.trim().length ?? 0) < 300;
}

export function correctionTextEvidence(key: string, value: AutofillValue, text: string, evidence: string): boolean {
  const facts = extractStatedFacts(text) as Record<string, unknown>;
  if (facts[key] !== undefined) return facts[key] === value;
  if (!evidence.trim() || !plainRo(text).includes(plainRo(evidence))) return false;
  const e = normalizeFactsText(evidence);
  if (typeof value === "number") {
    if (key === "price") return new RegExp(`\\b${value}\\s*(?:euro|eur|lei|ron)\\b`).test(e);
    // Other numeric corrections need a field-specific explicit fact, not an unrelated number.
    return false;
  }
  if (typeof value === "string") return plainRo(evidence).includes(plainRo(value)) && !textDeniesOption(evidence, value);
  if (Array.isArray(value)) return value.length > 0 && value.every(v => plainRo(evidence).includes(plainRo(v)) && !textDeniesOption(evidence, v));
  return false;
}

/** Inputs are the existing matrix's validatePortalRequirements/mapperReasons reports. */
export function portalAutofillTargets(cells: readonly { portalId: string; portalName: string; selected: boolean; missingRequirements: string[] }[], labels: Record<string, string>): AutofillPortalTarget[] {
  const aliases: [RegExp, string][] = [
    [/tip(?:ul)? (?:casei|casa)|subtipul casei/, "category"],
    [/suprafata (?:utila|apartamentului)/, "usable_surface"], [/suprafata teren/, "land_surface"],
    [/suprafata construita/, "built_surface"], [/an(?:ul)? construct/, "build_year"],
    [/numar(?:ul)? (?:de )?camere/, "rooms"], [/numar(?:ul)? (?:de )?dormitoare/, "bedrooms"],
    [/etaj/, "floor_label"], [/compartiment/, "layout"],
  ];
  return cells.filter(c => c.selected).flatMap(c => c.missingRequirements.map(reason => {
    const t = plainRo(reason);
    const key = aliases.find(([re]) => re.test(t))?.[1] ?? Object.entries(labels).find(([, label]) => t.includes(plainRo(label)))?.[0] ?? "";
    return { portalId: c.portalId, portalName: c.portalName, key, label: key ? labels[key] ?? reason : reason, reason };
  }));
}