/** Reguli pure pentru „Anunț din poze și voce” în aplicația de telefon (testate fără bază de date). */
import { AUTOFILL_COUNT_FIELDS, isAutofillFieldEmpty } from "@/lib/ai/listing-autofill/empty";
import type { AutofillFormContext } from "@/lib/ai/listing-autofill/autofill.server";
import { HOUSE_LEVELS } from "@/lib/ai/listing-autofill/review";
import { AUTOFILL_FIELDS, AUTOFILL_SOURCE_LABELS, autofillFieldLabel, type AutofillProposal, type AutofillValue } from "@/lib/ai/listing-autofill/schema";
import { propertyTypeLabels } from "@/lib/labels";
import { propertyFormValues } from "@/lib/mobile-property";

/**
 * Câmpuri pe care telefonul doar le arată: tipul, tranzacția, prețul și localizarea au reguli
 * proprii în formular, deci agentul le completează din „Editează detaliile”.
 */
export const AUTOFILL_FORM_ONLY: ReadonlySet<string> = new Set(["property_type", "transaction", "price", "currency", "city", "district", "address"]);

const WHOLE_NUMBERS: ReadonlySet<string> = new Set([...AUTOFILL_COUNT_FIELDS, "floor", "build_year", "renovation_year", "recessed_floors"]);

type Known = NonNullable<AutofillFormContext["known"]>;

function knownValue(value: unknown): Known[string] | undefined {
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") return value;
  if (Array.isArray(value) && value.every((item) => typeof item === "string")) return value as string[];
  return undefined;
}

/** Anunțul salvat, în forma pe care formularul de pe site o trimite modelului drept context. */
export function autofillContextFromRow(row: Record<string, unknown>): AutofillFormContext {
  const form = propertyFormValues(row);
  const known: Known = {};
  for (const key of Object.keys(AUTOFILL_FIELDS)) {
    const value = knownValue(row[key]);
    if (value !== undefined) known[key] = value;
  }
  known["transaction"] = form.forRent && !form.forSale ? "rent" : "sale";
  const price = form.forRent && !form.forSale ? form.rentPrice : form.salePrice;
  if (typeof price === "number") known["price"] = price;
  const str = (key: string) => (typeof row[key] === "string" && row[key].trim() ? row[key].trim() : undefined);
  const num = (key: string) => (typeof row[key] === "number" && Number.isFinite(row[key]) ? row[key] : undefined);
  const location = {
    ...(typeof row["id"] === "string" ? { propertyId: row["id"] } : {}),
    ...(str("address") ? { address: str("address") } : {}),
    ...(str("city") ? { city: str("city") } : {}),
    ...(str("street") ? { street: str("street") } : {}),
    ...(str("street_number") ? { streetNumber: str("street_number") } : {}),
    ...(num("lat") !== undefined ? { lat: num("lat") } : {}),
    ...(num("lng") !== undefined ? { lng: num("lng") } : {}),
    ...(num("locality_siruta_code") !== undefined ? { localitySirutaCode: num("locality_siruta_code") } : {}),
  } as NonNullable<AutofillFormContext["location"]>;
  return { title: str("title") ?? "", description: str("description") ?? "", known, location };
}

/** Valoarea unei propuneri, în cuvinte. */
export function autofillValueText(key: string, value: unknown): string {
  if (typeof value === "boolean") return value ? "Da" : "Nu";
  if (Array.isArray(value)) return value.join(", ");
  if (key === "property_type") return propertyTypeLabels[String(value)] ?? String(value);
  if (key === "transaction") return value === "rent" ? "Închiriere" : "Vânzare";
  return String(value ?? "");
}

/** Propunerea în forma telefonului: câmpuri goale de completat, valori de verificat și texte. */
export function toMobileAutofill(proposal: AutofillProposal, row: Record<string, unknown>, photosUsed: number) {
  return {
    fields: Object.entries(proposal.values).map(([key, value]) => ({
      key,
      label: autofillFieldLabel(key),
      value,
      valueText: autofillValueText(key, value),
      source: AUTOFILL_SOURCE_LABELS[proposal.sources[key] ?? "derived"],
      review: proposal.confidence[key] !== "high",
      formOnly: AUTOFILL_FORM_ONLY.has(key),
    })),
    corrections: (proposal.corrections ?? []).map((item) => ({
      key: item.key,
      label: autofillFieldLabel(item.key),
      currentText: autofillValueText(item.key, row[item.key] ?? item.current),
      value: item.proposed,
      valueText: autofillValueText(item.key, item.proposed),
      reason: item.reason,
      formOnly: AUTOFILL_FORM_ONLY.has(item.key),
    })),
    description: proposal.description,
    photosUsed,
  };
}

function validValue(key: string, value: unknown): AutofillValue | null {
  const def = AUTOFILL_FIELDS[key];
  if (!def) return null;
  if (def.kind === "select") return typeof value === "string" && def.options?.includes(value) ? value : null;
  if (def.kind === "multi") {
    if (!Array.isArray(value)) return null;
    const kept = [...new Set(value.filter((item): item is string => typeof item === "string" && Boolean(def.options?.includes(item))))];
    return kept.length > 0 && kept.length === value.length ? kept : null;
  }
  if (def.kind === "number") {
    if (typeof value !== "number" || !Number.isFinite(value) || value < (key === "floor" ? -5 : 0) || value >= 100_000_000) return null;
    return WHOLE_NUMBERS.has(key) && !Number.isInteger(value) ? null : value;
  }
  if (def.kind === "boolean") return typeof value === "boolean" ? value : null;
  return null;
}

/**
 * Ce se scrie în anunț din valorile bifate de agent. Fiecare valoare este verificată din nou după
 * nomenclator; un câmp completat între timp rămâne neatins, în afară de cele confirmate explicit
 * ca înlocuiri (`overrides`).
 */
export function autofillPatch(row: Record<string, unknown>, values: Record<string, unknown>, overrides: readonly string[]) {
  const patch: Record<string, AutofillValue> = {};
  const refused: string[] = [];
  const house = ["house", "villa"].includes(String(row["property_type"]));
  for (const [key, raw] of Object.entries(values)) {
    const value = AUTOFILL_FORM_ONLY.has(key) ? null : validValue(key, raw);
    const houseOnly = key === "category" || key in HOUSE_LEVELS;
    if (value === null || (houseOnly && !house) || (!isAutofillFieldEmpty(row, key) && !overrides.includes(key))) {
      refused.push(autofillFieldLabel(key));
      continue;
    }
    patch[key] = value;
  }
  return { patch, refused };
}
