// Regulile formularelor de înscriere, pe starea căutării ANAF. Modul pur, fără pagină.
// Baza de date aplică aceeași regulă în `submit_agency_registration_request`.
import type { CuiLookupState } from "@/components/auth/CuiLookupField";

export const SUBMIT_NEEDS_ANAF_HINT = "Cererea se poate trimite după ce găsim firma la ANAF.";
export const ACCOUNT_NEEDS_ANAF_HINT = "Contul se poate crea după ce găsim firma la ANAF.";

const foundUsable = (s: CuiLookupState): boolean =>
  s.kind === "found" && (s.company.status === "activa" || s.company.status === "inactiva");

/** Cererea pleacă doar pentru o firmă găsită la ANAF, activă sau inactivă. */
export function canSubmitRegistration(s: CuiLookupState): boolean {
  return foundUsable(s);
}

/** Numărul de la Registrul Comerțului se tastează doar când ANAF nu îl are. */
export function needsManualTradeRegistry(s: CuiLookupState): boolean {
  return s.kind === "found" && !s.company.tradeRegistryNumber?.trim();
}

/** Contul se poate crea și când ANAF nu răspunde; firma se verifică apoi la /onboarding. */
export function canCreateAccount(s: CuiLookupState): boolean {
  if (foundUsable(s)) return true;
  return s.kind === "error" && (s.reason === "unavailable" || s.reason === "rate_limited");
}
