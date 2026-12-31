/**
 * DA4, DA5 — text arătat agenției înainte să activeze un portal, numai unde
 * proprietarul a cerut un acord explicit despre locurile în care apar anunțurile.
 * Pur, fără rețea. Ajunge în pagina de activare prin `instructions`.
 */
export const DEALALERT_PORTAL_ID = "dealalert";

export const PORTAL_ACTIVATION_CONSENT: Readonly<Record<string, string>> = {
  [DEALALERT_PORTAL_ID]:
    "Prin activare, ești de acord ca anunțurile bifate să apară pe DealAlert: site, aplicații, WhatsApp și conectorul pentru ChatGPT și Claude, precum și în motoarele de căutare, ca Google, cu pozele și datele de contact ale agenției și ale agentului.",
};

/** Textul de dinaintea activării; `null` pentru orice alt portal și după activare. */
export function portalActivationConsent(portalId: string, activated = false): string | null {
  if (activated || !Object.prototype.hasOwnProperty.call(PORTAL_ACTIVATION_CONSENT, portalId)) return null;
  return PORTAL_ACTIVATION_CONSENT[portalId] ?? null;
}
