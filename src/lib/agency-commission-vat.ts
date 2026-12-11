/** Agency-wide choice; null is deliberately unspecified, without a backfill. */
export const COMMISSION_VAT_OPTIONS = [
  { value: "unspecified", label: "Nespecificat" },
  { value: "plus_vat", label: "Plus TVA" },
  { value: "no_vat", label: "Fără TVA" },
] as const;

export type CommissionVatChoice = (typeof COMMISSION_VAT_OPTIONS)[number]["value"];

export function commissionVatChoice(value: string | null | undefined): CommissionVatChoice {
  return value === "plus_vat" || value === "no_vat" ? value : "unspecified";
}

export function commissionVatPatch(value: string): { commission_vat: "plus_vat" | "no_vat" | null } {
  if (value === "unspecified") return { commission_vat: null };
  if (value === "plus_vat" || value === "no_vat") return { commission_vat: value };
  throw new Error("Alege o variantă validă pentru TVA la comision.");
}