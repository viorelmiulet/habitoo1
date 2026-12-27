// CS1: documentul oferit prin linkul de semnare. Tokenul se verifică la fiecare
// cerere, adresa trăiește 5 minute, iar jurnalul nu primește token sau adresă.
import {
  SIGN_DOCUMENT_URL_SECONDS,
  signDocumentFileName,
  signDocumentVersion,
  signLinkAccess,
  type SignLinkAccess,
  type SignLinkContract,
  type SignLinkParty,
  type SignLinkState,
  type SignLinkToken,
} from "./sign-document";

export type SignLink<T extends SignLinkToken = SignLinkToken, C extends SignLinkContract = SignLinkContract, P extends SignLinkParty = SignLinkParty> = {
  token: T;
  contract: C | null;
  party: P | null;
  parties: { signed_at: string | null }[];
};

export type SignDocumentLog = {
  organizationId: string;
  contractId: string;
  action: "contract.document_viewed_by_party" | "contract.document_downloaded_by_party";
  values: { party_id: string; party_role: string | null; final: boolean };
};

export type SignDocumentDeps<L extends SignLink = SignLink> = {
  hash(token: string): string;
  loadLink(tokenHash: string): Promise<L | null>;
  signUrl(path: string, seconds: number, downloadName: string | null): Promise<string | null>;
  log(entry: SignDocumentLog): Promise<void>;
  now(): Date;
};

export async function resolveSignLink<L extends SignLink>(
  deps: Pick<SignDocumentDeps<L>, "hash" | "loadLink" | "now">,
  token: string,
): Promise<{ link: L | null; access: SignLinkAccess }> {
  const link = await deps.loadLink(deps.hash(token));
  const access = signLinkAccess({
    token: link?.token ?? null,
    contract: link?.contract ?? null,
    party: link?.party ?? null,
    now: deps.now(),
  });
  return { link, access };
}

export type SignDocumentResult =
  | { ok: true; url: string; fileName: string; final: boolean }
  | { ok: false; state: SignLinkState | "missing" };

export async function signDocumentUrl(
  deps: SignDocumentDeps,
  input: { token: string; mode: "view" | "download" },
): Promise<SignDocumentResult> {
  const { link, access } = await resolveSignLink(deps, input.token);
  if (!link || !link.contract || !link.party || !access.canRead) return { ok: false, state: access.state };
  const version = signDocumentVersion(link.contract, link.parties);
  if (!version.path) return { ok: false, state: "missing" };
  const fileName = signDocumentFileName(link.contract.title, version.final);
  const url = await deps.signUrl(
    version.path,
    SIGN_DOCUMENT_URL_SECONDS,
    input.mode === "download" ? fileName : null,
  );
  if (!url) return { ok: false, state: "missing" };
  try {
    await deps.log({
      organizationId: link.contract.organization_id,
      contractId: link.contract.id,
      action: input.mode === "download" ? "contract.document_downloaded_by_party" : "contract.document_viewed_by_party",
      values: {
        party_id: link.party.id,
        party_role: (link.party as { role?: string }).role ?? null,
        final: version.final,
      },
    });
  } catch (error) {
    console.error("sign document log failed", error instanceof Error ? error.name : "error");
  }
  return { ok: true, url, fileName, final: version.final };
}

/** Legarea reală: tokenul se caută după hash, niciodată în clar. */
export async function realSignDocumentDeps() {
  const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
  const { sha256Hex } = await import("@/lib/contracts/crypto.server");
  const bucket = "contract-documents";
  return {
    db,
    hash: sha256Hex,
    now: () => new Date(),
    async loadLink(tokenHash: string) {
      const { data: token } = await db
        .from("contract_signature_tokens")
        .select("*")
        .eq("token_hash", tokenHash)
        .maybeSingle();
      if (!token) return null;
      const [{ data: contract }, { data: party }, { data: parties }] = await Promise.all([
        db.from("contracts").select("*").eq("id", token.contract_id).maybeSingle(),
        db.from("contract_parties").select("*").eq("id", token.party_id).maybeSingle(),
        db.from("contract_parties").select("signed_at").eq("contract_id", token.contract_id),
      ]);
      return { token, contract: contract ?? null, party: party ?? null, parties: parties ?? [] };
    },
    async signUrl(path: string, seconds: number, downloadName: string | null) {
      const { data } = await db.storage
        .from(bucket)
        .createSignedUrl(path, seconds, downloadName ? { download: downloadName } : undefined);
      return data?.signedUrl ?? null;
    },
    async log(entry: SignDocumentLog) {
      const { error } = await db.from("audit_logs").insert({
        organization_id: entry.organizationId,
        actor_id: null,
        action: entry.action,
        entity: "contracts",
        entity_id: entry.contractId,
        new_values: entry.values as never,
      } as never);
      if (error) throw new Error("audit_insert_failed");
    },
  };
}
