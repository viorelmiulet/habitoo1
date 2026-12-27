// CS2: contractul semnat de toate părțile se trimite pe email, prin link de citire.
// Trimiterile sunt simulate; niciun email real nu pleacă din aceste teste.
import { describe, expect, it } from "vitest";
import {
  FINAL_EMAIL_BUTTON,
  deliverFinalDocument,
  finalEmailAddress,
  readLinkToken,
  type FinalEmailDeps,
  type FinalEmailLog,
  type FinalEmailParty,
} from "./final-email";
import { signLinkAccess } from "./sign-document";
import { template } from "../email-templates/contract-signed";

const NOW = new Date("2026-12-27T17:00:00Z");
const contract = { id: "c1", organization_id: "org-1", title: "Contract de închiriere – Exemplu" };
const parties: FinalEmailParty[] = [
  { id: "p1", full_name: "Ana Exemplu", email: "ana@example.test" },
  { id: "p2", full_name: "Ion Exemplu", email: null },
  { id: "p3", full_name: "Maria Exemplu", email: " maria@example.test " },
];

function world(options: { failFor?: string; suppressedFor?: string } = {}) {
  let status = "partially_signed";
  let counter = 0;
  const sent: Parameters<FinalEmailDeps["send"]>[0][] = [];
  const logs: FinalEmailLog[] = [];
  const links: Record<string, unknown>[] = [];
  const deps: FinalEmailDeps = {
    claim: async () => {
      if (status === "signed") return false;
      status = "signed";
      return true;
    },
    newToken: () => `read-token-${++counter}-0123456789abcdef`,
    hash: (value) => `hash:${value}`,
    saveReadLink: async (row) => { links.push(row); },
    dropReadLink: async (hash) => {
      const at = links.findIndex((row) => row["token_hash"] === hash);
      if (at >= 0) links.splice(at, 1);
    },
    send: async (input) => {
      if (input.partyId === options.failFor) throw new Error("mail down");
      if (input.partyId === options.suppressedFor) return false;
      sent.push(input);
      return true;
    },
    log: async (entry) => { logs.push(entry); },
    linkUrl: (token) => `https://crm.example.test/semnare?t=${token}`,
    now: () => NOW,
  };
  return { deps, sent, logs, links, status: () => status };
}

const run = (w: ReturnType<typeof world>, allSigned = true) =>
  deliverFinalDocument(w.deps, { contract, agencyName: "Agenție demonstrativă", parties, allSigned });

describe("după ultima semnătură", () => {
  it("fiecare parte cu adresă primește un singur email, cu titlul, agenția și linkul ei", async () => {
    const w = world();
    const results = await run(w);
    expect(w.sent.map((mail) => mail.to)).toEqual(["ana@example.test", "maria@example.test"]);
    expect(w.sent[0]).toMatchObject({ contractTitle: contract.title, agencyName: "Agenție demonstrativă" });
    expect(new Set(w.sent.map((mail) => mail.url)).size).toBe(2);
    expect(results.map((r) => r.outcome)).toEqual(["sent", "skipped_no_email", "sent"]);
    expect(w.status()).toBe("signed");
  });

  it("partea fără email este omisă, fără eroare", async () => {
    const w = world();
    await run(w);
    expect(w.logs.find((log) => log.values.party_id === "p2")?.values.outcome).toBe("skipped_no_email");
    expect(w.links.some((row) => row["party_id"] === "p2")).toBe(false);
    expect(finalEmailAddress({ email: "" })).toBeNull();
  });

  it("semnarea parțială nu trimite nimic și nu creează linkuri", async () => {
    const w = world();
    expect(await run(w, false)).toEqual([]);
    expect(w.sent).toEqual([]);
    expect(w.links).toEqual([]);
    expect(w.status()).toBe("partially_signed");
  });

  it("un email eșuat nu oprește celelalte, iar contractul rămâne semnat", async () => {
    const w = world({ failFor: "p1" });
    const results = await run(w);
    expect(results.map((r) => r.outcome)).toEqual(["failed", "skipped_no_email", "sent"]);
    expect(w.sent.map((mail) => mail.partyId)).toEqual(["p3"]);
    expect(w.status()).toBe("signed");
    expect(w.links.map((row) => row["party_id"])).toEqual(["p3"]);
  });

  it("destinatarul dezabonat este notat, fără reîncercare", async () => {
    const w = world({ suppressedFor: "p3" });
    expect((await run(w)).map((r) => r.outcome)).toEqual(["sent", "skipped_no_email", "suppressed"]);
  });

  it("cererea repetată nu trimite niciun email în plus", async () => {
    const w = world();
    await run(w);
    expect(await run(w)).toEqual([]);
    expect(w.sent).toHaveLength(2);
    expect(w.links).toHaveLength(2);
  });

  it("tokenul se salvează doar ca hash, iar jurnalul nu conține token, adresă sau email", async () => {
    const w = world();
    await run(w);
    const stored = JSON.stringify(w.links);
    const journal = JSON.stringify(w.logs);
    for (const mail of w.sent) {
      const token = new URL(mail.url).searchParams.get("t")!;
      expect(stored).toContain(`hash:${token}`);
      expect(stored.replaceAll(`hash:${token}`, "")).not.toContain(token);
      expect(journal).not.toContain(token);
      expect(journal).not.toContain(mail.to);
    }
    expect(journal).not.toContain("semnare");
    expect(w.logs.every((log) => log.action === "contract.final_email")).toBe(true);
  });
});

describe("linkul de citire", () => {
  const token = readLinkToken("c1", "p1", NOW);
  const party = { id: "p1", contract_id: "c1", signed_at: "2026-12-27T16:59:00Z" };
  const access = (status: string, at = NOW) =>
    signLinkAccess({ token, contract: { id: "c1", status }, party, now: at });

  it("citește documentul fără limită de timp, dar nu poate semna", () => {
    expect(access("signed")).toEqual({ state: "signed", canRead: true, canSign: false });
    expect(access("signed", new Date("2031-01-01T00:00:00Z")).canRead).toBe(true);
  });

  it("nu poate semna nici pentru o parte care nu a semnat", () => {
    const unsigned = signLinkAccess({ token, contract: { id: "c1", status: "signed" }, party: { ...party, signed_at: null }, now: NOW });
    expect(unsigned).toEqual({ state: "used", canRead: false, canSign: false });
  });

  it("după anularea sau ștergerea contractului nu mai dă acces", () => {
    expect(access("cancelled").canRead).toBe(false);
    expect(signLinkAccess({ token, contract: null, party, now: NOW }).canRead).toBe(false);
  });

  it("nu deschide alt contract", () => {
    expect(signLinkAccess({ token, contract: { id: "c2", status: "signed" }, party, now: NOW }).state).toBe("invalid");
  });
});

describe("emailul", () => {
  it("are butonul cerut și titlul contractului în subiect", () => {
    expect(FINAL_EMAIL_BUTTON).toBe("Vezi și descarcă contractul");
    expect(template.subject({ contractTitle: contract.title })).toBe(`Contract semnat: ${contract.title}`);
  });
});
