// CR4: datele agenției păstrate pe contract (`data.agency`). PDF-ul le folosește la orice regenerare, ca antetul și
// subsolul să spună același lucru ca textul contractului, chiar dacă agenția își schimbă datele între timp. Modul pur.
import { orgPrintedCui } from "@/lib/company-vat";
import { agencySeat, legacyAgencySeat } from "./printed";

export type AgencySnapshot = {
  name: string;
  legalName: string | null;
  cui: string | null;
  registry: string | null;
  address: string | null;
  phone: string | null;
  email: string | null;
  website: string | null;
  legalRepresentative: string | null;
  legalRepresentativeTitle: string | null;
  /** Momentul de la care datele sunt păstrate; contractele fără el sunt dinaintea acestei reguli. */
  snapshotAt: string;
};

export type AgencySource = {
  name?: string | null; legal_name?: string | null; cui?: string | null; trade_registry_number?: string | null;
  registered_seat?: string | null; registered_address?: string | null; material_address?: string | null; city?: string | null; county?: string | null;
  phone?: string | null; email?: string | null; material_website?: string | null;
  legal_representative?: string | null; legal_representative_title?: string | null;
  company_vat_payer?: boolean | null;
};

/**
 * Datele de azi ale agenției, în forma păstrată pe contract. TV2: CUI-ul se păstrează cum se tipărește (cu „RO” la
 * firma plătitoare de TVA); `savedCui` îl lasă cum este salvat, pentru contractele trimise înainte de această regulă.
 * TV3: `legacySeat` păstrează sediul în forma veche, pentru aceleași contracte.
 */
export function agencySnapshot(org: AgencySource | null | undefined, at: string, options: { savedCui?: boolean; legacySeat?: boolean } = {}): AgencySnapshot {
  return {
    name: org?.name ?? "",
    legalName: org?.legal_name ?? null,
    cui: options.savedCui ? (org?.cui ?? null) : orgPrintedCui(org),
    registry: org?.trade_registry_number ?? null,
    address: options.legacySeat ? legacyAgencySeat(org) : agencySeat(org),
    phone: org?.phone ?? null,
    email: org?.email ?? null,
    website: org?.material_website ?? null,
    legalRepresentative: org?.legal_representative ?? null,
    legalRepresentativeTitle: org?.legal_representative_title ?? null,
    snapshotAt: at,
  };
}

const text = (value: unknown): string | null => (typeof value === "string" && value.trim() !== "" ? value : null);

/** Datele păstrate pe contract; `null` la contractele vechi, care nu au momentul păstrării. */
export function storedAgencySnapshot(data: unknown): AgencySnapshot | null {
  if (!data || typeof data !== "object" || Array.isArray(data)) return null;
  const raw = (data as Record<string, unknown>)["agency"];
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const agency = raw as Record<string, unknown>;
  const snapshotAt = text(agency["snapshotAt"]);
  if (!snapshotAt) return null;
  return {
    name: text(agency["name"]) ?? "",
    legalName: text(agency["legalName"]),
    cui: text(agency["cui"]),
    registry: text(agency["registry"]),
    address: text(agency["address"]),
    phone: text(agency["phone"]),
    email: text(agency["email"]),
    website: text(agency["website"]),
    legalRepresentative: text(agency["legalRepresentative"]),
    legalRepresentativeTitle: text(agency["legalRepresentativeTitle"]),
    snapshotAt,
  };
}

/**
 * Ce date tipărește PDF-ul și dacă trebuie păstrate acum: contractul cu date păstrate le folosește pe acelea; ciorna
 * veche folosește datele de azi; contractul vechi trimis deja la semnat le păstrează pe cele de azi la prima regenerare.
 */
export function agencyForPdf(input: { data: unknown; status: string; org: AgencySource | null | undefined; now: string }): { agency: AgencySnapshot; keep: boolean } {
  const stored = storedAgencySnapshot(input.data);
  if (stored) return { agency: stored, keep: false };
  // Contractul vechi trimis deja la semnat nu își schimbă CUI-ul și sediul tipărite: rămân în forma veche, ca în textul lui.
  const sent = input.status !== "draft";
  return { agency: agencySnapshot(input.org, input.now, { savedCui: sent, legacySeat: sent }), keep: sent };
}
