// MB3 — operațiile „Contracte” ale aplicației de telefon. Date fictive, bază de date simulată în memorie,
// fără rețea, AI sau emailuri reale (trimiterea este simulată).
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ active: vi.fn(), render: vi.fn(), email: vi.fn(), admin: { current: null as unknown } }));
vi.mock("@/lib/org-access.server", () => ({ assertOrgActive: mocks.active }));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: new Proxy({}, { get: (_t, key) => (mocks.admin.current as Record<string | symbol, unknown>)[key] }),
}));
vi.mock("@/lib/contracts/crypto.server", () => {
  let n = 0;
  return {
    decryptPii: (value: string | null) => (value ? `clar-${value}` : null),
    newSignatureToken: () => `token-fictiv-${++n}`,
    // O amprentă diferită pentru fiecare token, fără tokenul în clar.
    sha256Hex: (value: string) => `amprenta:${[...value].reverse().join("")}`,
  };
});
vi.mock("@/lib/contracts.functions", () => ({ renderAndStorePdf: mocks.render }));
vi.mock("@lovable.dev/email-js", () => ({ sendLovableEmail: mocks.email }));

import { ContractDetail, ContractDocument, ContractList, ContractReview, ContractSignHere, ContractSignLinks } from "./api-schemas/mobile";
import { ContractBilingualError } from "./contracts/bilingual";
import { statusAfterLinkRequest } from "./contracts/sign-document";
import { realSignDocumentDeps, resolveSignLink } from "./contracts/sign-document.server";
import { TRANSLATION_NOT_VERIFIED } from "./contracts/translation-edit";
import { MOBILE_CONTRACT_SIGNERS_CHANGED, MOBILE_CONTRACT_TRANSLATION_STALE } from "./mobile-contracts";
import { mobileContract, mobileContractCancel, mobileContractDocument, mobileContractReview, mobileContracts, mobileContractSend, mobileContractSignHere } from "./mobile-contracts.server";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const ORG = id(900);
const OTHER_ORG = id(901);
const AGENT = id(1);
const COLLEAGUE = id(2);
const ADMIN = id(3);
const STRANGER = id(4);
const PROPERTY = id(50);
const C = { own: id(10), colleague: id(11), foreign: id(12), bilingual: id(13), partial: id(14), signed: id(15), cancelled: id(16), four: id(17) };
const P = { ownAgent: id(100), ownClient: id(101), biClient: id(102), partSigned: id(103), partWaiting: id(104), doneA: id(105), doneB: id(106), ownerA: id(110), ownerB: id(111), tenantA: id(112), tenantB: id(113) };

type Row = Record<string, unknown>;
type Store = Record<string, Row[]>;

const BODY = "CONTRACT DE INCHIRIERE\n\nArt. 1 Chiria este de 450 EUR.\n\n| Referință | Adresă | Preț |\n| --- | --- | --- |\n| HB-1 | Strada Fictivă 1 | 450 EUR |\n";
const BI_BODY = "Art. 1 Chiria este de 450 EUR.\n\nArt. 2 Durata este de 12 luni.";
const translation = { language: "en", promptVersion: 1, labels: {}, body: { paragraphs: [
  { ro: "Art. 1 Chiria este de 450 EUR.", translated: "Art. 1 The rent is 450 EUR." },
  { ro: "", translated: "" },
  { ro: "Art. 2 Durata este de 12 luni.", translated: "Art. 2 The term is 12 months." },
] } };

const contract = (cid: string, over: Row = {}): Row => ({
  id: cid, organization_id: ORG, created_by: AGENT, assigned_to: null, number: "CT-2026-0001", doc_series: null, doc_number: null, kind: "rent_agreement",
  title: "Contract fictiv", status: "draft", body: BODY, price: 450, currency: "EUR", commission: null, duration_days: 365,
  created_at: "2026-12-20T09:00:00.123456+00:00", sent_at: null, signed_at: null, document_path: null, signed_document_path: null, property_id: null, contact_id: null, lead_id: null, data: {}, ...over,
});
const party = (pid: string, contractId: string, over: Row = {}): Row => ({
  id: pid, contract_id: contractId, role: "tenant", full_name: "Persoană Fictivă", email: null, phone: "0700 000 001", address: "Strada Fictivă 1",
  cnp_enc: "CNPCRIPTAT", id_series_enc: "SERIECRIPTATA", id_number_enc: "NUMARCRIPTAT", id_issuer: null, id_issued_on: null, birth_date: null, citizenship: null,
  signed_at: null, signature_ip: null, sign_order: 1, ...over,
});

