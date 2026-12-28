// DP1: două persoane pe aceeași parte — crearea pe server, lista și semnarea. Bază de date simulată în memorie,
// persoane fictive, fără rețea, fără AI și fără emailuri reale.
import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown>;
const mocks = vi.hoisted(() => ({ db: { current: null as unknown }, sent: [] as { to: string; partyId: string }[], logs: [] as unknown[], render: vi.fn() }));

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
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: new Proxy({}, { get: (_t, key) => (mocks.db.current as Record<string | symbol, unknown>)[key] }),
}));
vi.mock("@/lib/contracts/crypto.server", () => ({
  encryptPii: (value: string | undefined) => (value ? `criptat(${value.length})` : null),
  decryptPii: () => null,
}));
vi.mock("@/lib/contracts.functions", () => ({ CONTRACTS_BUCKET: "contract-documents", renderAndStorePdf: mocks.render }));
// CR4: documentul final îl face finalizarea, prin `pdf-store.server`; aici doar se numără și se dă o cale.
vi.mock("@/lib/contracts/pdf-store.server", () => ({
  CONTRACTS_BUCKET: "contract-documents",
  recordContractPdf: async () => undefined,
  storeFinalPdf: async (contractId: string) => {
    mocks.render(contractId);
    const db = mocks.db.current as ReturnType<typeof fakeDb>;
    const contract = db.tables["contracts"]!.find((row) => row["id"] === contractId)!;
    return { contract, stored: { path: `${String(contract["organization_id"])}/${contractId}/signed-proba.pdf`, kind: "signed", sizeBytes: 1 } };
  },
}));
vi.mock("@/lib/contracts/sign-document.server", async (original) => ({
  ...(await original<typeof import("./sign-document.server")>()),
  realSignDocumentDeps: async () => {
    const db = mocks.db.current as ReturnType<typeof fakeDb>;
    return {
      db, hash: (token: string) => `hash:${token}`, now: () => new Date("2026-12-28T12:00:00Z"),
      loadLink: async (hash: string) => {
        const token = db.tables["contract_signature_tokens"]!.find((row) => row["token_hash"] === hash);
        if (!token) return null;
        const parties = db.tables["contract_parties"]!.filter((row) => row["contract_id"] === token["contract_id"]);
        return {
          token, contract: db.tables["contracts"]!.find((row) => row["id"] === token["contract_id"]) ?? null,
          party: parties.find((row) => row["id"] === token["party_id"]) ?? null, parties,
        };
      },
      signUrl: async () => null, log: async () => undefined,
    };
  },
}));
vi.mock("@/lib/contracts/final-email.server", () => ({
  realFinalEmailDeps: async () => {
    const db = mocks.db.current as ReturnType<typeof fakeDb>;
    let n = 0;
    return {
      claim: async (contractId: string) => {
        const contract = db.tables["contracts"]!.find((row) => row["id"] === contractId)!;
        if (contract["status"] === "signed") return false;
        contract["status"] = "signed";
        return true;
      },
      newToken: () => `citire-${(n += 1)}`, hash: (token: string) => `hash:${token}`,
      saveReadLink: async (row: Row) => { db.tables["contract_signature_tokens"]!.push({ id: `read-${n}`, ...row }); },
      dropReadLink: async () => undefined,
      send: async (input: { to: string; partyId: string }) => { mocks.sent.push({ to: input.to, partyId: input.partyId }); return true; },
      log: async (entry: unknown) => { mocks.logs.push(entry); },
      linkUrl: (token: string) => `https://exemplu.test/semnare?t=${token}`, now: () => new Date("2026-12-28T12:00:00Z"),
    };
  },
}));

