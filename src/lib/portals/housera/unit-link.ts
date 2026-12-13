/**
 * HC2 — legarea unei unități de ansamblul ei pe Housera (`complex`, `unit_ref`). Fără rețea și fără DB.
 * Ghid: https://api.housera.ro/ro/guides/complex.md („Unitățile ansamblului”).
 */
import type { PortalOffer } from "../imobiliare/offer-links";
import { splitHouseraOffers, type HouseraEnv } from "./config";

export const HOUSERA_UNIT_REF_MAX = 64;

export type HouseraUnitRefInput = {
  id: string;
  reference?: string | null;
  address_building?: string | null;
  address_staircase?: string | null;
  address_apartment?: string | null;
};

const plain = (value: string | null | undefined) => (value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
/** Doar litere mari, cifre și cratimă: forma în care Housera salvează oricum identificatorul. */
const token = (value: string | null | undefined) => plain(value).replace(/[^A-Z0-9]+/g, "-").replace(/^-+|-+$/g, "");
/** Partea de adresă fără cuvântul din față („Bloc B1”, „Sc. 2”, „Ap 14”). */
const part = (value: string | null | undefined, words: RegExp) => token(plain(value).trim().replace(words, ""));
const cut = (value: string) => value.slice(0, HOUSERA_UNIT_REF_MAX).replace(/-+$/, "");

/**
 * Identificatorul unității în ansamblu: clădire/scară/apartament („B1-SC2-AP14”) când anunțul are apartament;
 * altfel referința proprietății („HB-1642”). Fără apartament, clădirea și scara nu deosebesc două unități.
 */
export function houseraUnitRef(p: HouseraUnitRefInput): string {
  const apartment = part(p.address_apartment, /^(APARTAMENTUL|APARTAMENT|AP)\b\.?\s*/);
  if (apartment) {
    const building = part(p.address_building, /^(BLOCUL|BLOC|BL|CORPUL|CORP|CLADIREA|CLADIRE)\b\.?\s*/);
    const staircase = part(p.address_staircase, /^(SCARA|SC)\b\.?\s*/);
    const ref = cut([building, staircase ? `SC${staircase}` : "", `AP${apartment}`].filter(Boolean).join("-"));
    if (ref) return ref;
  }
  return cut(token(p.reference)) || cut(token(p.id));
}

export type HouseraComplexPublicationRow = { external_uuid?: string | null; portal_env?: string | null; status?: string | null } | null | undefined;

/** Codul ansamblului de care se poate lega o unitate: publicat în mediul activ, cu cod, neretras. */
export function houseraLinkableComplexCode(row: HouseraComplexPublicationRow, env: HouseraEnv): string | null {
  if (!row || row.portal_env !== env || row.status === "withdrawn") return null;
  const code = typeof row.external_uuid === "string" ? row.external_uuid.trim() : "";
  return code || null;
}

/** Codul de ansamblu trimis ultima oară, per tranzacție, din ofertele mediului activ. */
export function houseraLinkedComplex(offers: PortalOffer[], env: HouseraEnv): Partial<Record<"sale" | "rent", string>> {
  const out: Partial<Record<"sale" | "rent", string>> = {};
  for (const offer of splitHouseraOffers(offers, env).active) {
    if ((offer.transaction === "sale" || offer.transaction === "rent") && offer.complex) out[offer.transaction] = offer.complex;
  }
  return out;
}