function seed(): Store {
  return {
    contracts: [
      contract(C.own, { property_id: PROPERTY }),
      contract(C.colleague, { created_by: COLLEAGUE, title: "Contract coleg", kind: "exclusive_representation", doc_series: "CM", doc_number: 12, created_at: "2026-12-21T09:00:00+00:00" }),
      contract(C.foreign, { organization_id: OTHER_ORG, created_by: STRANGER, title: "Contract altă agenție" }),
      contract(C.bilingual, { title: "Contract bilingv", body: BI_BODY, data: { secondLanguage: "en", translation }, created_at: "2026-12-22T09:00:00+00:00" }),
      contract(C.partial, { title: "Contract parțial", status: "partially_signed", sent_at: "2026-12-23T09:00:00+00:00", created_at: "2026-12-23T08:00:00+00:00" }),
      contract(C.signed, { title: "Contract semnat", status: "signed", signed_at: "2026-12-24T10:00:00+00:00", created_at: "2026-12-24T08:00:00+00:00", signed_document_path: `${ORG}/${C.signed}/signed-2.pdf` }),
      contract(C.cancelled, { title: "Contract anulat", status: "cancelled", created_at: "2026-12-25T08:00:00+00:00" }),
    ],
    contract_parties: [
      party(P.ownAgent, C.own, { role: "agent", full_name: "Agent Fictiv", sign_order: 2, cnp_enc: null, id_series_enc: null, id_number_enc: null }),
      party(P.ownClient, C.own, { email: "client@example.com" }),
      party(P.biClient, C.bilingual),
      party(P.partSigned, C.partial, { signed_at: "2026-12-23T10:00:00+00:00", signature_ip: "203.0.113.9" }),
      party(P.partWaiting, C.partial, { role: "landlord", full_name: "Proprietar Fictiv", sign_order: 2 }),
      party(P.doneA, C.signed, { signed_at: "2026-12-24T09:00:00+00:00" }),
      party(P.doneB, C.signed, { role: "landlord", signed_at: "2026-12-24T10:00:00+00:00", sign_order: 2 }),
    ],
    contract_signature_tokens: [
      { id: id(200), contract_id: C.partial, party_id: P.partWaiting, token_hash: "hash-vechi", used_at: null, expires_at: "2999-01-01T00:00:00+00:00" },
    ],
    contract_documents: [
      { id: id(300), contract_id: C.signed, kind: "draft", storage_path: `${ORG}/${C.signed}/draft-1.pdf`, created_at: "2026-12-24T08:30:00+00:00" },
      { id: id(301), contract_id: C.signed, kind: "signed", storage_path: `${ORG}/${C.signed}/signed-2.pdf`, created_at: "2026-12-24T10:00:01+00:00" },
    ],
    properties: [{ id: PROPERTY, title: "Apartament fictiv", reference: "HB-1" }],
    profiles: [{ id: AGENT, full_name: "Agent Fictiv", email: "agent@example.com" }, { id: ADMIN, full_name: "Admin Fictiv", email: "admin@example.com" }],
    audit_logs: [],
  };
}

/** Client fals peste tabelele din memorie. `visible` ține locul RLS-ului pe `contracts` pentru clientul apelantului. */
function client(store: Store, options: { visible?: (row: Row) => boolean; isAdmin?: boolean } = {}) {
  const reads: string[] = [];
  const from = (table: string) => {
    const filters: ((row: Row) => boolean)[] = [];
    let mode: "select" | "update" | "delete" = "select";
    let patch: Row = {};
    let sort: { column: string; ascending: boolean } | null = null;
    let cap = Infinity;
    const rows = () => (store[table] ?? []).filter((row) => (table === "contracts" && options.visible ? options.visible(row) : true) && filters.every((test) => test(row)));
    const run = () => {
      // CR4: scrierile condiționate citesc rândurile schimbate (`.select("id")`).
      if (mode === "update") { const hit = rows(); for (const row of hit) Object.assign(row, patch); return { data: hit, error: null }; }
      if (mode === "delete") { const gone = new Set(rows()); store[table] = (store[table] ?? []).filter((row) => !gone.has(row)); return { data: null, error: null }; }
      reads.push(table);
      const found = [...rows()];
      if (sort) { const { column, ascending } = sort; found.sort((a, b) => String(a[column]).localeCompare(String(b[column])) * (ascending ? 1 : -1)); }
      return { data: found.slice(0, cap), error: null };
    };
    const q: Record<string, unknown> = {
      select: () => q,
      eq: (column: string, value: unknown) => { filters.push((row) => row[column] === value); return q; },
      in: (column: string, values: unknown[]) => { filters.push((row) => values.includes(row[column])); return q; },
      is: (column: string, value: unknown) => { filters.push((row) => (row[column] ?? null) === value); return q; },
      not: (column: string, _operator: string, list: string) => { const out = list.replace(/[()]/g, "").split(","); filters.push((row) => !out.includes(String(row[column]))); return q; },
      ilike: (column: string, pattern: string) => { const needle = pattern.replace(/%/g, "").toLowerCase(); filters.push((row) => String(row[column]).toLowerCase().includes(needle)); return q; },
      order: (column: string, how?: { ascending?: boolean }) => { sort = { column, ascending: how?.ascending !== false }; return q; },
      limit: (n: number) => { cap = n; return q; },
      update: (values: Row) => { mode = "update"; patch = values; return q; },
      delete: () => { mode = "delete"; return q; },
      insert: async (row: Row) => { (store[table] ??= []).push({ ...row }); return { data: null, error: null }; },
      maybeSingle: async () => { const { data } = run(); return { data: (data as Row[] | null)?.[0] ?? null, error: null }; },
      single: async () => { const { data } = run(); return { data: (data as Row[] | null)?.[0] ?? null, error: null }; },
      then: (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) => Promise.resolve(run()).then(resolve, reject),
    };
    return q;
  };
  const signedUrl = vi.fn(async (path: string, seconds: number) => ({ data: { signedUrl: `https://files.example.com/${path}?sig=SEMNATURA-TEMPORARA&s=${seconds}` }, error: null }));
  const rpc = vi.fn(async (name: string) => ({ data: name === "is_org_admin" ? options.isAdmin === true : null, error: null }));
  return { db: { from, rpc, storage: { from: () => ({ createSignedUrl: signedUrl }) } } as never, reads, signedUrl };
}

/** RLS-ul de pe site, pe scurt: agentul vede ce a creat sau ce i s-a atribuit, administratorul tot ce e al agenției lui. */
const agentSees = (user: string) => (row: Row) => row["organization_id"] === ORG && (row["created_by"] === user || row["assigned_to"] === user);
const adminSees = (row: Row) => row["organization_id"] === ORG;

