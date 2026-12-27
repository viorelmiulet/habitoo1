// CS1: contractul se vede și se descarcă din linkul de semnare, înainte și după semnare.
import { describe, expect, it } from "vitest";
import {
  SIGN_DOCUMENT_URL_SECONDS,
  signDocumentFileName,
  signDocumentVersion,
  signLinkAccess,
  type SignLinkContract,
  type SignLinkParty,
  type SignLinkToken,
} from "./sign-document";
import { signDocumentUrl, type SignDocumentDeps, type SignDocumentLog, type SignLink } from "./sign-document.server";

const NOW = new Date("2026-12-27T12:00:00Z");
const TOKEN_A = "token-contract-a-0123456789abcdef";
const TOKEN_B = "token-contract-b-0123456789abcdef";

const contract = (id: string, over: Partial<SignLinkContract> = {}): SignLinkContract => ({
  id,
  organization_id: "org-1",
  title: `Contract ${id}`,
  status: "sent",
  document_path: `org-1/${id}/draft-1.pdf`,
  signed_document_path: null,
  ...over,
});
const party = (id: string, contractId: string, signed_at: string | null = null): SignLinkParty & { role: string } => ({
  id, contract_id: contractId, signed_at, role: "tenant",
});
const token = (contractId: string, partyId: string, over: Partial<SignLinkToken> = {}): SignLinkToken => ({
  contract_id: contractId, party_id: partyId, used_at: null, expires_at: "2026-12-30T12:00:00Z", ...over,
});

function world(links: Record<string, SignLink>, now = NOW) {
  const logs: SignDocumentLog[] = [];
  const signed: { path: string; seconds: number; downloadName: string | null }[] = [];
  const deps: SignDocumentDeps = {
    hash: (value) => `hash:${value}`,
    loadLink: async (hash) => links[hash] ?? null,
    signUrl: async (path, seconds, downloadName) => {
      signed.push({ path, seconds, downloadName });
      return `https://files.example.test/${path}?signature=secret`;
    },
    log: async (entry) => { logs.push(entry); },
    now: () => now,
  };
  return { deps, logs, signed };
}

const linkA = (over: { token?: Partial<SignLinkToken>; contract?: Partial<SignLinkContract> | null; signedAt?: string | null; others?: (string | null)[] } = {}): SignLink => ({
  token: token("a", "pa", over.token),
  contract: over.contract === null ? null : contract("a", over.contract ?? {}),
  party: party("pa", "a", over.signedAt ?? null),
  parties: [{ signed_at: over.signedAt ?? null }, ...(over.others ?? [null]).map((signed_at) => ({ signed_at }))],
});

describe("înainte de semnare", () => {
  it("vizualizarea și descărcarea sunt permise, cu adresă de 5 minute cerută la fiecare apăsare", async () => {
    const { deps, signed, logs } = world({ [`hash:${TOKEN_A}`]: linkA() });
    const view = await signDocumentUrl(deps, { token: TOKEN_A, mode: "view" });
    const download = await signDocumentUrl(deps, { token: TOKEN_A, mode: "download" });
    expect(view.ok && download.ok).toBe(true);
    expect(SIGN_DOCUMENT_URL_SECONDS).toBe(300);
    expect(signed).toEqual([
      { path: "org-1/a/draft-1.pdf", seconds: 300, downloadName: null },
      { path: "org-1/a/draft-1.pdf", seconds: 300, downloadName: "Contract a.pdf" },
    ]);
    expect(logs.map((l) => l.action)).toEqual(["contract.document_viewed_by_party", "contract.document_downloaded_by_party"]);
    expect(signLinkAccess({ token: token("a", "pa"), contract: contract("a"), party: party("pa", "a"), now: NOW }))
      .toEqual({ state: "ready", canRead: true, canSign: true });
  });
});

describe("după semnare", () => {
  const used = { used_at: "2026-12-20T10:00:00Z", expires_at: "2026-12-25T10:00:00Z" };
  it("citirea rămâne permisă și la un an distanță, a doua semnare este refuzată", async () => {
    const later = new Date("2027-12-27T12:00:00Z");
    const link = linkA({ token: used, signedAt: used.used_at });
    expect(signLinkAccess({ token: link.token, contract: link.contract, party: link.party, now: later }))
      .toEqual({ state: "signed", canRead: true, canSign: false });
    const { deps } = world({ [`hash:${TOKEN_A}`]: link }, later);
    expect((await signDocumentUrl(deps, { token: TOKEN_A, mode: "download" })).ok).toBe(true);
  });
  it("link folosit fără semnătura părții: fără acces", () => {
    const link = linkA({ token: used });
    expect(signLinkAccess({ token: link.token, contract: link.contract, party: link.party, now: NOW }))
      .toEqual({ state: "used", canRead: false, canSign: false });
  });
});

