// Datele agenției din „Setări → Agenție”: aceleași validări și aceleași coloane pentru site și pentru telefon.
import { displayLocality } from "@/lib/locality-name";
import { AGENCY_FIELD_LABELS, validateRequiredAgencyField } from "@/lib/agency-public-data";

export type AgencyIdentityForm = {
  name: string;
  city: string;
  postal_code: string;
  phone: string;
  email: string;
  legal_representative: string;
  legal_representative_title: string;
  public_description: string;
};

export const AGENCY_IDENTITY_KEYS = [
  "name",
  "city",
  "postal_code",
  "phone",
  "email",
  "legal_representative",
  "legal_representative_title",
  "public_description",
] as const satisfies readonly (keyof AgencyIdentityForm)[];

/** Prima problemă a datelor obligatorii, cum o spune site-ul („Câmp: motiv”); `null` când se pot salva. */
export function agencyIdentityRefusal(form: Pick<AgencyIdentityForm, "email" | "phone" | "city" | "postal_code">): string | null {
  for (const f of ["email", "phone", "city", "postal_code"] as const) {
    const msg = validateRequiredAgencyField(f, form[f]);
    if (msg) return `${AGENCY_FIELD_LABELS[f]}: ${msg}`;
  }
  return null;
}

/** Coloanele scrise în `organizations` pentru aceste câmpuri, cu gol salvat ca lipsă. */
export function agencyIdentityPatch(form: AgencyIdentityForm) {
  return {
    name: form.name,
    city: form.city || null,
    postal_code: form.postal_code || null,

    phone: form.phone || null,
    email: form.email || null,
    legal_representative: form.legal_representative || null,
    legal_representative_title: form.legal_representative_title || null,
    public_description: form.public_description.trim() || null,
  };
}

/** Formularul, din rândul agenției. */
export function agencyIdentityForm(org: Partial<Record<keyof AgencyIdentityForm, string | null>> | null | undefined): AgencyIdentityForm {
  return {
    name: org?.name ?? "",
    city: displayLocality(org?.city) ?? "",
    postal_code: org?.postal_code ?? "",
    phone: org?.phone ?? "",
    email: org?.email ?? "",
    legal_representative: org?.legal_representative ?? "",
    legal_representative_title: org?.legal_representative_title ?? "",
    public_description: org?.public_description ?? "",
  };
}