let store: Store;
let server: ReturnType<typeof client>;
const asAgent = () => client(store, { visible: agentSees(AGENT) });
const asAdmin = () => client(store, { visible: adminSees, isAdmin: true });
const asStranger = () => client(store, { visible: (row) => row["organization_id"] === OTHER_ORG });
const refused = (promise: Promise<unknown>) => promise.then(() => null, (problem: { status?: number; message?: string }) => ({ status: problem.status, message: problem.message }));
const stored = (table: string, rowId: string) => store[table]!.find((row) => row["id"] === rowId)!;

beforeEach(() => {
  vi.clearAllMocks();
  store = seed();
  server = client(store);
  mocks.admin.current = server.db;
  mocks.active.mockResolvedValue(undefined);
  mocks.render.mockImplementation(async (contractId: string) => ({ path: `${ORG}/${contractId}/draft-9.pdf`, kind: "draft" }));
  mocks.email.mockResolvedValue({ ok: true });
  process.env["LOVABLE_API_KEY"] = "cheie-de-test";
});

describe("accesul", () => {
  it("agenție inactivă: fiecare operație refuză cu 403 și nu citește nimic", async () => {
    mocks.active.mockRejectedValue(new Error("ORG_SUSPENDED: Contul agenției este suspendat."));
    const caller = asAgent();
    for (const run of [
      () => mobileContracts(caller.db, AGENT, {}),
      () => mobileContract(caller.db, AGENT, C.own),
      () => mobileContractDocument(caller.db, AGENT, C.own),
      () => mobileContractSend(caller.db, AGENT, C.own, [P.ownClient]),
      () => mobileContractSignHere(caller.db, AGENT, C.own, P.ownClient),
      () => mobileContractReview(caller.db, AGENT, C.bilingual, true),
      () => mobileContractCancel(caller.db, AGENT, C.own),
    ]) expect(await refused(run())).toEqual({ status: 403, message: "Contul agenției este suspendat." });
    expect(caller.reads).toEqual([]);
    expect(server.reads).toEqual([]);
    expect(mocks.render).not.toHaveBeenCalled();
    expect(stored("contracts", C.own)["status"]).toBe("draft");
  });

  it("agentul vede doar contractele lui, administratorul pe toate ale agenției, iar lista se citește prin clientul apelantului", async () => {
    const agent = asAgent();
    const mine = ContractList.parse(await mobileContracts(agent.db, AGENT, {}));
    expect(mine.contracts.map((c) => c.id)).not.toContain(C.colleague);
    expect(mine.contracts.map((c) => c.id)).not.toContain(C.foreign);
    expect(mine.contracts).toHaveLength(5);
    expect(agent.reads).toContain("contracts");
    expect(server.reads).toEqual([]);

    const all = ContractList.parse(await mobileContracts(asAdmin().db, ADMIN, {}));
    expect(all.contracts.map((c) => c.id)).toContain(C.colleague);
    expect(all.contracts.map((c) => c.id)).not.toContain(C.foreign);
    expect(all.contracts).toHaveLength(6);
  });

  it("contractul unui coleg sau al altei agenții nu există pentru apelant, la nicio operație", async () => {
    const gone = { status: 404, message: "Contractul nu există sau nu ai acces la el." };
    for (const target of [C.colleague, C.foreign]) {
      const agent = asAgent();
      expect(await refused(mobileContract(agent.db, AGENT, target))).toEqual(gone);
      expect(await refused(mobileContractDocument(agent.db, AGENT, target))).toEqual(gone);
      expect(await refused(mobileContractSend(agent.db, AGENT, target, [P.ownClient]))).toEqual(gone);
      expect(await refused(mobileContractReview(agent.db, AGENT, target, true))).toEqual(gone);
      expect(await refused(mobileContractCancel(agent.db, AGENT, target))).toEqual(gone);
    }
    expect(await refused(mobileContract(asStranger().db, STRANGER, C.own))).toEqual(gone);
    expect(await refused(mobileContractCancel(asStranger().db, STRANGER, C.own))).toEqual(gone);
    expect(stored("contracts", C.own)["status"]).toBe("draft");
    expect(mocks.render).not.toHaveBeenCalled();
    // Administratorul agenției îl deschide pe al colegului.
    expect((await mobileContract(asAdmin().db, ADMIN, C.colleague)).title).toBe("Contract coleg");
  });
});

describe("lista", () => {
  it("rândul are tipul, părțile, proprietatea, data, starea și numărul ca pe site", async () => {
    const out = ContractList.parse(await mobileContracts(asAdmin().db, ADMIN, {}));
    expect(out.contracts.map((c) => c.title)).toEqual(["Contract anulat", "Contract semnat", "Contract parțial", "Contract bilingv", "Contract coleg", "Contract fictiv"]);
    expect(out.contracts.find((c) => c.id === C.own)).toEqual({
      id: C.own, title: "Contract fictiv", kind: "rent_agreement", kindLabel: "Contract de închiriere", status: "draft", statusLabel: "Ciornă", statusTone: "neutral",
      number: "CT-2026-0001", clientName: "Persoană Fictivă", propertyTitle: "Apartament fictiv", createdAt: "2026-12-20T09:00:00.123456+00:00", signedAt: null,
      partiesTotal: 2, partiesSigned: 0,
    });
    expect(out.contracts.find((c) => c.id === C.colleague)?.number).toBe("CT-2026-0001 · seria CM nr. 12");
    expect(out.contracts.find((c) => c.id === C.partial)).toMatchObject({ statusLabel: "Parțial semnat", statusTone: "info", partiesTotal: 2, partiesSigned: 1 });
    expect(out.statuses.map((s) => s.label)).toEqual(["Ciornă", "În așteptare", "Parțial semnat", "Semnat complet", "Anulat"]);
    expect(out.kinds[0]).toEqual({ value: "rent_agreement", label: "Contract de închiriere" });
    expect(out.truncated).toBe(false);
  });

  it("căutarea după titlu și filtrele după tip și stare; o valoare necunoscută nu filtrează", async () => {
    const admin = asAdmin();
    expect((await mobileContracts(admin.db, ADMIN, { q: "  BILINGV " })).contracts.map((c) => c.id)).toEqual([C.bilingual]);
    expect((await mobileContracts(admin.db, ADMIN, { status: "signed" })).contracts.map((c) => c.id)).toEqual([C.signed]);
    expect((await mobileContracts(admin.db, ADMIN, { kind: "exclusive_representation" })).contracts.map((c) => c.id)).toEqual([C.colleague]);
    expect((await mobileContracts(admin.db, ADMIN, { kind: "rent_agreement", status: "cancelled" })).contracts.map((c) => c.id)).toEqual([C.cancelled]);
    expect((await mobileContracts(admin.db, ADMIN, { status: "necunoscut" })).contracts).toHaveLength(6);
    expect((await mobileContracts(admin.db, ADMIN, { q: "nimic de găsit" })).contracts).toEqual([]);
  });
});

