/**
 * Starea firmei la ANAF pentru o cerere de înscriere (SuperAdmin): rândul din
 * cardul cererii și alegerea valorilor din detalii. Funcții pure, fără pagină
 * și fără bază de date; afișează doar ce este deja salvat.
 */
import { displayLocality } from "@/lib/locality-name";
import { formatDate } from "@/lib/format";
import { COMPANY_STATUS_LABEL, normalizeCui } from "@/lib/company-lookup";
import { shownSeat } from "@/lib/contracts/printed";
import { composeSeat } from "@/lib/company-seat";

export const FISCALLY_INACTIVE_LABEL = "Inactivă fiscal";

export type RequestAnafFields = {
  anaf_status?: string | null;
  anaf_inactive_since?: string | null;
  anaf_verified_at?: string | null;
};

export function isFiscallyInactive(r: RequestAnafFields): boolean {
  return Boolean(r.anaf_verified_at) && r.anaf_status === "inactiva";
}

/** Rândul „ANAF: …” din cardul cererii; `null` când cererea nu are verificare. */
export function registrationAnafLine(r: RequestAnafFields): string | null {
  if (!r.anaf_verified_at || !r.anaf_status) return null;
  const verified = `verificată la ${formatDate(r.anaf_verified_at)}`;
  if (r.anaf_status === "inactiva") {
    return r.anaf_inactive_since
      ? `ANAF: Inactivă din ${formatDate(r.anaf_inactive_since)} · ${verified}`
      : `ANAF: Inactivă · ${verified}`;
  }
  const label = (COMPANY_STATUS_LABEL as Record<string, string>)[r.anaf_status] ?? r.anaf_status;
  return `ANAF: ${label} · ${verified}`;
}

/** Cifrele CUI-ului, cheia rândului din `company_lookup_cache`. */
export function cacheKeyForCui(cui: string | null | undefined): string | null {
  return cui ? normalizeCui(cui) : null;
}

export type CompanyDetailsValues = {
  registeredAddress: string | null;
  city: string | null;
  county: string | null;
  postalCode: string | null;
  companyStatus: string | null;
  companyStatusSince: string | null;
  companyVerifiedAt: string | null;
  /** TV2: plătitor de TVA (da, nu, necunoscut). TV3: sediul social complet de la ANAF, arătat o singură dată. */
  vatPayer: boolean | null;
  fullSeat: string | null;
};

export type OrganizationCompanyFields = {
  registered_seat?: string | null;
  registered_address: string | null;
  city: string | null;
  county: string | null;
  postal_code: string | null;
  company_status: string | null;
  company_inactive_since: string | null;
  company_verified_at: string | null;
  company_vat_payer?: boolean | null;
};

export type CompanyCacheRow = { found: boolean; result: unknown };

function text(source: Record<string, unknown>, key: string): string | null {
  const v = source[key];
  return typeof v === "string" && v.trim() !== "" ? v : null;
}

/**
 * Valorile firmei din detalii. Cu organizație rămân cele ale organizației; fără
 * organizație, starea vine din cerere, iar sediul din căutarea ANAF salvată.
 */
export function companyDetailsValues(input: {
  organization: OrganizationCompanyFields | null;
  request: RequestAnafFields;
  cache: CompanyCacheRow | null;
}): CompanyDetailsValues {
  const { organization: org, request, cache } = input;
  if (org) {
    return {
      registeredAddress: org.registered_address ?? null,
      city: displayLocality(org.city),
      county: org.county ?? null,
      postalCode: org.postal_code ?? null,
      companyStatus: org.company_status ?? null,
      companyStatusSince: org.company_inactive_since ?? null,
      companyVerifiedAt: org.company_verified_at ?? null,
      vatPayer: org.company_vat_payer ?? null,
      fullSeat: shownSeat(org),
    };
  }
  const found =
    cache?.found === true && cache.result !== null && typeof cache.result === "object"
      ? (cache.result as Record<string, unknown>)
      : null;
  return {
    registeredAddress: found ? text(found, "address") : null,
    // Fără organizație nu există încă un birou: localitatea, județul și codul poștal sunt în sediul complet.
    city: null,
    county: null,
    postalCode: null,
    companyStatus: request.anaf_status ?? null,
    companyStatusSince: request.anaf_inactive_since ?? null,
    companyVerifiedAt: request.anaf_verified_at ?? null,
    vatPayer: found && typeof found["vatPayer"] === "boolean" ? found["vatPayer"] : null,
    fullSeat: found ? (composeSeat({ address: text(found, "address"), city: text(found, "city"), county: text(found, "county"), postalCode: text(found, "postalCode") })?.seat ?? null) : null,
  };
}