import { submitSignature } from "@/lib/contracts-sign.functions";
import { DUPLICATE_CNP, TOO_MANY_PERSONS, solidarityClause, LANDLORD_CREDITORS_CLAUSE } from "./co-parties";
import { listContractsCore } from "./core.server";
import { createContractInput } from "./create-input";
import { createContractCore } from "./create.server";
import { ANA, DAN, EVA, FIELDS, ION, MARA, ORG } from "./dp1-fixture";
import { STANDARD_CONTRACT_TEMPLATES } from "./standard-templates";
import { GDPR_NOTICE_STANDARD_BODY } from "./gdpr-notice";
import type { ContractKind } from "./templates";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const ORG_ID = id(900);
const AGENT = id(1);
const PROPERTY = id(50);
const TEMPLATE: Record<string, string> = { rent_agreement: id(20), exclusive_representation: id(21), commission: id(22), loan_for_use: id(23), viewing: id(24) };

/** Bază de date în memorie, cât folosesc crearea, lista și semnarea. */
function fakeDb(tables: Record<string, Row[]>) {
  let next = 1000;
  const value = (row: Row, column: string) => {
    const json = /^(\w+)->>(\w+)$/.exec(column);
    return json ? (row[json[1]!] as Row | undefined)?.[json[2]!] : row[column];
  };
  const from = (table: string) => {
    const rows = (tables[table] ??= []);
    const filters: ((row: Row) => boolean)[] = [];
    let op: "select" | "insert" | "update" | "delete" = "select";
    let payload: unknown;
    let sort: string | null = null;
    const run = () => {
      if (op === "insert") {
        const list = (Array.isArray(payload) ? payload : [payload]).map((row: Row) => ({ id: id((next += 1)), ...row }));
        rows.push(...list);
        return { data: list, error: null };
      }
      const hit = rows.filter((row) => filters.every((filter) => filter(row)));
      if (op === "update") hit.forEach((row) => Object.assign(row, payload));
      if (op === "delete") hit.forEach((row) => rows.splice(rows.indexOf(row), 1));
      return { data: sort ? [...hit].sort((a, b) => Number(a[sort!]) - Number(b[sort!])) : hit, error: null };
    };
    const query = {
      select: () => query,
      insert: (row: unknown) => { op = "insert"; payload = row; return query; },
      upsert: (row: unknown) => { op = "insert"; payload = row; return query; },
      update: (row: unknown) => { op = "update"; payload = row; return query; },
      delete: () => { op = "delete"; return query; },
      eq: (column: string, wanted: unknown) => { filters.push((row) => value(row, column) === wanted); return query; },
      in: (column: string, wanted: unknown[]) => { filters.push((row) => wanted.includes(value(row, column))); return query; },
      is: (column: string, wanted: unknown) => { filters.push((row) => (value(row, column) ?? null) === wanted); return query; },
      // CR4: `.not("status", "in", "(signed,cancelled)")` — scrierile condiționate de stare.
      not: (column: string, _operator: string, list: string) => { const out = list.replace(/[()]/g, "").split(","); filters.push((row) => !out.includes(String(value(row, column)))); return query; },
      neq: (column: string, wanted: unknown) => { filters.push((row) => value(row, column) !== wanted); return query; },
      or: () => query, ilike: () => query, limit: () => query,
      order: (column: string) => { if (column === "sign_order") sort = column; return query; },
      maybeSingle: async () => ({ data: run().data[0] ?? null, error: null }),
      single: async () => ({ data: run().data[0] ?? null, error: null }),
      then: (resolve: (result: unknown) => unknown, reject?: (reason: unknown) => unknown) => Promise.resolve(run()).then(resolve, reject),
    };
    return query;
  };
  return {
    tables, from,
    rpc: async (name: string) => ({ data: name === "current_org" ? ORG_ID : true, error: null }),
    storage: { from: () => ({ upload: async () => ({ error: null }) }) },
  };
}