describe("fișa", () => {
  it("contract simplu: date principale, părți, text de citit, fără date de act", async () => {
    const out = ContractDetail.parse(await mobileContract(asAgent().db, AGENT, C.own));
    expect(out).toMatchObject({
      title: "Contract fictiv", statusLabel: "Ciornă", price: 450, currency: "EUR", durationDays: 365, language: null, translation: null, gdprNotice: null, inventory: null,
      property: { id: PROPERTY, title: "Apartament fictiv", reference: "HB-1" }, send: { possible: true, refusal: null }, canCancel: true,
    });
    expect(out.text).toEqual([
      { ro: "CONTRACT DE INCHIRIERE", translated: null }, { ro: "", translated: null }, { ro: "Art. 1 Chiria este de 450 EUR.", translated: null }, { ro: "", translated: null },
      { ro: "Referință · Adresă · Preț", translated: null }, { ro: "HB-1 · Strada Fictivă 1 · 450 EUR", translated: null },
    ]);
    expect(out.parties).toEqual([
      { id: P.ownClient, roleLabel: "Chiriaș", fullName: "Persoană Fictivă", email: "client@example.com", phone: "0700 000 001", state: "waiting", stateLabel: "În așteptare", signedAt: null, linkExpiresAt: null, canSend: true, canSignHere: true },
      { id: P.ownAgent, roleLabel: "Agent", fullName: "Agent Fictiv", email: null, phone: "0700 000 001", state: "waiting", stateLabel: "În așteptare", signedAt: null, linkExpiresAt: null, canSend: true, canSignHere: true },
    ]);
    const sent = JSON.stringify(await mobileContract(asAgent().db, AGENT, C.own));
    for (const secret of ["CRIPTAT", "clar-", "cnp", "idSeries", "idNumber", "••"]) expect(sent).not.toContain(secret);
    // Deschiderea fișei nu cere datele de act, deci nu lasă urmă de „date de act văzute”.
    expect(store["audit_logs"]).toEqual([]);
  });

  it("contract bilingv: a doua limbă, textul în ambele limbi și avertismentul de pe site", async () => {
    const out = ContractDetail.parse(await mobileContract(asAgent().db, AGENT, C.bilingual));
    expect(out.language).toEqual({ code: "en", name: "Engleză", label: "Română + engleză" });
    expect(out.translation).toEqual({ verified: false, verifiedByName: null, verifiedAt: null, canVerify: true, locked: false, problem: null });
    expect(out.text).toEqual([
      { ro: "Art. 1 Chiria este de 450 EUR.", translated: "Art. 1 The rent is 450 EUR." }, { ro: "", translated: null },
      { ro: "Art. 2 Durata este de 12 luni.", translated: "Art. 2 The term is 12 months." },
    ]);
    expect(out.send).toEqual({ possible: true, refusal: TRANSLATION_NOT_VERIFIED });
  });

  it("traducere care nu mai corespunde textului: se spune de ce și textul rămâne doar în română", async () => {
    stored("contracts", C.bilingual)["body"] = `${BI_BODY}\nArt. 3 Rând adăugat.`;
    const out = await mobileContract(asAgent().db, AGENT, C.bilingual);
    expect(out.translation?.problem).toBe(MOBILE_CONTRACT_TRANSLATION_STALE);
    expect(out.text.every((row) => row.translated === null)).toBe(true);
    expect(out.text.at(-1)?.ro).toBe("Art. 3 Rând adăugat.");
  });

  it("semnat parțial și semnat complet: starea fiecărei semnături", async () => {
    const partial = ContractDetail.parse(await mobileContract(asAgent().db, AGENT, C.partial));
    expect(partial.parties.map((p) => [p.fullName, p.state, p.stateLabel, p.canSend])).toEqual([
      ["Persoană Fictivă", "signed", "Semnat", false], ["Proprietar Fictiv", "link", "Link trimis", true],
    ]);
    expect(partial).toMatchObject({ partiesSigned: 1, partiesTotal: 2, canCancel: true, send: { possible: true, refusal: null } });
    expect(partial.parties[1]?.linkExpiresAt).toBe("2999-01-01T00:00:00+00:00");
    const done = ContractDetail.parse(await mobileContract(asAgent().db, AGENT, C.signed));
    expect(done).toMatchObject({ statusLabel: "Semnat complet", statusTone: "success", partiesSigned: 2, partiesTotal: 2, canCancel: false, send: { possible: false, refusal: null } });
    expect(done.parties.every((p) => p.state === "signed" && !p.canSend)).toBe(true);
    const cancelled = await mobileContract(asAgent().db, AGENT, C.cancelled);
    expect(cancelled).toMatchObject({ canCancel: false, send: { possible: false } });
  });
});

