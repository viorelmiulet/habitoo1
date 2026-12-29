/**
 * „Completează cu AI” lucrează în pași (HA4): faptele din text, faptele din poze, ordinea pozelor (în paralel),
 * apoi unirea în cod și, la final, titlul și descrierea scrise numai din valorile verificate.
 * Modul pur (browser-safe): numele pașilor, mesajele și câmpurile permise pe tip de proprietate.
 */
import { propertyTypeLabels } from "@/lib/labels";

export const AUTOFILL_STEPS = ["text", "photos", "order", "write"] as const;
export type AutofillStepId = (typeof AUTOFILL_STEPS)[number];
export type AutofillStepState = { id: AutofillStepId; status: "ok" | "failed"; message?: string };

export const AUTOFILL_STEP_LABELS: Record<AutofillStepId, string> = {
  text: "Faptele din text",
  photos: "Faptele din poze",
  order: "Ordinea pozelor",
  write: "Titlul și descrierea",
};
export const AUTOFILL_STEP_FAILED: Record<AutofillStepId, string> = {
  text: "Nu am putut citi faptele din text.",
  photos: "Nu am putut analiza pozele.",
  order: "Nu am putut propune ordinea pozelor.",
  write: "Nu am putut scrie titlul și descrierea.",
};
export const AUTOFILL_RETRY_STEP_LABEL = "Reia";
export const AUTOFILL_RETRY_EXPIRED_MESSAGE = "Reluarea nu mai este valabilă. Pornește o completare nouă.";
export const AUTOFILL_UNRESOLVED_LABEL = "Nu reiese din text sau poze";

const COMMON = ["property_type", "transaction", "price", "currency", "city", "district", "address"];
const HOUSE_ONLY = ["category", "has_basement", "has_semi_basement", "has_ground_floor", "has_attic", "has_loft"];
const LAND = [...COMMON, "land_surface", "land_classification", "flood_risk", "utilities", "street_arrangement", "views"];
/** Câmpuri fără sens pe un tip; restul formularului rămâne permis. */
const EXCLUDED: Record<string, readonly string[]> = {
  apartment: [...HOUSE_ONLY, "land_classification", "flood_risk", "land_surface"],
  studio: [...HOUSE_ONLY, "land_classification", "flood_risk", "land_surface"],
  house: ["floor", "floor_label", "land_classification"],
  villa: ["floor", "floor_label", "land_classification"],
  commercial: [...HOUSE_ONLY, "land_classification", "flood_risk", "bedrooms", "pet_friendly", "comfort"],
  office: [...HOUSE_ONLY, "land_classification", "flood_risk", "bedrooms", "pet_friendly", "comfort"],
  industrial: [...HOUSE_ONLY, "land_classification", "bedrooms", "pet_friendly", "comfort"],
};

/** Câmpul are sens pe tipul de proprietate? Tip necunoscut = toate câmpurile. */
export function autofillFieldAllowed(type: unknown, key: string): boolean {
  if (typeof type !== "string" || !(type in propertyTypeLabels)) return true;
  if (type === "land") return LAND.includes(key);
  return !(EXCLUDED[type] ?? []).includes(key);
}

/** De ce un câmp nu se completează pe acest tip, pentru „De verificat”. */
export function autofillTypeReason(type: string, label: string): string {
  if (type === "land") return `Terenul nu are „${label}”.`;
  if (type === "house" || type === "villa") return `La casă nu se completează „${label}” (etajul unui apartament).`;
  return `„${label}” nu se folosește la ${(propertyTypeLabels[type] ?? type).toLowerCase()}.`;
}

/**
 * Obiectele complete din lista „fields” a unui răspuns JSON, chiar dacă răspunsul a fost tăiat la limită:
 * ultimul obiect, neterminat, este lăsat deoparte.
 */
export function salvageFieldObjects(text: string, list: "fields" | "photos" = "fields"): Record<string, unknown>[] {
  const start = text.search(new RegExp(`"${list}"\\s*:\\s*\\[`));
  if (start < 0) return [];
  const out: Record<string, unknown>[] = [];
  let depth = 0, inString = false, escaped = false, from = -1;
  for (let i = text.indexOf("[", start) + 1; i < text.length; i++) {
    const ch = text[i]!;
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === "{") { if (depth === 0) from = i; depth += 1; }
    else if (ch === "}") {
      depth -= 1;
      if (depth === 0 && from >= 0) {
        try {
          const parsed: unknown = JSON.parse(text.slice(from, i + 1));
          if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) out.push(parsed as Record<string, unknown>);
        } catch { /* obiect stricat: se sare */ }
        from = -1;
      }
    } else if (ch === "]" && depth === 0) break;
  }
  return out;
}
