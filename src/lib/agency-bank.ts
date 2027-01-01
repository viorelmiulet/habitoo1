/**
 * RZ1: contul bancar al agenției pentru contractul de rezervare. Stă în `organization_bank_accounts`,
 * nu în `organizations`, ca nicio citire a agenției (pagini publice, feeduri, Partner API, portaluri, AI)
 * să nu îl poată include. Scrierea trece numai prin `set_organization_bank_account`.
 */
import { formatIban, ibanRefusal, normalizeIban } from "@/lib/iban";

export const AGENCY_BANK_TABLE = "organization_bank_accounts";
export const AGENCY_BANK_TITLE = "Cont bancar pentru rezervări";
export const AGENCY_BANK_NOTE = "Apare pe contractul de rezervare, când suma se plătește prin transfer bancar.";
export const AGENCY_BANK_NAME_MAX = 120;
export const AGENCY_BANK_ADMIN_ONLY = "Doar administratorul agenției poate modifica contul bancar.";

/** Ancora grupului din Setări → Agenție și legătura directă către el (pentru atenționarea din RZ2). */
export const AGENCY_BANK_ANCHOR = "cont-bancar";
export const AGENCY_BANK_SETTINGS_LINK = { to: "/app/settings", search: { tab: "agency" }, hash: AGENCY_BANK_ANCHOR } as const;

export type AgencyBankAccount = { iban: string | null; bankName: string | null };
export type AgencyBankForm = { iban: string; bankName: string };

export function agencyBankForm(account: AgencyBankAccount | null | undefined): AgencyBankForm {
  return { iban: formatIban(account?.iban), bankName: account?.bankName ?? "" };
}

/** Prima problemă a formularului; `null` când se poate salva. IBAN-ul gol este permis. */
export function agencyBankRefusal(form: AgencyBankForm): string | null {
  const iban = ibanRefusal(form.iban);
  if (iban) return iban;
  if (form.bankName.trim().length > AGENCY_BANK_NAME_MAX) return `Numele băncii poate avea cel mult ${AGENCY_BANK_NAME_MAX} de caractere.`;
  return null;
}

/** Ce se trimite la salvare: IBAN normalizat, gol salvat ca lipsă. */
export function agencyBankPayload(form: AgencyBankForm): AgencyBankAccount {
  return { iban: normalizeIban(form.iban) || null, bankName: form.bankName.replace(/\s+/g, " ").trim() || null };
}

export function agencyBankChanged(form: AgencyBankForm, saved: AgencyBankAccount | null | undefined): boolean {
  const next = agencyBankPayload(form);
  return next.iban !== (saved?.iban ?? null) || next.bankName !== (saved?.bankName ?? null);
}