describe("trimiterea la semnat", () => {
  it("contract bilingv fără bifă: refuzat cu textul de pe site, fără PDF, link sau email", async () => {
    expect(await refused(mobileContractSend(asAgent().db, AGENT, C.bilingual, [P.biClient]))).toEqual({ status: 409, message: TRANSLATION_NOT_VERIFIED });
    expect(mocks.render).not.toHaveBeenCalled();
    expect(mocks.email).not.toHaveBeenCalled();
    expect(store["contract_signature_tokens"]).toHaveLength(1);
    expect(stored("contracts", C.bilingual)["status"]).toBe("draft");
  });

  it("cu bifa pusă, contractul bilingv pleacă la semnat", async () => {
    const caller = asAgent();
    const review = ContractReview.parse(await mobileContractReview(caller.db, AGENT, C.bilingual, true));
    expect(review).toMatchObject({ verified: true, verifiedByName: "Agent Fictiv" });
    expect((await mobileContract(caller.db, AGENT, C.bilingual)).send.refusal).toBeNull();
    const out = ContractSignLinks.parse(await mobileContractSend(caller.db, AGENT, C.bilingual, [P.biClient]));
    expect(out.links).toEqual([{ partyId: P.biClient, fullName: "Persoană Fictivă", email: null, url: expect.stringMatching(/^https:\/\/crm\.habitoo\.ro\/semnare\?t=token-fictiv-\d+$/) }]);
    expect(stored("contracts", C.bilingual)).toMatchObject({ status: "pending_signature" });
    expect(mocks.render).toHaveBeenCalledWith(C.bilingual, AGENT);
    // După trimitere, bifa nu se mai poate schimba.
    expect(await refused(mobileContractReview(caller.db, AGENT, C.bilingual, false))).toMatchObject({ status: 409 });
    expect((await mobileContract(caller.db, AGENT, C.bilingual)).translation).toMatchObject({ verified: true, canVerify: false, locked: true });
  });

  it("contract simplu: un link per semnatar ales, tokenul salvat doar ca amprentă, emailul simulat, jurnalul fără link", async () => {
    const out = await mobileContractSend(asAgent().db, AGENT, C.own, [P.ownClient, P.ownClient]);
    expect(out.links).toHaveLength(1);
    const token = new URL(out.links[0]!.url).searchParams.get("t")!;
    const saved = store["contract_signature_tokens"]!.filter((row) => row["contract_id"] === C.own);
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({ party_id: P.ownClient, token_hash: `amprenta:${[...token].reverse().join("")}` });
    expect(JSON.stringify(saved)).not.toContain(token);
    expect(mocks.email).toHaveBeenCalledTimes(1);
    expect(mocks.email.mock.calls[0]?.[0]).toMatchObject({ to: "client@example.com" });
    const journal = JSON.stringify(store["audit_logs"]);
    expect(journal).toContain("contract.sent_for_signature");
    expect(journal).not.toContain(token);
    expect(journal).not.toContain("semnare");
    // Linkul nu poate fi citit mai târziu: fișa spune doar că a fost trimis.
    const after = await mobileContract(asAgent().db, AGENT, C.own);
    expect(after.parties.find((p) => p.id === P.ownClient)).toMatchObject({ state: "link", stateLabel: "Link trimis" });
    expect(JSON.stringify(after)).not.toContain(token);
  });

  it("o parte care a semnat deja, o parte din alt contract sau un contract anulat sunt refuzate înainte de orice scriere", async () => {
    const changed = { status: 409, message: MOBILE_CONTRACT_SIGNERS_CHANGED };
    expect(await refused(mobileContractSend(asAgent().db, AGENT, C.partial, [P.partSigned]))).toEqual(changed);
    expect(await refused(mobileContractSend(asAgent().db, AGENT, C.own, [P.partWaiting]))).toEqual(changed);
    expect(await refused(mobileContractSend(asAgent().db, AGENT, C.signed, [P.doneA]))).toEqual(changed);
    expect(await refused(mobileContractSend(asAgent().db, AGENT, C.cancelled, [P.ownClient]))).toEqual({ status: 409, message: "Contractul este anulat." });
    expect(mocks.render).not.toHaveBeenCalled();
    expect(mocks.email).not.toHaveBeenCalled();
    expect(stored("contracts", C.partial)["status"]).toBe("partially_signed");
  });
});

