// CS2: după ultima semnătură, fiecare parte cu email primește un link personal,
// numai pentru citire, către documentul final. Fără I/O propriu: totul vine prin `deps`.
import type { SignLinkToken } from "./sign-document";

export const FINAL_EMAIL_BUTTON = "Vezi și descarcă contractul";
/** Textul de pe pagina de semnare, arătat doar părții care are adresă de email. */
export const FINAL_EMAIL_PROMISE = "După ce semnează toate părțile, primești documentul final și pe email.";

export type FinalEmailParty = { id: string; full_name: string; email: string | null };
export type FinalEmailOutcome = "sent" | "skipped_no_email" | "suppressed" | "failed";
export type FinalEmailLog = {
  organizationId: string;
  contractId: string;
  action: "contract.final_email";
  values: { party_id: string; outcome: FinalEmailOutcome };
};

export type FinalEmailDeps = {
  /** Trecerea contractului la „semnat”, o singură dată: `true` doar pentru cererea care a făcut-o. */
  claim(contractId: string): Promise<boolean>;
  newToken(): string;
  hash(token: string): string;
  saveReadLink(row: Pick<SignLinkToken, "contract_id" | "party_id" | "used_at" | "expires_at"> & { token_hash: string }): Promise<void>;
  dropReadLink(tokenHash: string): Promise<void>;
  /** Trimite emailul; întoarce `false` când destinatarul este dezabonat sau blocat. */
  send(input: { to: string; partyId: string; partyName: string; contractTitle: string; agencyName: string; url: string }): Promise<boolean>;
  log(entry: FinalEmailLog): Promise<void>;
  linkUrl(token: string): string;
  now(): Date;
};

/**
 * Linkul de citire este un rând deja „folosit”: regula CS1 îl lasă să citească
 * documentul cât timp partea a semnat și contractul nu e anulat, dar nu poate semna.
 */
export function readLinkToken(contractId: string, partyId: string, now: Date) {
  const at = now.toISOString();
  return { contract_id: contractId, party_id: partyId, used_at: at, expires_at: at };
}

export function finalEmailAddress(party: Pick<FinalEmailParty, "email">): string | null {
  const email = party.email?.trim() ?? "";
  return email.includes("@") ? email : null;
}

export type FinalEmailResult = { partyId: string; outcome: FinalEmailOutcome };

/**
 * Se cheamă după fiecare semnătură. Nu aruncă niciodată: semnarea rămâne făcută
 * orice s-ar întâmpla cu emailurile.
 */
export async function deliverFinalDocument(
  deps: FinalEmailDeps,
  input: {
    contract: { id: string; organization_id: string; title: string };
    agencyName: string;
    parties: FinalEmailParty[];
    allSigned: boolean;
  },
): Promise<FinalEmailResult[]> {
  if (!input.allSigned) return [];
  let claimed = false;
  try {
    claimed = await deps.claim(input.contract.id);
  } catch (error) {
    console.error("[contracts] final email claim failed", error instanceof Error ? error.name : "error");
  }
  if (!claimed) return [];

  const results: FinalEmailResult[] = [];
  for (const party of input.parties) {
    const to = finalEmailAddress(party);
    let outcome: FinalEmailOutcome = "skipped_no_email";
    if (to) {
      let tokenHash: string | null = null;
      try {
        const token = deps.newToken();
        const hash = deps.hash(token);
        await deps.saveReadLink({ ...readLinkToken(input.contract.id, party.id, deps.now()), token_hash: hash });
        tokenHash = hash;
        const sent = await deps.send({
          to,
          partyId: party.id,
          partyName: party.full_name,
          contractTitle: input.contract.title,
          agencyName: input.agencyName,
          url: deps.linkUrl(token),
        });
        outcome = sent ? "sent" : "suppressed";
      } catch (error) {
        outcome = "failed";
        console.error("[contracts] final email failed", error instanceof Error ? error.name : "error");
      }
      if (outcome !== "sent" && tokenHash) {
        try { await deps.dropReadLink(tokenHash); } catch { /* linkul netrimis rămâne nefolosit de nimeni */ }
      }
    }
    try {
      await deps.log({
        organizationId: input.contract.organization_id,
        contractId: input.contract.id,
        action: "contract.final_email",
        values: { party_id: party.id, outcome },
      });
    } catch (error) {
      console.error("[contracts] final email log failed", error instanceof Error ? error.name : "error");
    }
    results.push({ partyId: party.id, outcome });
  }
  return results;
}
