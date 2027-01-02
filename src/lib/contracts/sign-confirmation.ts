// CT1: confirmarea de la semnare. Reguli pure, fără I/O: cine o bifează, ce text vede și ce se păstrează în jurnal.
// O bifează orice semnatar în afara celui care semnează pentru agenție (rolul `agent`), fiecare pentru el.

/** Textul de dinainte de CT1, bifat de toți semnatarii. O pagină deschisă înainte de CT1 îl trimite fără versiune. */
export const SIGN_CONFIRMATION_LEGACY = {
  version: "v1",
  text: "Am citit documentul, sunt de acord cu conținutul lui și accept semnarea electronică. Data, ora și adresa IP vor fi înregistrate ca dovadă a semnării.",
} as const;

const HEAD = "Confirm că am citit și înțeles contractul în integralitate, inclusiv clauzele privind ";
const TAIL = "obligațiile mele și protecția datelor personale (GDPR). Semnătura electronică are valabilitate juridică conform Regulamentului eIDAS și Legii 214/2024.";
const LAW = " Semnătura electronică are valabilitate juridică conform Regulamentului eIDAS și Legii 214/2024.";

/** Textele sunt chei cu versiune: se adaugă, nu se rescriu, fiindcă jurnalul le păstrează după cheie și text. */
export const SIGN_CONFIRMATIONS = {
  ct1: `${HEAD}comisionul, ${TAIL}`,
  "ct1-fara-comision": `${HEAD}${TAIL}`,
  // CT2: documentul arătat semnatarului nu are nici clauză, nici notă GDPR.
  "ct2-fara-gdpr": `${HEAD}comisionul și obligațiile mele.${LAW}`,
  "ct2-fara-comision-fara-gdpr": `${HEAD}obligațiile mele.${LAW}`,
} as const;
export type SignConfirmationVersion = keyof typeof SIGN_CONFIRMATIONS;
export type SignConfirmation = { version: string; text: string };

/** Textul mic, fără bifă, arătat tuturor semnatarilor. */
export const SIGN_EVIDENCE_NOTE = "Data, ora și adresa IP vor fi înregistrate ca dovadă a semnării.";
export const SIGN_CONFIRMATION_REQUIRED = "Bifează confirmarea ca să poți semna.";

/** Documentul are cel puțin o clauză despre comision. */
export const documentMentionsCommission = (body: string | null | undefined) => /comision/i.test(body ?? "");

/** Semnatarul agenției nu confirmă nimic. */
export const signerMustConfirm = (role: string | null | undefined) => role !== "agent";

/**
 * Ce confirmare vede semnatarul pe pagină; `null` = fără bifă. `gdpr` = documentul arătat lui are o clauză sau o
 * notă despre protecția datelor (CT2).
 */
export function signConfirmationFor(input: { role: string | null | undefined; body: string | null | undefined; gdpr: boolean }): SignConfirmation | null {
  if (!signerMustConfirm(input.role)) return null;
  const commission = documentMentionsCommission(input.body);
  const version: SignConfirmationVersion = input.gdpr
    ? (commission ? "ct1" : "ct1-fara-comision")
    : (commission ? "ct2-fara-gdpr" : "ct2-fara-comision-fara-gdpr");
  return { version, text: SIGN_CONFIRMATIONS[version] };
}

export type SignConfirmationDecision =
  | { ok: false; message: string }
  /** `confirmed` = textul bifat, de păstrat în jurnal; `null` = semnatarul nu a bifat nimic (agentul). */
  | { ok: true; confirmed: SignConfirmation | null };

/**
 * Hotărârea serverului, după rolul salvat al semnatarului, nu după ce trimite pagina. O pagină deschisă înainte de
 * CT1 trimite bifa fără versiune și a arătat textul vechi: semnează în continuare, iar jurnalul păstrează textul vechi.
 */
export function decideSignConfirmation(input: {
  role: string | null | undefined;
  agreed: boolean | undefined;
  version: string | undefined;
}): SignConfirmationDecision {
  const ticked = input.agreed === true;
  if (!ticked) return signerMustConfirm(input.role) ? { ok: false, message: SIGN_CONFIRMATION_REQUIRED } : { ok: true, confirmed: null };
  if (input.version === undefined) return { ok: true, confirmed: { ...SIGN_CONFIRMATION_LEGACY } };
  const text = (SIGN_CONFIRMATIONS as Record<string, string>)[input.version];
  // O versiune necunoscută nu este o confirmare a vreunui text.
  if (!text) return signerMustConfirm(input.role) ? { ok: false, message: SIGN_CONFIRMATION_REQUIRED } : { ok: true, confirmed: null };
  return { ok: true, confirmed: { version: input.version, text } };
}

/** Pagina: butonul „Semnează documentul” este pornit numai cu semnătură și, unde se cere, cu bifa pusă. */
export const canSubmitSignature = (input: { hasSignature: boolean; confirmation: SignConfirmation | null | undefined; agreed: boolean }) =>
  input.hasSignature && (!input.confirmation || input.agreed);

/** Ce intră în jurnalul semnăturii. */
export const signConfirmationLog = (confirmed: SignConfirmation | null, at: string) =>
  confirmed ? { version: confirmed.version, text: confirmed.text, confirmed_at: at } : null;
