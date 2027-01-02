/**
 * CR2: datele agenției pe care un tip de contract le tipărește și starea firmei la ANAF. Modul pur: aceeași regulă
 * oprește crearea pe server și scrie mesajul din fereastra „Document nou” și din aplicația de telefon.
 */
import { GDPR_NOTICE_KINDS, GDPR_NOTICE_NON_PARTY_KINDS } from "./gdpr-notice";
import { agencySeat, type SeatSource } from "./printed";
import { templateVariables } from "./templates";

export type AgencyData = SeatSource & {
  legal_name?: string | null; cui?: string | null; trade_registry_number?: string | null;
  legal_representative?: string | null; legal_representative_title?: string | null; company_status?: string | null;
};

type Field = "legalName" | "cui" | "registry" | "seat" | "representative" | "representativeTitle";
const FIELD_LABELS: Record<Field, string> = {
  legalName: "denumirea legală", cui: "CUI-ul", registry: "numărul de la Registrul Comerțului", seat: "sediul",
  representative: "reprezentantul legal", representativeTitle: "funcția reprezentantului legal",
};
const FIELD_ORDER = Object.keys(FIELD_LABELS) as Field[];
const VARIABLE_FIELDS: Record<string, Field> = {
  "agentie.denumire_legala": "legalName", "agentie.cui": "cui", "agentie.registru": "registry", "agentie.adresa": "seat",
  "agentie.reprezentant": "representative",
  // RZ2A: funcția reprezentantului, tipărită de contractul de rezervare.
  "agentie.functie": "representativeTitle",
};
const EXCLUSIVE_FIELDS: Field[] = ["legalName", "seat", "registry", "cui", "representative", "representativeTitle"];
const filled = (value: string | null | undefined) => typeof value === "string" && value.trim() !== "";

/** Datele agenției pe care le tipărește tipul ales: din textul șablonului lui și, unde se anexează, din nota GDPR. */
export function agencyFieldsPrinted(input: { kind: string; templateBody?: string | null; gdprBody?: string | null }): Field[] {
  const used = new Set<Field>();
  if (input.kind === "exclusive_representation") for (const field of EXCLUSIVE_FIELDS) used.add(field);
  // Închirierea își scrie textul din datele părților; șablonul ei nu se tipărește.
  const bodies = [input.kind === "exclusive_representation" || input.kind === "rent_agreement" ? null : input.templateBody,
    // CT2: la închiriere și comodat nota nu oprește crearea; când datele ei lipsesc, nota nu se anexează (`gdprNoticeAgencyGaps`).
    (GDPR_NOTICE_KINDS as readonly string[]).includes(input.kind) && !(GDPR_NOTICE_NON_PARTY_KINDS as readonly string[]).includes(input.kind) ? input.gdprBody : null];
  for (const body of bodies) for (const name of templateVariables(body ?? "")) { const field = VARIABLE_FIELDS[name]; if (field) used.add(field); }
  return FIELD_ORDER.filter((field) => used.has(field));
}

/** Ce lipsește din datele agenției pentru acest tip, cu numele pe care îl vede omul. */
export function agencyDataGaps(input: { kind: string; org: AgencyData | null | undefined; templateBody?: string | null; gdprBody?: string | null }): string[] {
  const org = input.org ?? {};
  const present: Record<Field, boolean> = {
    legalName: filled(org.legal_name), cui: filled(org.cui), registry: filled(org.trade_registry_number), seat: agencySeat(org) !== null,
    representative: filled(org.legal_representative), representativeTitle: filled(org.legal_representative_title),
  };
  return agencyFieldsPrinted(input).filter((field) => !present[field]).map((field) => FIELD_LABELS[field]);
}

/** CT2: datele agenției pe care le tipărește nota GDPR și care lipsesc; cu ele lipsă, nota nu se anexează la închiriere și comodat. */
export function gdprNoticeAgencyGaps(org: AgencyData | null | undefined, gdprBody: string): string[] {
  return agencyDataGaps({ kind: "viewing", org, templateBody: null, gdprBody });
}

export const AGENCY_DATA_ADMIN_HINT = "Completează în Setări → Agenție.";
export const AGENCY_DATA_AGENT_HINT = "Cere administratorului să completeze în Setări → Agenție.";

/** Propoziția care oprește crearea; `null` când nu lipsește nimic. */
export function agencyDataRefusal(gaps: string[], isAdmin: boolean): string | null {
  if (gaps.length === 0) return null;
  return `Contractul nu poate fi creat: din datele agenției ${gaps.length === 1 ? "lipsește" : "lipsesc"} ${gaps.join(", ")}. ${isAdmin ? AGENCY_DATA_ADMIN_HINT : AGENCY_DATA_AGENT_HINT}`;
}

export const COMPANY_STRUCK_OFF_CREATE = "Firma agenției apare radiată la ANAF, de aceea nu se pot crea contracte noi.";
export const COMPANY_STRUCK_OFF_SEND = "Firma agenției apare radiată la ANAF, de aceea ciornele nu se pot trimite la semnat.";
export const COMPANY_INACTIVE_WARNING = "Firma agenției apare inactivă fiscal la ANAF. Poți continua, dar verifică situația firmei înainte de semnare.";

export const companyStruckOff = (org: AgencyData | null | undefined) => org?.company_status === "radiata";
export const companyInactive = (org: AgencyData | null | undefined) => org?.company_status === "inactiva";
