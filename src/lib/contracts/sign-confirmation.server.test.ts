// CT1: serverul hotărăște confirmarea după rolul salvat al semnatarului. Bază de date simulată în memorie,
// persoane inventate, fără rețea, fără e-mailuri, fără PDF real.
import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown>;
const mocks = vi.hoisted(() => ({ tables: {} as Record<string, Record<string, unknown>[]>, render: vi.fn() }));

vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    let validate = (input: unknown) => input;
    const builder = {
      middleware: () => builder,
      inputValidator: (fn: typeof validate) => { validate = fn; return builder; },
      handler: (fn: (args: { data: unknown; context: unknown }) => unknown) => (input: { data: unknown }) => fn({ data: validate(input.data), context: {} }),
    };
    return builder;
  },
}));
vi.mock("@tanstack/react-start/server", () => ({ getRequestHeader: () => "test-agent", getRequestIP: () => "192.0.2.10" }));
vi.mock("@/lib/contracts/crypto.server", () => ({ decryptPii: (value: string | null | undefined) => value ?? null }));
vi.mock("@/lib/contracts.functions", () => ({ CONTRACTS_BUCKET: "contract-documents", renderAndStorePdf: mocks.render }));
vi.mock("@/lib/contracts/finalize.server", () => ({
  finalizeSignedContract: async (contractId: string) => {
    mocks.tables["contracts"]!.find((row) => row["id"] === contractId)!["status"] = "signed";
    return { becameSigned: true, state: "signed" };
  },
}));

/** Cât folosește semnarea dintr-un client de bază de date: filtre `eq`/`is`/`not`, `update`, `insert`, `select`. */
function fakeDb() {
  const from = (table: string) => {
    const rows = () => (mocks.tables[table] ??= []);
    let patch: Row | null = null;
    let filters: ((row: Row) => boolean)[] = [];
    const matched = () => rows().filter((row) => filters.every((test) => test(row)));
    const run = () => {
      const hit = matched();
      if (patch) for (const row of hit) Object.assign(row, patch);
      return hit;
    };
    const chain = {
      select: () => chain,
      update: (values: Row) => { patch = values; return chain; },
      insert: async (values: Row) => { rows().push({ ...values }); return { data: null, error: null }; },
      eq: (column: string, value: unknown) => { filters.push((row) => row[column] === value); return chain; },
      is: (column: string, value: unknown) => { filters.push((row) => (row[column] ?? null) === value); return chain; },
      not: () => chain,
      maybeSingle: async () => ({ data: run()[0] ?? null, error: null }),
      then: (resolve: (value: { data: Row[]; error: null }) => unknown) => resolve({ data: run(), error: null }),
    };
    return chain;
  };
  return { from, storage: { from: () => ({ upload: async () => ({ error: null }) }) } };
}

vi.mock("@/lib/contracts/sign-document.server", async (original) => ({
  ...(await original<typeof import("./sign-document.server")>()),
  realSignDocumentDeps: async () => ({
    db: fakeDb(), hash: (token: string) => `hash:${token}`, now: () => new Date("2027-01-02T08:00:00Z"),
    loadLink: async (hash: string) => {
      const token = mocks.tables["contract_signature_tokens"]!.find((row) => row["token_hash"] === hash);
      if (!token) return null;
      const parties = mocks.tables["contract_parties"]!.filter((row) => row["contract_id"] === token["contract_id"]);
      return {
        token, contract: mocks.tables["contracts"]!.find((row) => row["id"] === token["contract_id"]) ?? null,
        party: parties.find((row) => row["id"] === token["party_id"]) ?? null, parties,
      };
    },
    signUrl: async () => null, log: async () => undefined,
  }),
}));

import { getSignatureRequest, submitSignature } from "@/lib/contracts-sign.functions";

const ORG = "org-inventata";
const FULL = "Confirm că am citit și înțeles contractul în integralitate, inclusiv clauzele privind comisionul, obligațiile mele și protecția datelor personale (GDPR). Semnătura electronică are valabilitate juridică conform Regulamentului eIDAS și Legii 214/2024.";
const SHORT = FULL.replace("comisionul, ", "");
const SIGNATURE = `data:image/png;base64,${"A".repeat(600)}`;
const REFUSED = "Bifează confirmarea ca să poți semna.";

