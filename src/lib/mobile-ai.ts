/** Reguli pure pentru funcțiile AI din aplicația de telefon (testate fără bază de date). */
import { LEAD_INTENT_LABELS, type LeadIntent } from "@/lib/ai/lead-assist/schema";
import { DESCRIPTION_KEYS, descriptionFieldOptions, type DescriptionInput } from "@/lib/ai/description/schema";
import { propertyFormValues } from "@/lib/mobile-property";

/** Pozele trimise modelului de pe telefon: serverul le citește și le micșorează, deci mai puține decât pe site. */
export const MOBILE_DESCRIPTION_PHOTOS = 10;

/**
 * Valorile anunțului salvat, cu aceleași chei ca formularul de pe site. Descrierea existentă,
 * notițele interne și proprietarul nu ajung niciodată la model.
 */
export function descriptionValuesFromRow(row: Record<string, unknown>): Record<string, unknown> {
  const form = propertyFormValues(row);
  const values: Record<string, unknown> = {};
  for (const key of DESCRIPTION_KEYS) if (row[key] != null) values[key] = row[key];
  delete values["description"];
  return {
    ...values,
    title: form.title,
    transaction_kind: form.forSale && form.forRent ? "sale_and_rent" : form.forSale ? "sale" : form.forRent ? "rent" : "",
    sale_price: form.forSale ? form.salePrice : null,
    sale_currency: form.saleCurrency,
    rent_price: form.forRent ? form.rentPrice : null,
    rent_currency: form.rentCurrency,
  };
}

/** Câmpurile bifate implicit pe site; prețul și adresa exactă intră doar la cererea agentului. */
export function descriptionSelection(values: Record<string, unknown>, choice: { withPrice: boolean; withAddress: boolean }): Pick<DescriptionInput, "fields" | "selected"> {
  const options = descriptionFieldOptions(values).filter(
    (option) => option.checked || (choice.withAddress && option.key === "address") || (choice.withPrice && (option.key === "sale_price" || option.key === "rent_price")),
  );
  const fields = Object.fromEntries(options.map((option) => [option.key, option.value])) as DescriptionInput["fields"];
  for (const [price, currency] of [["sale_price", "sale_currency"], ["rent_price", "rent_currency"]] as const) {
    if (price in fields && typeof values[currency] === "string") fields[currency] = values[currency];
  }
  return { fields, selected: options.map((option) => option.key) };
}

/** Titlul și descrierea salvate din telefon: titlul rămâne obligatoriu, ca în formular. */
export function textSaveProblem(title: string): string | null {
  return title.trim() ? null : "Titlul este obligatoriu.";
}

/** Verificarea anunțului, în forma telefonului: nota și problemele, fără detaliile formularului de pe site. */
export function toMobileCheck(row: { score: number; issues: { severity: "required" | "recommended" | "optional"; message: string; field: string }[] }) {
  return { score: row.score, issues: row.issues.map((issue) => ({ severity: issue.severity, message: issue.message, field: issue.field })) };
}

type InsightRow = {
  id: string;
  updated_at: string | null;
  intent: string | null;
  score: number | null;
  score_reason: string | null;
  draft: string | null;
  request_id: string | null;
  request_created: boolean;
  changes_applied_at: string | null;
  proposed_changes: unknown;
};

/** Ultima analiză a unui lead. Se arată doar propunerile neconfirmate care au un fragment din conversație drept dovadă. */
export function toMobileLeadInsight(row: InsightRow) {
  const stored = Array.isArray(row.proposed_changes) ? (row.proposed_changes as { field?: unknown; text?: unknown; evidence?: unknown }[]) : [];
  const changes = row.changes_applied_at
    ? []
    : stored.flatMap((change) =>
        typeof change?.field === "string" && typeof change.text === "string" && typeof change.evidence === "string" && change.evidence.trim()
          ? [{ field: change.field, text: change.text, evidence: change.evidence }]
          : [],
      );
  const analyzed = row.updated_at ? new Date(row.updated_at) : null;
  return {
    id: row.id,
    analyzedAt: analyzed && !Number.isNaN(analyzed.getTime()) ? analyzed.toISOString() : null,
    intent: row.intent && row.intent !== "other" && row.intent in LEAD_INTENT_LABELS ? LEAD_INTENT_LABELS[row.intent as LeadIntent] : null,
    score: row.score,
    scoreReason: row.score_reason,
    draft: row.draft?.trim() ? row.draft : null,
    hasRequest: row.request_id !== null,
    requestConfirmed: row.request_created,
    changes,
  };
}

/**
 * Ce lipsește ca propunerile bifate să poată deveni cerere, cu aceleași condiții ca butonul de pe site:
 * o cerere nouă are nevoie de tip, iar un buget de monedă. Se pot confirma doar propunerile stocate.
 */
export function leadRequestProblem(selected: string[], insight: { hasRequest: boolean; changes: { field: string }[] }): string | null {
  if (selected.length === 0) return "Bifează cel puțin o propunere.";
  const offered = new Set(insight.changes.map((change) => change.field));
  if (selected.some((field) => !offered.has(field))) return "Propunerile s-au schimbat. Reîncarcă analiza și încearcă din nou.";
  if (!insight.hasRequest && !selected.includes("kind")) return "O cerere nouă are nevoie de tip: bifează dacă clientul cumpără sau închiriază.";
  if ((selected.includes("budget_min") || selected.includes("budget_max")) && !selected.includes("currency")) return "Bugetul are nevoie de monedă: bifează și moneda.";
  return null;
}
