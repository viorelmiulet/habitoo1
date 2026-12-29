// CS1: reguli pure pentru linkul de semnare — cine poate semna, cine poate
// doar citi și ce versiune a documentului se oferă. Fără I/O.

/** Adresa fișierului cerută de pe pagina de semnare trăiește cel mult 5 minute. */
export const SIGN_DOCUMENT_URL_SECONDS = 300;

export type SignLinkState = "invalid" | "used" | "expired" | "cancelled" | "deleted" | "ready" | "signed";

export type SignLinkAccess = { state: SignLinkState; canRead: boolean; canSign: boolean };

export type SignLinkToken = { contract_id: string; party_id: string; used_at: string | null; expires_at: string };
export type SignLinkContract = {
  id: string;
  organization_id: string;
  title: string;
  status: string;
  document_path: string | null;
  signed_document_path: string | null;
  /** CR6: contractul șters nu mai dă acces prin niciun link, nici de semnare, nici de citire. */
  deleted_at?: string | null;
};
export type SignLinkParty = { id: string; contract_id: string; signed_at: string | null };

const none = (state: SignLinkState): SignLinkAccess => ({ state, canRead: false, canSign: false });

/**
 * Linkul folosit la semnare rămâne valabil pentru citire, fără limită de timp.
 * Linkul nefolosit dă acces doar în cele 7 zile ale lui. Contractul anulat sau
 * șters și linkul care nu ține de partea și contractul lui nu dau acces.
 */
export function signLinkAccess(input: {
  token: SignLinkToken | null;
  contract: Pick<SignLinkContract, "id" | "status" | "deleted_at"> | null;
  party: SignLinkParty | null;
  now: Date;
}): SignLinkAccess {
  const { token, contract, party } = input;
  if (!token || !contract || !party) return none("invalid");
  if (contract.id !== token.contract_id || party.id !== token.party_id || party.contract_id !== contract.id) {
    return none("invalid");
  }
  if (contract.deleted_at) return none("deleted");
  if (contract.status === "cancelled") return none("cancelled");
  if (token.used_at) {
    return party.signed_at ? { state: "signed", canRead: true, canSign: false } : none("used");
  }
  if (new Date(token.expires_at).getTime() <= input.now.getTime()) return none("expired");
  if (party.signed_at) return { state: "signed", canRead: true, canSign: false };
  return { state: "ready", canRead: true, canSign: true };
}

export const SIGN_REFUSALS: Record<Exclude<SignLinkState, "ready">, string> = {
  invalid: "Link invalid.",
  used: "Linkul a fost deja folosit.",
  signed: "Linkul a fost deja folosit.",
  expired: "Linkul a expirat.",
  cancelled: "Documentul a fost anulat.",
  deleted: "Documentul nu mai este disponibil. Contactează agenția.",
};

/**
 * Ultima versiune: documentul final după ce au semnat toate părțile, altfel
 * documentul curent (cu semnăturile de până acum). Calea trebuie să fie a
 * acestui contract.
 */
export function signDocumentVersion(
  contract: SignLinkContract,
  parties: { signed_at: string | null }[],
): { path: string | null; final: boolean; pending: number } {
  const pending = parties.filter((p) => !p.signed_at).length;
  const complete = parties.length > 0 && pending === 0;
  const final = complete && Boolean(contract.signed_document_path);
  // CR4: după ultima semnătură se oferă doar documentul final; cel de dinainte nu are toate semnăturile.
  const candidate = final ? contract.signed_document_path : complete ? null : contract.document_path;
  const prefix = `${contract.organization_id}/${contract.id}/`;
  const path = candidate && candidate.startsWith(prefix) && !candidate.includes("..") ? candidate : null;
  return { path, final: final && path !== null, pending };
}

/** CR4: ce vede agentul cât timp contractul este semnat, dar documentul final încă nu a putut fi făcut. */
export const FINAL_PDF_PENDING = "Contractul este semnat. PDF-ul final se pregătește.";

/**
 * CR4: au semnat toate părțile, dar contractul nu este încă „semnat” cu documentul lui final. Finalizarea se reia
 * la următoarea deschidere. Contractul anulat nu se finalizează.
 */
export function finalizationDue(
  contract: { status: string; signed_document_path: string | null },
  parties: { signed_at: string | null }[],
): boolean {
  if (contract.status === "cancelled" || parties.length === 0 || parties.some((party) => !party.signed_at)) return false;
  return contract.status !== "signed" || !contract.signed_document_path;
}

/** Numele fișierului descărcat: titlul contractului, „(semnat)” la documentul final. */
export function signDocumentFileName(title: string, final: boolean): string {
  const clean = title
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f\\/:*?"<>|]+/g, " ")
    .replace(/\s+/g, " ")
    .replace(/^[.\s]+|[.\s]+$/g, "")
    .slice(0, 120)
    .trim();
  return `${clean || "Contract"}${final ? " (semnat)" : ""}.pdf`;
}

/**
 * MB5: starea contractului după ce se cere un link de semnare. Un contract la care a semnat deja cineva rămâne
 * „semnat parțial”, iar unul semnat de toți nu se mai schimbă (`null` = starea rămâne cum este).
 */
export function statusAfterLinkRequest(
  status: string,
  parties: { signed_at: string | null }[],
): "pending_signature" | "partially_signed" | null {
  const signed = parties.filter((party) => party.signed_at).length;
  if (status === "signed" || status === "cancelled" || (parties.length > 0 && signed === parties.length)) return null;
  return signed > 0 ? "partially_signed" : "pending_signature";
}