describe("semnarea pe loc (MB5)", () => {
  const tokenOf = (url: string) => new URL(url).searchParams.get("t")!;
  /** Ce vede pagina de semnare pentru un link: aceeași regulă pe care o folosește și la semnare. */
  const linkState = async (url: string) => (await resolveSignLink(await realSignDocumentDeps(), tokenOf(url))).access;
  /** Ce scrie pagina de semnare când partea semnează (semnarea însăși rămâne a paginii, nu se rescrie aici). */
  const signThrough = (url: string, partyId: string) => {
    const hash = `amprenta:${[...tokenOf(url)].reverse().join("")}`;
    const token = store["contract_signature_tokens"]!.find((row) => row["token_hash"] === hash)!;
    expect(token["party_id"]).toBe(partyId);
    token["used_at"] = "2026-12-28T10:00:00+00:00";
    stored("contract_parties", partyId)["signed_at"] = "2026-12-28T10:00:00+00:00";
  };
  const partyOf = async (contractId: string, partyId: string) => (await mobileContract(asAgent().db, AGENT, contractId)).parties.find((p) => p.id === partyId)!;

  it("o parte: linkul paginii de semnare, fără email, cu tokenul doar ca amprentă și jurnalul fără link", async () => {
    expect(await partyOf(C.own, P.ownClient)).toMatchObject({ canSignHere: true, canSend: true });
    const out = ContractSignHere.parse(await mobileContractSignHere(asAgent().db, AGENT, C.own, P.ownClient));
    expect(out.url).toMatch(/^https:\/\/crm\.habitoo\.ro\/semnare\?t=token-fictiv-\d+$/);
    expect(Object.keys(out)).toEqual(["url"]);
    // Partea are email, dar la semnarea pe loc linkul nu pleacă pe email.
    expect(mocks.email).not.toHaveBeenCalled();
    expect(mocks.render).toHaveBeenCalledWith(C.own, AGENT);
    const saved = store["contract_signature_tokens"]!.filter((row) => row["contract_id"] === C.own);
    expect(saved).toHaveLength(1);
    expect(JSON.stringify(saved)).not.toContain(tokenOf(out.url));
    const journal = JSON.stringify(store["audit_logs"]);
    expect(journal).toContain("in_person");
    expect(journal).not.toContain(tokenOf(out.url));
    expect(journal).not.toContain("semnare?");
    expect(await linkState(out.url)).toMatchObject({ state: "ready", canSign: true });
    expect(stored("contracts", C.own)["status"]).toBe("pending_signature");
  });

  it("trimiterea prin link trimite emailul ca până acum", async () => {
    await mobileContractSend(asAgent().db, AGENT, C.own, [P.ownClient]);
    expect(mocks.email).toHaveBeenCalledTimes(1);
    expect(mocks.email.mock.calls[0]?.[0]).toMatchObject({ to: "client@example.com", subject: "Semnează documentul: Contract fictiv" });
  });

  it("reluare după închidere: linkul nou merge, cel vechi este refuzat, iar partea are un singur link", async () => {
    const first = await mobileContractSignHere(asAgent().db, AGENT, C.own, P.ownClient);
    // Pagina a fost închisă fără semnătură: partea rămâne nesemnată și poate relua.
    expect(await partyOf(C.own, P.ownClient)).toMatchObject({ state: "link", canSignHere: true, signedAt: null });
    const second = await mobileContractSignHere(asAgent().db, AGENT, C.own, P.ownClient);
    expect(second.url).not.toBe(first.url);
    expect(await linkState(first.url)).toEqual({ state: "invalid", canRead: false, canSign: false });
    expect(await linkState(second.url)).toMatchObject({ state: "ready", canSign: true });
    expect(store["contract_signature_tokens"]!.filter((row) => row["party_id"] === P.ownClient)).toHaveLength(1);
    // Și linkul trimis pe email mai devreme este înlocuit de cel cerut pe loc, și invers.
    const mailed = await mobileContractSend(asAgent().db, AGENT, C.own, [P.ownClient]);
    expect(await linkState(second.url)).toMatchObject({ state: "invalid" });
    expect(await linkState(mailed.links[0]!.url)).toMatchObject({ state: "ready" });
  });

  it("două părți: fiecare cu linkul ei; semnarea uneia nu atinge linkul sau semnătura celeilalte", async () => {
    const client = await mobileContractSignHere(asAgent().db, AGENT, C.own, P.ownClient);
    const agent = await mobileContractSignHere(asAgent().db, AGENT, C.own, P.ownAgent);
    expect(await linkState(client.url)).toMatchObject({ state: "ready" });
    expect(await linkState(agent.url)).toMatchObject({ state: "ready" });
    signThrough(client.url, P.ownClient);
    expect(await linkState(agent.url)).toMatchObject({ state: "ready", canSign: true });
    expect(await linkState(client.url)).toEqual({ state: "signed", canRead: true, canSign: false });
    expect(await partyOf(C.own, P.ownClient)).toMatchObject({ state: "signed", canSignHere: false, canSend: false });
    expect(await partyOf(C.own, P.ownAgent)).toMatchObject({ state: "link", canSignHere: true });
    // Cine a semnat nu mai primește link.
    expect(await refused(mobileContractSignHere(asAgent().db, AGENT, C.own, P.ownClient))).toEqual({ status: 409, message: MOBILE_CONTRACT_SIGNERS_CHANGED });
  });

  /** DP2: un contract cu două persoane pe fiecare parte, adăugat doar pentru testele lui. */
  const withFour = () => {
    store["contracts"]!.push(contract(C.four, { title: "Contract cu patru semnatari", created_at: "2026-12-19T08:00:00+00:00" }));
    store["contract_parties"]!.push(
      party(P.ownerA, C.four, { role: "landlord", full_name: "Ana Exemplu", email: "ana@example.com", sign_order: 1 }),
      party(P.ownerB, C.four, { role: "landlord", full_name: "Mara Născocită", sign_order: 2 }),
      party(P.tenantA, C.four, { role: "tenant", full_name: "Ion Fictiv", email: "ion@example.com", sign_order: 3 }),
      party(P.tenantB, C.four, { role: "tenant", full_name: "Dan Imaginar", sign_order: 4 }),
    );
  };

  it("patru persoane, pe rând: fiecare are rândul și linkul ei, iar fișa spune după fiecare cine a mai rămas (DP2)", async () => {
    withFour();
    const order = [P.ownerA, P.ownerB, P.tenantA, P.tenantB];
    const names = ["Ana Exemplu", "Mara Născocită", "Ion Fictiv", "Dan Imaginar"];
    const read = async () => ContractDetail.parse(await mobileContract(asAgent().db, AGENT, C.four));
    const start = await read();
    // Lista și fișa arată ambele persoane ale părții; fiecare persoană are rândul ei, cu calitatea ei.
    expect(start.clientName).toBe("Ana Exemplu și Mara Născocită");
    expect(ContractList.parse(await mobileContracts(asAgent().db, AGENT, {})).contracts.find((c) => c.id === C.four)).toMatchObject({ clientName: "Ana Exemplu și Mara Născocită", partiesTotal: 4, partiesSigned: 0 });
    expect(start.parties.map((p) => [p.id, p.fullName, p.roleLabel, p.canSend, p.canSignHere])).toEqual(order.map((pid, i) => [pid, names[i], i < 2 ? "Proprietar" : "Chiriaș", true, true]));
    const seen = new Set<string>();
    for (const [i, pid] of order.entries()) {
      const { url } = ContractSignHere.parse(await mobileContractSignHere(asAgent().db, AGENT, C.four, pid));
      expect(seen.has(url)).toBe(false);
      seen.add(url);
      expect(await linkState(url)).toMatchObject({ state: "ready", canSign: true });
      signThrough(url, pid);
      const now = await read();
      expect(now.partiesSigned).toBe(i + 1);
      expect(now.parties.map((p) => p.state === "signed")).toEqual(order.map((_, j) => j <= i));
      // Cine a semnat nu mai are buton; ceilalți îl păstrează.
      expect(now.parties.map((p) => p.canSignHere)).toEqual(order.map((_, j) => j > i));
      expect(await refused(mobileContractSignHere(asAgent().db, AGENT, C.four, pid))).toEqual({ status: 409, message: MOBILE_CONTRACT_SIGNERS_CHANGED });
    }
    // Semnarea pe loc nu trimite niciun email, pentru nicio persoană.
    expect(mocks.email).not.toHaveBeenCalled();
    expect(store["contract_signature_tokens"]!.filter((t) => t["contract_id"] === C.four)).toHaveLength(4);
    expect(JSON.stringify(store["audit_logs"])).not.toContain("token-fictiv");
  });

  it("patru persoane: „Trimite la semnat” dă câte un link fiecărei persoane bifate (DP2)", async () => {
    withFour();
    const out = ContractSignLinks.parse(await mobileContractSend(asAgent().db, AGENT, C.four, [P.ownerA, P.ownerB, P.tenantA, P.tenantB]));
    expect(out.links.map((l) => l.fullName)).toEqual(["Ana Exemplu", "Mara Născocită", "Ion Fictiv", "Dan Imaginar"]);
    expect(new Set(out.links.map((l) => l.url)).size).toBe(4);
    // Emailul pleacă doar la persoanele care au adresă (trimitere simulată).
    expect(mocks.email).toHaveBeenCalledTimes(2);
  });

  it("contract semnat parțial: rămâne semnat parțial după un link nou, pe loc sau trimis, iar semnătura veche rămâne", async () => {
    const before = { ...stored("contract_parties", P.partSigned) };
    const out = await mobileContractSignHere(asAgent().db, AGENT, C.partial, P.partWaiting);
    expect(stored("contracts", C.partial)["status"]).toBe("partially_signed");
    expect(stored("contract_parties", P.partSigned)).toEqual(before);
    // Linkul vechi al părții (din seed) a fost înlocuit.
    expect(store["contract_signature_tokens"]!.some((row) => row["token_hash"] === "hash-vechi")).toBe(false);
    expect(await linkState(out.url)).toMatchObject({ state: "ready" });
    await mobileContractSend(asAgent().db, AGENT, C.partial, [P.partWaiting]);
    expect(stored("contracts", C.partial)["status"]).toBe("partially_signed");
    expect(stored("contract_parties", P.partSigned)).toEqual(before);
  });

  it("regula stării: nimeni semnat → în așteptare, cineva → semnat parțial, toți sau contract semnat → neschimbat", () => {
    const signed = { signed_at: "2026-12-23T10:00:00+00:00" };
    const waiting = { signed_at: null };
    expect(statusAfterLinkRequest("draft", [waiting, waiting])).toBe("pending_signature");
    expect(statusAfterLinkRequest("pending_signature", [waiting])).toBe("pending_signature");
    expect(statusAfterLinkRequest("partially_signed", [signed, waiting])).toBe("partially_signed");
    expect(statusAfterLinkRequest("pending_signature", [signed, waiting])).toBe("partially_signed");
    expect(statusAfterLinkRequest("signed", [signed, signed])).toBeNull();
    expect(statusAfterLinkRequest("partially_signed", [signed, signed])).toBeNull();
  });

  it("contract bilingv fără bifă: fără buton și refuzat cu textul de pe site, fără PDF sau link", async () => {
    expect(await partyOf(C.bilingual, P.biClient)).toMatchObject({ canSend: true, canSignHere: false });
    expect(await refused(mobileContractSignHere(asAgent().db, AGENT, C.bilingual, P.biClient))).toEqual({ status: 409, message: TRANSLATION_NOT_VERIFIED });
    expect(mocks.render).not.toHaveBeenCalled();
    expect(store["contract_signature_tokens"]).toHaveLength(1);
    expect(stored("contracts", C.bilingual)["status"]).toBe("draft");
    await mobileContractReview(asAgent().db, AGENT, C.bilingual, true);
    expect(await partyOf(C.bilingual, P.biClient)).toMatchObject({ canSignHere: true });
    expect((await mobileContractSignHere(asAgent().db, AGENT, C.bilingual, P.biClient)).url).toContain("/semnare?t=");
  });

  it("contract anulat, semnat, parte din alt contract: refuz înainte de orice scriere", async () => {
    const tokens = JSON.stringify(store["contract_signature_tokens"]);
    expect(await refused(mobileContractSignHere(asAgent().db, AGENT, C.cancelled, P.ownClient))).toEqual({ status: 409, message: "Contractul este anulat." });
    expect(await refused(mobileContractSignHere(asAgent().db, AGENT, C.signed, P.doneA))).toEqual({ status: 409, message: MOBILE_CONTRACT_SIGNERS_CHANGED });
    expect(await refused(mobileContractSignHere(asAgent().db, AGENT, C.own, P.partWaiting))).toEqual({ status: 409, message: MOBILE_CONTRACT_SIGNERS_CHANGED });
    expect((await mobileContract(asAgent().db, AGENT, C.signed)).parties.every((p) => p.canSignHere === false)).toBe(true);
    expect(mocks.render).not.toHaveBeenCalled();
    expect(JSON.stringify(store["contract_signature_tokens"])).toBe(tokens);
    expect(stored("contracts", C.signed)["status"]).toBe("signed");
  });

  it("altă agenție, contractul unui coleg și agenție inactivă: nimic nu se creează", async () => {
    expect(await refused(mobileContractSignHere(asStranger().db, STRANGER, C.own, P.ownClient))).toMatchObject({ status: 404 });
    expect(await refused(mobileContractSignHere(asAgent().db, AGENT, C.colleague, P.ownClient))).toMatchObject({ status: 404 });
    mocks.active.mockRejectedValueOnce(Object.assign(new Error("Agenția nu este activă."), { status: 403 }));
    expect(await refused(mobileContractSignHere(asAgent().db, AGENT, C.own, P.ownClient))).toMatchObject({ status: 403 });
    expect(mocks.render).not.toHaveBeenCalled();
    expect(store["contract_signature_tokens"]).toHaveLength(1);
  });
});