/** Un contract inventat, cu un link de semnare pentru fiecare parte. */
const NOTICE = { gdprNotice: { body: "NOTĂ DE INFORMARE (text inventat)", templateId: null, attached: true } };
function contract(kind: string, body: string, parties: [role: string, name: string][], data: Row = NOTICE) {
  const id = `contract-${kind}`;
  mocks.tables["contracts"]!.push({ id, organization_id: ORG, kind, title: `Document de probă (${kind})`, body, status: "pending_signature", data, created_by: "agent-inventat", document_path: null, signed_document_path: null, deleted_at: null });
  parties.forEach(([role, full_name], index) => {
    mocks.tables["contract_parties"]!.push({ id: `${id}-p${index}`, contract_id: id, role, full_name, email: null, signed_at: null, cnp_enc: role === "agent" ? null : "1900101400011", id_series_enc: null, id_number_enc: null });
    mocks.tables["contract_signature_tokens"]!.push({ id: `${id}-t${index}`, contract_id: id, party_id: `${id}-p${index}`, token_hash: `hash:link-de-semnare-${kind}-${index}`, used_at: null, expires_at: "2027-01-09T08:00:00Z" });
  });
  const token = (index: number) => `link-de-semnare-${kind}-${index}`;
  return {
    id,
    party: (index: number) => mocks.tables["contract_parties"]!.find((row) => row["id"] === `${id}-p${index}`)!,
    open: (index: number) => getSignatureRequest({ data: { token: token(index) } }) as Promise<{ state: string; confirmation?: { version: string; text: string } | null }>,
    sign: (index: number, extra: Row = {}) => submitSignature({ data: { token: token(index), signaturePngBase64: SIGNATURE, ...extra } }),
  };
}
const journal = (contractId: string) =>
  mocks.tables["audit_logs"]!.filter((row) => row["action"] === "contract.signed_by_party" && row["entity_id"] === contractId).map((row) => row["new_values"] as { party_id: string; confirmation: unknown });

beforeEach(() => {
  mocks.render.mockReset();
  mocks.tables = { contracts: [], contract_parties: [], contract_signature_tokens: [], audit_logs: [], notifications: [], organizations: [{ id: ORG, name: "Agenția Inventată SRL" }] };
});

describe("contract de comision: client și agent", () => {
  const make = () => contract("commission", "Art. 4 Comisionul agenției este de 2%.", [["agent", "Andrei Agent"], ["client", "Ana Exemplu"]]);

  it("clientul vede bifa, agentul nu", async () => {
    const doc = make();
    expect((await doc.open(1)).confirmation).toEqual({ version: "ct1", text: FULL });
    expect((await doc.open(0)).confirmation).toBeNull();
  });

  it("clientul fără bifă este refuzat și nimic nu se scrie; cu bifă semnează", async () => {
    const doc = make();
    await expect(doc.sign(1)).rejects.toThrow(REFUSED);
    await expect(doc.sign(1, { agreed: false, confirmationVersion: "ct1" })).rejects.toThrow(REFUSED);
    expect(doc.party(1)["signed_at"]).toBeNull();
    expect(mocks.tables["contract_signature_tokens"]![1]!["used_at"]).toBeNull();
    expect(journal(doc.id)).toHaveLength(0);

    expect(await doc.sign(1, { agreed: true, confirmationVersion: "ct1" })).toEqual({ allSigned: false });
    expect(doc.party(1)["signed_at"]).toBeTruthy();
    expect(journal(doc.id)).toEqual([{ party_id: `${doc.id}-p1`, all_signed: false, confirmation: { version: "ct1", text: FULL, confirmed_at: doc.party(1)["signed_at"] } }]);
  });

  it("agentul semnează fără bifă, iar jurnalul lui nu are nicio confirmare", async () => {
    const doc = make();
    expect(await doc.sign(0)).toEqual({ allSigned: false });
    expect(doc.party(0)["signed_at"]).toBeTruthy();
    expect(journal(doc.id)).toEqual([{ party_id: `${doc.id}-p0`, all_signed: false, confirmation: null }]);
  });

  it("rolul salvat hotărăște: un client nu scapă de bifă trimițând altceva decât pagina", async () => {
    const doc = make();
    await expect(doc.sign(1, { role: "agent" })).rejects.toThrow(REFUSED);
    await expect(doc.sign(1, { agreed: true, confirmationVersion: "fara-bifa" })).rejects.toThrow(REFUSED);
    expect(doc.party(1)["signed_at"]).toBeNull();
  });

  it("pagina deschisă înainte de CT1 semnează în continuare, la client și la agent, cu textul vechi în jurnal", async () => {
    const doc = make();
    expect(await doc.sign(1, { agreed: true })).toEqual({ allSigned: false });
    expect(await doc.sign(0, { agreed: true })).toEqual({ allSigned: true });
    for (const entry of journal(doc.id)) {
      expect(entry.confirmation).toMatchObject({ version: "v1", text: "Am citit documentul, sunt de acord cu conținutul lui și accept semnarea electronică. Data, ora și adresa IP vor fi înregistrate ca dovadă a semnării." });
    }
  });
});