function seed() {
  const db = fakeDb({
    contract_templates: [
      { id: TEMPLATE["rent_agreement"], kind: "rent_agreement", organization_id: null, is_active: true, body: "Conținutul juridic este completat dinamic." },
      { id: TEMPLATE["exclusive_representation"], kind: "exclusive_representation", organization_id: null, is_active: true, body: "Conținutul juridic este randat dinamic." },
      ...STANDARD_CONTRACT_TEMPLATES.map((item) => ({ id: TEMPLATE[item.kind], kind: item.kind, organization_id: null, is_active: true, body: item.body })),
      { id: id(29), kind: "gdpr_notice", organization_id: null, is_active: true, body: GDPR_NOTICE_STANDARD_BODY },
    ],
    organizations: [{ id: ORG_ID, ...ORG }],
    profiles: [{ id: AGENT, full_name: "Agent Demo", phone: "0700 000 010", email: "agent@exemplu.test" }],
    properties: [{ id: PROPERTY, organization_id: ORG_ID, title: "Apartament de proba", reference: "HB-TEST-77", address: "Str. Nicaieri nr. 11", city: "Orasul Test", county: "Judetul Demo", rooms: 2, price: 500, currency: "EUR", commission: "2" }],
    contracts: [], contract_parties: [], audit_logs: [], contact_identities: [], contract_signature_tokens: [], notifications: [],
  });
  mocks.db.current = db;
  return db;
}
const ctx = (db: ReturnType<typeof fakeDb>) => ({ supabase: db, userId: AGENT }) as never;

type Person = typeof ANA;
const as = (person: Person, role: string) => ({ ...person, role });
function request(kind: ContractKind, parties: ReturnType<typeof as>[], extra: Row = {}) {
  return createContractInput.parse({
    templateId: TEMPLATE[kind], kind, propertyId: PROPERTY, parties,
    ...(kind === "rent_agreement" ? { durationMonths: 12, startDate: "01.02.2026", destination: "locuinta", deposit: 500 } : {}),
    ...(kind === "exclusive_representation" ? { commission: "2", durationMonths: 6, negotiable: "DA", exclusiveProperty: { locality: "Orasul Test" } } : {}),
    ...(kind === "commission" || kind === "viewing" || kind === "loan_for_use" ? { fields: FIELDS, commission: "2% + TVA" } : {}),
    ...(kind === "viewing" ? { viewingPropertyIds: [PROPERTY] } : {}),
    ...extra,
  });
}
const CASES: Record<ContractKind, { one: ReturnType<typeof as>[]; two: ReturnType<typeof as>[]; clauses: number }> = {
  rent_agreement: { one: [as(ANA, "landlord"), as(ION, "tenant")], two: [as(ANA, "landlord"), as(MARA, "landlord"), as(ION, "tenant"), as(DAN, "tenant")], clauses: 2 },
  exclusive_representation: { one: [as(EVA, "agent"), as(ANA, "seller")], two: [as(EVA, "agent"), as(ANA, "seller"), as(MARA, "seller")], clauses: 1 },
  commission: { one: [as(EVA, "agent"), as(ANA, "client")], two: [as(EVA, "agent"), as(ANA, "client"), as(MARA, "client")], clauses: 1 },
  loan_for_use: { one: [as(ANA, "lender"), as(ION, "borrower")], two: [as(ANA, "lender"), as(MARA, "lender"), as(ION, "borrower"), as(DAN, "borrower")], clauses: 1 },
  viewing: { one: [as(EVA, "agent"), as(ANA, "client")], two: [as(EVA, "agent"), as(ANA, "client"), as(MARA, "client")], clauses: 1 },
};
const clauses = (body: string) => body.split(/r[aă]spund solidar/).length - 1 + (body.includes(LANDLORD_CREDITORS_CLAUSE) ? 1 : 0);

beforeEach(() => { mocks.sent.length = 0; mocks.logs.length = 0; mocks.render.mockReset(); });

