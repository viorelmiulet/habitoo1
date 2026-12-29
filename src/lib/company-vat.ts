/**
 * TV2: starea de plătitor de TVA a firmei și forma în care se arată sau se tipărește CUI-ul. Singurul loc din cod
 * care adaugă „RO”: CUI-ul rămâne salvat cum este, iar prefixul se pune numai la afișare și tipărire. Modul pur.
 */

/** `true` plătitor, `false` neplătitor, `null` necunoscut (neverificat încă la ANAF). */
export type VatPayer = boolean | null;

/** Numai cifrele CUI-ului: fără „RO”, spații, puncte sau cratime. */
export function cuiDigits(cui: string | null | undefined): string {
  return String(cui ?? "").toUpperCase().replace(/[\s.-]/g, "").replace(/^RO/, "");
}

/**
 * CUI-ul așa cum se tipărește: cu „RO” la firma plătitoare de TVA (o singură dată, și dacă valoarea îl are deja),
 * fără „RO” la cea neplătitoare, iar la „necunoscut” exact cum este salvat. Gol rămâne `null`.
 */
export function printedCui(cui: string | null | undefined, vatPayer: VatPayer | undefined): string | null {
  const raw = String(cui ?? "").trim();
  if (!raw) return null;
  if (vatPayer !== true && vatPayer !== false) return raw;
  const digits = cuiDigits(raw);
  if (!/^\d+$/.test(digits)) return raw;
  return vatPayer ? `RO${digits}` : digits;
}

/** CUI-ul agenției în forma tipărită, din rândul ei. */
export function orgPrintedCui(org: { cui?: string | null; company_vat_payer?: boolean | null } | null | undefined): string | null {
  return printedCui(org?.cui, org?.company_vat_payer ?? null);
}

/** „RO123” și „123” sunt același CUI. Două valori goale nu sunt un CUI. */
export function sameCui(a: string | number | null | undefined, b: string | number | null | undefined): boolean {
  const left = cuiDigits(a === null || a === undefined ? "" : String(a));
  return left !== "" && left === cuiDigits(b === null || b === undefined ? "" : String(b));
}

export const VAT_PAYER_LABEL = "Plătitor de TVA";
/** TV3: un singur câmp pentru codul firmei, în locul lui „CUI” și „Cod TVA”. */
export const CIF_LABEL = "CIF";

export function vatPayerText(vatPayer: VatPayer | undefined): "Da" | "Nu" | "Neverificat" {
  return vatPayer === true ? "Da" : vatPayer === false ? "Nu" : "Neverificat";
}

export const VAT_CHANGE_TEXT = {
  became: "Firma a devenit plătitoare de TVA",
  ceased: "Firma nu mai este plătitoare de TVA",
} as const;

/** Textul schimbării; `null` când starea este aceeași sau când una dintre ele nu este cunoscută (prima completare). */
export function vatChangeText(before: VatPayer | undefined, after: VatPayer | undefined): string | null {
  if (typeof before !== "boolean" || typeof after !== "boolean" || before === after) return null;
  return after ? VAT_CHANGE_TEXT.became : VAT_CHANGE_TEXT.ceased;
}

/** Rândul „Plătitor de TVA” din fișa firmei. Codul cu „RO” nu mai are rând separat: este chiar CIF-ul. */
export function vatLines(org: { cui?: string | null; company_vat_payer?: boolean | null } | null | undefined): { label: string; value: string }[] {
  return [{ label: VAT_PAYER_LABEL, value: vatPayerText(org?.company_vat_payer ?? null) }];
}

/** Rândurile firmei arătate peste tot la fel: „CIF” (cu „RO” la plătitoare) și „Plătitor de TVA”. */
export function companyIdLines(org: { cui?: string | null; company_vat_payer?: boolean | null } | null | undefined): { label: string; value: string }[] {
  const cif = orgPrintedCui(org);
  return [...(cif ? [{ label: CIF_LABEL, value: cif }] : []), ...vatLines(org)];
}