describe("verificarea traducerii", () => {
  it("bifa se pune și se scoate doar la un contract bilingv în ciornă", async () => {
    const caller = asAgent();
    await mobileContractReview(caller.db, AGENT, C.bilingual, true);
    expect((stored("contracts", C.bilingual)["data"] as Row)["translationReview"]).toMatchObject({ verifiedBy: AGENT, verifiedByName: "Agent Fictiv" });
    expect(await mobileContractReview(caller.db, AGENT, C.bilingual, false)).toEqual({ verified: false, verifiedByName: null, verifiedAt: null });
    expect((stored("contracts", C.bilingual)["data"] as Row)["translationReview"]).toBeUndefined();
    expect(await refused(mobileContractReview(caller.db, AGENT, C.own, true))).toEqual({ status: 409, message: "Acest contract nu are o traducere de verificat." });
  });
});

describe("anularea", () => {
  it("ciorna și contractul semnat parțial se anulează, iar linkurile active dispar", async () => {
    expect(await mobileContractCancel(asAgent().db, AGENT, C.own)).toEqual({ ok: true });
    expect(await mobileContractCancel(asAgent().db, AGENT, C.partial)).toEqual({ ok: true });
    expect(stored("contracts", C.own)["status"]).toBe("cancelled");
    expect(stored("contracts", C.partial)["status"]).toBe("cancelled");
    expect(store["contract_signature_tokens"]).toEqual([]);
    expect(store["audit_logs"]!.map((row) => row["action"])).toEqual(["contract.cancelled", "contract.cancelled"]);
  });

  it("contractul semnat complet sau deja anulat nu se anulează, ca pe site", async () => {
    expect(await refused(mobileContractCancel(asAgent().db, AGENT, C.signed))).toEqual({ status: 409, message: "Contractul este semnat de toate părțile și nu mai poate fi anulat." });
    expect(await refused(mobileContractCancel(asAgent().db, AGENT, C.cancelled))).toEqual({ status: 409, message: "Contractul este deja anulat." });
    expect(stored("contracts", C.signed)["status"]).toBe("signed");
    expect(store["audit_logs"]).toEqual([]);
  });
});