describe("crearea pe server", () => {
  for (const kind of Object.keys(CASES) as ContractKind[]) {
    it(`${kind}: o persoană pe fiecare parte merge ca până acum; două au fiecare rândul ei`, async () => {
      const db = seed();
      const single = await createContractCore(ctx(db), request(kind, CASES[kind].one));
      const first = db.tables["contracts"]!.find((row) => row["id"] === single.id)!;
      expect(clauses(String(first["body"]))).toBe(0);
      expect(String(first["body"])).not.toMatch(/impreuna|împreună/);
      expect(db.tables["contract_parties"]!.filter((row) => row["contract_id"] === single.id)).toHaveLength(CASES[kind].one.length);

      const created = await createContractCore(ctx(db), request(kind, CASES[kind].two));
      const contract = db.tables["contracts"]!.find((row) => row["id"] === created.id)!;
      const rows = db.tables["contract_parties"]!.filter((row) => row["contract_id"] === created.id);
      expect(rows.map((row) => [row["role"], row["full_name"], row["sign_order"]])).toEqual(CASES[kind].two.map((party, index) => [party.role, party.fullName, index + 1]));
      // Fiecare persoană are datele ei, criptate, și nimic semnat.
      for (const row of rows) {
        expect(row["cnp_enc"]).toBe("criptat(13)");
        expect(row["signed_at"] ?? null).toBeNull();
      }
      const body = String(contract["body"]);
      for (const party of CASES[kind].two.filter((item) => item.role !== "agent")) for (const value of [party.fullName, party.cnp, party.idNumber, party.address]) expect(body).toContain(value);
      expect(body).toMatch(/impreuna "|împreună "/);
      expect(clauses(body)).toBe(CASES[kind].clauses);
      expect(body).not.toMatch(/\{\{(client|comodant|comodatar)/);
      // Jurnalul numără părțile și nu conține date de act.
      const log = JSON.stringify(db.tables["audit_logs"]);
      for (const party of CASES[kind].two) for (const value of [party.cnp, party.idNumber, party.idSeries]) expect(log).not.toContain(value);
      expect((db.tables["audit_logs"]!.at(-1)!["new_values"] as Row)["parties"]).toBe(CASES[kind].two.length);
    });
  }

  it("comodat cu doi comodanți și un comodatar: nicio clauză de răspundere sau de plată", async () => {
    const db = seed();
    const created = await createContractCore(ctx(db), request("loan_for_use", [as(ANA, "lender"), as(MARA, "lender"), as(ION, "borrower")]));
    const body = String(db.tables["contracts"]!.find((row) => row["id"] === created.id)!["body"]);
    expect(body).toContain('împreună "comodant"');
    expect(body).not.toMatch(/solidar|creditori/);
    expect(body).not.toContain(solidarityClause("comodatar", false));
  });

  it("trei persoane pe o parte: refuz, fără nimic scris", async () => {
    const db = seed();
    await expect(createContractCore(ctx(db), request("rent_agreement", [as(ANA, "landlord"), as(ION, "tenant"), as(DAN, "tenant"), as(MARA, "tenant")])))
      .rejects.toThrow(TOO_MANY_PERSONS);
    await expect(createContractCore(ctx(db), request("commission", [as(EVA, "agent"), as(ANA, "client"), as(MARA, "client"), as(DAN, "client")])))
      .rejects.toThrow(TOO_MANY_PERSONS);
    expect(db.tables["contracts"]).toHaveLength(0);
    expect(db.tables["contract_parties"]).toHaveLength(0);
  });

  it("același CNP de două ori în contract: refuz în română, fără CNP în mesaj, fără nimic scris", async () => {
    const db = seed();
    const sameSide = createContractCore(ctx(db), request("rent_agreement", [as(ANA, "landlord"), as(ION, "tenant"), as({ ...DAN, cnp: ION.cnp }, "tenant")]));
    await expect(sameSide).rejects.toThrow(DUPLICATE_CNP);
    const acrossSides = await createContractCore(ctx(db), request("loan_for_use", [as(ANA, "lender"), as({ ...ION, cnp: ANA.cnp }, "borrower")])).catch((error: Error) => error);
    expect(acrossSides).toBeInstanceOf(Error);
    expect((acrossSides as Error).message).toBe(DUPLICATE_CNP);
    expect((acrossSides as Error).message).not.toContain(ANA.cnp);
    expect(db.tables["contracts"]).toHaveLength(0);
    expect(db.tables["contract_parties"]).toHaveLength(0);
    expect(JSON.stringify(db.tables["audit_logs"])).not.toContain(ANA.cnp);
  });
});

describe("lista", () => {
  it("arată ambele persoane ale părții, în ordinea din contract, și numără toate semnăturile", async () => {
    const db = seed();
    const two = await createContractCore(ctx(db), request("rent_agreement", CASES.rent_agreement.two));
    const one = await createContractCore(ctx(db), request("commission", CASES.commission.one));
    const commission = await createContractCore(ctx(db), request("commission", CASES.commission.two));
    db.tables["contracts"]!.forEach((row, index) => { row["created_at"] = `2026-12-2${index}T10:00:00Z`; });
    const list = await listContractsCore(ctx(db), {});
    const row = (contractId: string) => list.find((item) => item.id === contractId)!;
    expect(row(two.id)).toMatchObject({ clientName: "Ana Exemplu și Mara Nascocita", partiesTotal: 4, partiesSigned: 0 });
    expect(row(commission.id)).toMatchObject({ clientName: "Ana Exemplu și Mara Nascocita", partiesTotal: 3 });
    expect(row(one.id)).toMatchObject({ clientName: "Ana Exemplu", partiesTotal: 2 });
  });
});

describe("semnarea", () => {
  const SIGNATURE = `data:image/png;base64,${"A".repeat(600)}`;
  async function signable() {
    const db = seed();
    const parties = CASES.rent_agreement.two.map((party, index) => (index === 3 ? { ...party, email: "" } : party));
    const { id: contractId } = await createContractCore(ctx(db), request("rent_agreement", parties));
    const contract = db.tables["contracts"]!.find((row) => row["id"] === contractId)!;
    Object.assign(contract, { status: "pending_signature", created_by: AGENT, document_path: null, signed_document_path: null });
    const rows = db.tables["contract_parties"]!.filter((row) => row["contract_id"] === contractId);
    rows.forEach((row, index) => db.tables["contract_signature_tokens"]!.push({
      id: `token-${index}`, contract_id: contractId, party_id: row["id"], token_hash: `hash:link-de-semnare-parte-${index}`, used_at: null, expires_at: "2027-01-03T12:00:00Z",
    }));
    const sign = (index: number) => submitSignature({ data: { token: `link-de-semnare-parte-${index}`, signaturePngBase64: SIGNATURE, agreed: true } });
    return { db, contract, rows, sign };
  }

  it("fiecare persoană semnează cu linkul ei; contractul rămâne parțial până la ultima semnătură, apoi devine complet", async () => {
    const { db, contract, rows, sign } = await signable();
    for (const index of [0, 2, 1]) {
      expect(await sign(index)).toEqual({ allSigned: false });
      expect(contract["status"]).toBe("partially_signed");
      expect(rows[index]!["signed_at"]).toBeTruthy();
      expect(rows[index]!["signature_path"]).toBe(`${ORG_ID}/${contract["id"]}/signatures/${rows[index]!["id"]}.png`);
    }
    expect(rows[3]!["signed_at"] ?? null).toBeNull();
    expect(mocks.sent).toHaveLength(0);
    // A doua semnare cu același link este refuzată.
    await expect(sign(0)).rejects.toThrow("Linkul a fost deja folosit.");

    expect(await sign(3)).toEqual({ allSigned: true });
    expect(contract["status"]).toBe("signed");
    expect(contract["signed_document_path"]).toBe(`${ORG_ID}/${String(contract["id"])}/signed-proba.pdf`);
    // Fiecare are dovada ei: semnătura, ora și adresa de rețea pe rândul propriu.
    expect(new Set(rows.map((row) => row["signature_path"])).size).toBe(4);
    for (const row of rows) expect(row["signature_ip"]).toBe("192.0.2.10");
    // Emailul cu documentul final ajunge la fiecare persoană care are email.
    expect(mocks.sent.map((item) => item.to)).toEqual([ANA.email, MARA.email, ION.email]);
    expect(mocks.logs.map((entry) => (entry as { values: { outcome: string } }).values.outcome)).toEqual(["sent", "sent", "sent", "skipped_no_email"]);
    expect(mocks.render).toHaveBeenCalledTimes(4);
    expect(db.tables["notifications"]!.map((row) => row["title"])).toEqual([
      "Document semnat de o parte", "Document semnat de o parte", "Document semnat de o parte", "Document semnat de toate părțile",
    ]);
  });
});