describe("contract de închiriere", () => {
  it("bifează proprietarul și chiriașul, fiecare pentru el, și a doua persoană de pe aceeași parte", async () => {
    const doc = contract("rent_agreement", "Comisionul agentiei se achita la semnare.", [["landlord", "Ana Exemplu"], ["landlord", "Mara Nascocita"], ["tenant", "Ion Inventat"], ["tenant", "Dan Plasmuit"]]);
    for (const index of [0, 1, 2, 3]) expect((await doc.open(index)).confirmation, String(index)).toEqual({ version: "ct1", text: FULL });

    // Bifa unuia nu ține loc de bifa celuilalt, nici pe aceeași parte.
    expect(await doc.sign(0, { agreed: true, confirmationVersion: "ct1" })).toEqual({ allSigned: false });
    await expect(doc.sign(1)).rejects.toThrow(REFUSED);
    await expect(doc.sign(2)).rejects.toThrow(REFUSED);
    for (const index of [1, 2]) expect(await doc.sign(index, { agreed: true, confirmationVersion: "ct1" })).toEqual({ allSigned: false });
    await expect(doc.sign(3)).rejects.toThrow(REFUSED);
    expect(await doc.sign(3, { agreed: true, confirmationVersion: "ct1" })).toEqual({ allSigned: true });
    expect(journal(doc.id).map((entry) => (entry.confirmation as { version: string }).version)).toEqual(["ct1", "ct1", "ct1", "ct1"]);
  });
});

describe("document fără clauză de comision", () => {
  it("din text lipsește doar „comisionul, ”, iar jurnalul păstrează textul arătat", async () => {
    const doc = contract("loan_for_use", "Comodatarul folosește imobilul cu titlu gratuit.", [["lender", "Ana Exemplu"], ["borrower", "Ion Inventat"]]);
    expect((await doc.open(1)).confirmation).toEqual({ version: "ct1-fara-comision", text: SHORT });
    await expect(doc.sign(1)).rejects.toThrow(REFUSED);
    await doc.sign(1, { agreed: true, confirmationVersion: "ct1-fara-comision" });
    expect(journal(doc.id)[0]!.confirmation).toMatchObject({ version: "ct1-fara-comision", text: SHORT });
  });
});

describe("CT2: documentul fără clauză și fără notă GDPR", () => {
  const NO_GDPR = "Confirm că am citit și înțeles contractul în integralitate, inclusiv clauzele privind obligațiile mele. Semnătura electronică are valabilitate juridică conform Regulamentului eIDAS și Legii 214/2024.";

  it("închiriere trimisă înainte de CT2, fără notă: textul nu pomenește protecția datelor, iar jurnalul îl păstrează întocmai", async () => {
    const doc = contract("rent_agreement", "Chiria se plateste lunar.", [["landlord", "Ana Exemplu"], ["tenant", "Ion Inventat"]], {});
    expect((await doc.open(1)).confirmation).toEqual({ version: "ct2-fara-comision-fara-gdpr", text: NO_GDPR });
    await expect(doc.sign(1)).rejects.toThrow(REFUSED);
    await doc.sign(1, { agreed: true, confirmationVersion: "ct2-fara-comision-fara-gdpr" });
    expect(journal(doc.id)[0]!.confirmation).toMatchObject({ version: "ct2-fara-comision-fara-gdpr", text: NO_GDPR });
    // Contractul trimis nu a primit nota.
    expect(mocks.tables["contracts"]![0]!["data"]).toEqual({});
  });

  it("aceeași închiriere cu nota anexată: textul întreg, fără „comisionul, ”", async () => {
    const doc = contract("rent_agreement", "Chiria se plateste lunar.", [["landlord", "Ana Exemplu"], ["tenant", "Ion Inventat"]]);
    expect((await doc.open(0)).confirmation).toEqual({ version: "ct1-fara-comision", text: SHORT });
  });

  it("nota salvată, dar neanexată (fără date din act), nu se numără; clauza din text se numără la orice tip", async () => {
    const bare = contract("loan_for_use", "Folosinta gratuita.", [["lender", "Ana Exemplu"], ["borrower", "Ion Inventat"]]);
    for (const row of mocks.tables["contract_parties"]!) row["cnp_enc"] = null;
    expect((await bare.open(1)).confirmation?.version).toBe("ct2-fara-comision-fara-gdpr");
    const clause = contract("reservation", "Art. 5 Comision. Art. 13 Informare privind protecția datelor (GDPR).", [["agent", "Andrei Agent"], ["client", "Ana Exemplu"]], {});
    expect((await clause.open(1)).confirmation).toEqual({ version: "ct1", text: FULL });
    expect((await clause.open(0)).confirmation).toBeNull();
  });
});

describe("semnăturile existente", () => {
  it("un link deja folosit rămâne refuzat ca înainte și rândul semnat nu se schimbă", async () => {
    const doc = contract("commission", "Comision 2%.", [["agent", "Andrei Agent"], ["client", "Ana Exemplu"]]);
    Object.assign(doc.party(1), { signed_at: "2026-12-20T10:00:00.000Z", signature_path: "vechi.png" });
    mocks.tables["contract_signature_tokens"]![1]!["used_at"] = "2026-12-20T10:00:00.000Z";
    const before = JSON.stringify(doc.party(1));
    expect((await doc.open(1)).confirmation).toBeNull();
    await expect(doc.sign(1, { agreed: true, confirmationVersion: "ct1" })).rejects.toThrow("Linkul a fost deja folosit.");
    expect(JSON.stringify(doc.party(1))).toBe(before);
    expect(journal(doc.id)).toHaveLength(0);
  });
});