describe("PDF-ul", () => {
  it("contract nesemnat: PDF-ul curent, generat ca pe site, cu adresă de 10 minute care nu ajunge în jurnal", async () => {
    const out = ContractDocument.parse(await mobileContractDocument(asAgent().db, AGENT, C.own));
    expect(mocks.render).toHaveBeenCalledWith(C.own, AGENT);
    expect(server.signedUrl).toHaveBeenCalledWith(`${ORG}/${C.own}/draft-9.pdf`, 600);
    expect(out).toMatchObject({ signed: false, validMinutes: 10 });
    expect(out.url).toContain("SEMNATURA-TEMPORARA");
    const journal = JSON.stringify(store["audit_logs"]);
    expect(journal).toContain("contract.pdf_generated");
    expect(journal).not.toContain("SEMNATURA-TEMPORARA");
    expect(journal).not.toContain("files.example.com");
  });

  it("contract semnat complet: documentul semnat existent, fără regenerare", async () => {
    const out = await mobileContractDocument(asAgent().db, AGENT, C.signed);
    expect(mocks.render).not.toHaveBeenCalled();
    expect(server.signedUrl).toHaveBeenCalledWith(`${ORG}/${C.signed}/signed-2.pdf`, 600);
    expect(out.signed).toBe(true);
  });

  it("contract bilingv cu traducere nevalidă: refuz cu mesajul generatorului, fără date din contract", async () => {
    mocks.render.mockRejectedValue(new ContractBilingualError("body"));
    const answer = await refused(mobileContractDocument(asAgent().db, AGENT, C.bilingual));
    expect(answer?.status).toBe(409);
    expect(answer?.message).toContain("traducerea lui lipsește sau nu mai corespunde");
    expect(server.signedUrl).not.toHaveBeenCalled();
  });

  it("o eroare tehnică nu ajunge la agent ca text", async () => {
    mocks.render.mockRejectedValue(new Error("storage: bucket 500 at https://internal.example.com"));
    const answer = await refused(mobileContractDocument(asAgent().db, AGENT, C.own));
    expect(answer?.status).toBeUndefined();
  });
});