describe("acces refuzat", () => {
  it.each([
    ["expirat nesemnat", linkA({ token: { expires_at: "2026-12-27T11:59:59Z" } }), TOKEN_A, "expired"],
    ["invalid", linkA(), "alt-token-care-nu-exista-000000", "invalid"],
    ["contract anulat", linkA({ contract: { status: "cancelled" } }), TOKEN_A, "cancelled"],
    ["contract anulat după semnare", linkA({ token: { used_at: "2026-12-20T10:00:00Z" }, signedAt: "2026-12-20T10:00:00Z", contract: { status: "cancelled" } }), TOKEN_A, "cancelled"],
    ["contract șters", linkA({ contract: null }), TOKEN_A, "invalid"],
  ] as const)("%s", async (_name, link, sent, state) => {
    const { deps, signed, logs } = world({ [`hash:${TOKEN_A}`]: link });
    expect(await signDocumentUrl(deps, { token: sent, mode: "view" })).toEqual({ ok: false, state });
    expect(signed).toEqual([]);
    expect(logs).toEqual([]);
  });
});

describe("versiunea oferită", () => {
  it("semnat parțial: documentul curent; semnat complet: documentul final, cu „(semnat)”", async () => {
    const partial = linkA({
      token: { used_at: "2026-12-20T10:00:00Z" }, signedAt: "2026-12-20T10:00:00Z",
      contract: { status: "partially_signed", document_path: "org-1/a/draft-2.pdf" },
    });
    expect(signDocumentVersion(partial.contract!, partial.parties)).toEqual({ path: "org-1/a/draft-2.pdf", final: false, pending: 1 });
    const complete = linkA({
      token: { used_at: "2026-12-20T10:00:00Z" }, signedAt: "2026-12-20T10:00:00Z", others: ["2026-12-21T10:00:00Z"],
      contract: { status: "signed", document_path: "org-1/a/draft-2.pdf", signed_document_path: "org-1/a/signed-3.pdf" },
    });
    expect(signDocumentVersion(complete.contract!, complete.parties)).toEqual({ path: "org-1/a/signed-3.pdf", final: true, pending: 0 });
    const { deps, signed } = world({ [`hash:${TOKEN_A}`]: complete });
    const result = await signDocumentUrl(deps, { token: TOKEN_A, mode: "download" });
    expect(result).toMatchObject({ ok: true, final: true, fileName: "Contract a (semnat).pdf" });
    expect(signed[0]).toEqual({ path: "org-1/a/signed-3.pdf", seconds: 300, downloadName: "Contract a (semnat).pdf" });
  });
  it("numele fișierului nu are caractere nepermise", () => {
    expect(signDocumentFileName('Contract: închiriere / "Str. Lalelelor" <nr. 4>?*|\\\n', false)).toBe("Contract închiriere Str. Lalelelor nr. 4.pdf");
    expect(signDocumentFileName(" .. ", true)).toBe("Contract (semnat).pdf");
  });
});

describe("tokenul unui contract nu deschide alt contract", () => {
  it("fiecare token primește doar documentul lui", async () => {
    const linkB: SignLink = { token: token("b", "pb"), contract: contract("b"), party: party("pb", "b"), parties: [{ signed_at: null }] };
    const { deps, signed } = world({ [`hash:${TOKEN_A}`]: linkA(), [`hash:${TOKEN_B}`]: linkB });
    await signDocumentUrl(deps, { token: TOKEN_A, mode: "view" });
    await signDocumentUrl(deps, { token: TOKEN_B, mode: "view" });
    expect(signed.map((s) => s.path)).toEqual(["org-1/a/draft-1.pdf", "org-1/b/draft-1.pdf"]);
  });
  it("un token legat de partea sau de documentul altui contract este refuzat", async () => {
    const foreignParty: SignLink = { ...linkA(), party: party("pa", "b") };
    const foreignPath = linkA({ contract: { document_path: "org-1/b/draft-1.pdf" } });
    const escaping = linkA({ contract: { document_path: "org-1/a/../b/draft-1.pdf" } });
    for (const [link, state] of [[foreignParty, "invalid"], [foreignPath, "missing"], [escaping, "missing"]] as const) {
      const { deps, signed } = world({ [`hash:${TOKEN_A}`]: link });
      expect(await signDocumentUrl(deps, { token: TOKEN_A, mode: "download" })).toEqual({ ok: false, state });
      expect(signed).toEqual([]);
    }
  });
});

it("jurnalul are partea și tipul acțiunii, fără token și fără adresa fișierului", async () => {
  const { deps, logs } = world({ [`hash:${TOKEN_A}`]: linkA() });
  const result = await signDocumentUrl(deps, { token: TOKEN_A, mode: "download" });
  expect(logs).toEqual([{
    organizationId: "org-1", contractId: "a", action: "contract.document_downloaded_by_party",
    values: { party_id: "pa", party_role: "tenant", final: false },
  }]);
  const written = JSON.stringify(logs);
  expect(written).not.toContain(TOKEN_A);
  expect(written).not.toContain(`hash:${TOKEN_A}`);
  expect(written).not.toContain("https://");
  expect(written).not.toContain(".pdf");
  expect(result.ok && result.url).toContain("signature=secret");
});
