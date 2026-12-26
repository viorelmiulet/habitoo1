/**
 * HS2a — comisionul efectiv al unui anunț pe o tranzacție. Singura regulă, folosită peste tot:
 * comisionul de pe anunț, dacă e completat; altfel comisionul implicit al agenției pentru acea tranzacție; altfel lipsă.
 * Textul e liber („2%”, „50% din chirie”, „0” = fără comision); doar spațiile de la capete se ignoră.
 * Nu are legătură cu comisionul de colaborare.
 */
export type CommissionTransaction = "sale" | "rent";
export type CommissionProperty = { commission?: string | null };
export type AgencyCommissionDefaults = { default_commission_sale?: string | null; default_commission_rent?: string | null };
export type EffectiveCommission = { value: string; source: "property" | "agency" };

export const AGENCY_COMMISSION_MAX_LENGTH = 120;
const filled = (value: string | null | undefined) => { const text = (value ?? "").trim(); return text === "" ? null : text; };

export function agencyDefaultCommission(agency: AgencyCommissionDefaults | null | undefined, transaction: CommissionTransaction): string | null {
  return filled(transaction === "sale" ? agency?.default_commission_sale : agency?.default_commission_rent);
}

export function effectiveCommission(property: CommissionProperty, agency: AgencyCommissionDefaults | null | undefined, transaction: CommissionTransaction): EffectiveCommission | null {
  const own = filled(property.commission);
  if (own !== null) return { value: own, source: "property" };
  const fallback = agencyDefaultCommission(agency, transaction);
  return fallback !== null ? { value: fallback, source: "agency" } : null;
}

/** Ce se salvează din formularul agenției: text curățat, gol = fără implicit. */
export function agencyCommissionDefaultsPatch(form: { default_commission_sale: string; default_commission_rent: string }): Required<AgencyCommissionDefaults> {
  for (const [label, value] of [["Comision implicit la vânzare", form.default_commission_sale], ["Comision implicit la închiriere", form.default_commission_rent]] as const) {
    if (value.trim().length > AGENCY_COMMISSION_MAX_LENGTH) throw new Error(`${label}: cel mult ${AGENCY_COMMISSION_MAX_LENGTH} de caractere.`);
  }
  return { default_commission_sale: filled(form.default_commission_sale), default_commission_rent: filled(form.default_commission_rent) };
}

const NO_DEFAULT = "Agenția nu are comision implicit";
const USES_DEFAULT = "Se folosește comisionul implicit al agenției";

/**
 * Textul de sub câmpul de comision gol al unui anunț: ce se va folosi pentru tranzacțiile lui.
 * `null` când anunțul are comision propriu. Fără tranzacție aleasă se arată ambele implicite.
 */
export function commissionFallbackHint(property: CommissionProperty & { forSale?: boolean | null; forRent?: boolean | null }, agency: AgencyCommissionDefaults | null | undefined): string | null {
  if (filled(property.commission) !== null) return null;
  const both = !property.forSale && !property.forRent;
  const kinds: CommissionTransaction[] = [...(property.forSale || both ? ["sale" as const] : []), ...(property.forRent || both ? ["rent" as const] : [])];
  const values = kinds.map((kind) => ({ kind, value: effectiveCommission(property, agency, kind)?.value ?? null }));
  if (values.every((v) => v.value === null)) return NO_DEFAULT;
  if (values.length === 1) return `${USES_DEFAULT}: ${values[0]!.value}`;
  const label = (kind: CommissionTransaction) => (kind === "sale" ? "la vânzare" : "la închiriere");
  const present = values.filter((v) => v.value !== null).map((v) => `${v.value} ${label(v.kind)}`).join(", ");
  const missing = values.filter((v) => v.value === null).map((v) => label(v.kind));
  return `${USES_DEFAULT}: ${present}${missing.length ? `. ${NO_DEFAULT} ${missing.join(" și ")}` : ""}`;
}

/** HS2c — ce se salvează din câmpul de comision al anunțului: textul curățat; gol = fără comision propriu. */
export function commissionFieldValue(text: string | null | undefined): string | null {
  return filled(text);
}

/**
 * HS2c — intrarea din istoricul anunțului pentru o modificare a comisionului făcută de utilizator.
 * `null` când valoarea nu s-a schimbat (spațiile de la capete nu contează).
 */
export function commissionChangeAudit(before: string | null | undefined, after: string | null | undefined): { action: string; oldValues: { commission: string | null }; newValues: { commission: string | null } } | null {
  const from = filled(before), to = filled(after);
  if (from === to) return null;
  const action = to === null ? `Comision șters (era „${from}”)` : from === null ? `Comision setat: „${to}”` : `Comision modificat: „${from}” → „${to}”`;
  return { action, oldValues: { commission: from }, newValues: { commission: to } };
}

/**
 * Procentul dintr-un text de comision, doar când textul conține clar un singur procent:
 * un singur număr, scris singur („0”, „2”) sau urmat de „%” („50%”, „2,5 % + TVA”, „50% din chirie”).
 * „1 chirie”, intervalele și orice text cu mai multe numere dau `null`. 0 este o valoare, nu lipsă.
 */
export function commissionSinglePercent(text: string | null | undefined): number | null {
  const value = filled(text);
  if (value === null) return null;
  const numbers = value.match(/\d+(?:[.,]\d+)?/g) ?? [];
  if (numbers.length !== 1) return null;
  const hit = /^(\d+(?:[.,]\d+)?)$/.exec(value) ?? /^[^\d]*?(\d+(?:[.,]\d+)?)\s*%/.exec(value);
  if (!hit || /^\s*-/.test(value)) return null;
  const n = Number(hit[1]!.replace(",", "."));
  return Number.isFinite(n) ? n : null;
}
