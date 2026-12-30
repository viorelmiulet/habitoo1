// MB4 — „Contract nou” din aplicația de telefon. Persoane și acte fictive, bază de date simulată în memorie,
// AI simulat (traducere și citirea actului), fără rețea și fără emailuri.
import { createHash } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  active: vi.fn(), admin: { current: null as unknown }, translation: { current: null as unknown }, provider: { current: null as unknown },
  prepare: vi.fn(), usage: vi.fn(),
}));
vi.mock("@/lib/org-access.server", () => ({ assertOrgActive: mocks.active }));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: new Proxy({}, { get: (_t, key) => (mocks.admin.current as Record<string | symbol, unknown>)[key] }),
}));
vi.mock("@/lib/contracts/crypto.server", () => ({
  encryptPii: (value: string | undefined) => (value ? `criptat(${value.length})` : null),
  decryptPii: (value: string | null) => (value ? "valoare-din-fisa" : null),
}));
vi.mock("@/lib/contracts/translation.server", () => ({ realTranslationDeps: () => mocks.translation.current }));
vi.mock("@/lib/ai/providers/registry.server", () => ({ resolveAiProvider: () => mocks.provider.current, resolveContractAiProvider: () => mocks.provider.current }));
vi.mock("@/lib/ai/providers/fallback.server", () => ({
  withAiProviderFallback: async (primary: unknown, run: (provider: unknown) => Promise<unknown>) => ({ result: await run(primary) }),
}));
vi.mock("@/lib/contracts/id/prepare.server", () => ({ prepareIdUpload: mocks.prepare }));
vi.mock("@/lib/ai/usage/tracking.server", () => ({ writeAiUsage: mocks.usage }));

import { ContractContactPrefill, ContractCreated, ContractDetail, ContractDraft, ContractDraftCheck, ContractForm, ContractIdentityScan, ContractPropertyChoices, ContractPropertyPrefill } from "./api-schemas/mobile";
import { defaultC5Form } from "./contracts/c5";
import { STANDARD_CONTRACT_TEMPLATES } from "./contracts/standard-templates";
import { DUPLICATE_CNP, jointNameSentence, LANDLORD_CREDITORS_CLAUSE, MAX_PERSONS_PER_SIDE, solidarityClause, TOO_MANY_PERSONS } from "./contracts/co-parties";
import { defaultClassicForm, emptyNewContractParty, SECOND_PERSON, SECOND_PERSON_DROP, type NewContractParty } from "./contracts/new-contract";
import { ContractTranslationError, type TranslationAiRequest } from "./contracts/translation";
import { MOBILE_CONTRACT_SCAN_EMPTY, MOBILE_CONTRACT_SCAN_FAILED, MOBILE_CONTRACT_STORED_NOTE, mobileContractRuleSentence } from "./mobile-contract-new";
import { mobileContractCheck, mobileContractContact, mobileContractCreate, mobileContractForm, mobileContractInventory, mobileContractProperties, mobileContractProperty, mobileContractScan } from "./mobile-contract-new.server";
import { mobileContract } from "./mobile-contracts.server";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const ORG = id(900);
const OTHER_ORG = id(901);
const AGENT = id(1);
const STRANGER = id(4);
const PROPERTY = id(50);
const PROPERTY_2 = id(51);
const FOREIGN_PROPERTY = id(52);
const OWNER = id(60);
const CLIENT = id(61);
const LEAD = id(70);
const T = { rent: id(20), exclusive: id(21), commission: id(22), loan: id(23), viewing: id(24), agencyRent: id(25), foreign: id(26) };

/** CNP fictiv (începe cu 9, nu aparține nimănui), cu cifra de control corectă. */
function cnp(first12: string) {
  const weights = [2, 7, 9, 1, 4, 6, 3, 5, 8, 2, 7, 9];
  const rest = weights.reduce((sum, weight, i) => sum + weight * Number(first12[i]), 0) % 11;
  return `${first12}${rest === 10 ? 1 : rest}`;
}
const CNP_A = cnp("900010112345");
const CNP_B = cnp("900020254321");
const CNP_BAD = `${CNP_A.slice(0, 12)}${(Number(CNP_A[12]) + 1) % 10}`;
const SERIES = "ZX";
const NUMBER = "900001";

type Row = Record<string, unknown>;
type Store = Record<string, Row[]>;
const body = (kind: string) => STANDARD_CONTRACT_TEMPLATES.find((t) => t.kind === kind)?.body ?? "CONTRACT\n\nArt. 1. Text fictiv pentru {{client.nume}}.";
const template = (tid: string, kind: string, over: Row = {}): Row => ({ id: tid, kind, name: `Șablon ${kind}`, organization_id: null, is_active: true, body: body(kind), ...over });

function seed(): Store {
  return {
    contract_templates: [
      template(T.rent, "rent_agreement"), template(T.exclusive, "exclusive_representation"), template(T.commission, "commission"),
      template(T.loan, "loan_for_use"), template(T.viewing, "viewing"), template(T.agencyRent, "rent_agreement", { organization_id: ORG, name: "Închiriere agenție" }),
      template(T.foreign, "rent_agreement", { organization_id: OTHER_ORG, name: "Șablon altă agenție" }),
      template(id(27), "gdpr_notice", { body: "NOTĂ DE INFORMARE fictivă pentru {{client.nume}}." }),
    ],
    organizations: [{ id: ORG, name: "Agenția Fictivă", legal_name: "Agenția Fictivă SRL", city: "Orașul Test", legal_representative: "Maria Inventată", legal_representative_title: "administrator", cui: "RO99000001", trade_registry_number: "J00/999/2020", material_address: "Bd. Inventat nr. 3", phone: "0700 000 009", email: "contact@agentie.test", material_website: null }],
    profiles: [{ id: AGENT, full_name: "Agent Fictiv", phone: "0700 000 010", email: "agent@agentie.test" }],
    properties: [
      { id: PROPERTY, organization_id: ORG, title: "Apartament fictiv", property_type: "apartment", reference: "HB-1", address: "Str. Nicăieri nr. 11", city: "Orașul Test", county: "Județul Test", street: "Nicăieri", street_number: "11", rooms: 2, layout: "decomandat", floor: 3, floor_label: null, comfort: "1", bathrooms: 1, balconies: 1, usable_surface: 54, surface: 60, price: 450, currency: "EUR", negotiable: true, commission: "2", owner_contact_id: OWNER, archived_at: null, created_at: "2026-12-01T10:00:00+00:00" },
      { id: PROPERTY_2, organization_id: ORG, title: "Casă fictivă", property_type: "house", reference: "HB-2", address: "Aleea Inventată nr. 9", city: "Satul Demo", county: "Județul Test", street: null, street_number: null, rooms: 4, layout: null, floor: null, floor_label: null, comfort: null, bathrooms: 2, balconies: 0, usable_surface: null, surface: 120, price: 120000, currency: "EUR", negotiable: false, commission: null, owner_contact_id: null, archived_at: null, created_at: "2026-12-02T10:00:00+00:00" },
      { id: FOREIGN_PROPERTY, organization_id: OTHER_ORG, title: "Proprietatea altei agenții", reference: "XX-1", address: "Altundeva", city: "Alt oraș", county: "Alt județ", price: 1, currency: "EUR", owner_contact_id: null, archived_at: null, created_at: "2026-12-03T10:00:00+00:00" },
    ],
    contacts: [
      { id: OWNER, organization_id: ORG, first_name: "Ana", last_name: "Exemplu", email: "ana@exemplu.test", phone: "0700 000 001" },
      { id: CLIENT, organization_id: ORG, first_name: "Ion", last_name: "Fictiv", email: "ion@exemplu.test", phone: "0700 000 002" },
    ],
    contact_identities: [
      { contact_id: CLIENT, doc_type: "ci", full_name: "Ion Fictiv", address: "Aleea Inventată nr. 9, Satul Demo", citizenship: "română", id_issuer: "SPCLEP Orașul Test", id_issued_on: "2021-03-17", birth_date: "1990-02-02", birth_place: null, sex: null, expires_at: null, address_source: "act", extracted_at: null, confirmed_by: AGENT, cnp_enc: "CNPCRIPTAT", id_series_enc: "SERIECRIPTATA", id_number_enc: "NUMARCRIPTAT" },
    ],
    leads: [
      { id: LEAD, organization_id: ORG, contact_id: CLIENT, property_id: PROPERTY, name: "Ion Fictiv", email: null, phone: null, deleted_at: null },
      { id: id(71), organization_id: ORG, contact_id: null, property_id: null, name: "Dan Inventat", email: null, phone: "0700 000 003", deleted_at: null },
    ],
    contract_number_series: [{ organization_id: ORG, kind: "commission", series: "CM", next_number: 5 }],
    contracts: [],
    contract_parties: [],
    contract_signature_tokens: [],
    contract_documents: [],
    audit_logs: [],
  };
}

/** Client fals peste tabelele din memorie. `org` ține locul RLS-ului: apelantul vede doar rândurile agenției lui. */
function client(store: Store, options: { org?: string; user?: string } = {}) {
  let created = 0;
  const visible = (table: string, row: Row) => {
    if (!options.org) return true;
    if (table === "contact_identities") return (store["contacts"] ?? []).some((c) => c["id"] === row["contact_id"] && c["organization_id"] === options.org);
    return !("organization_id" in row) || row["organization_id"] === options.org || (table === "contract_templates" && row["organization_id"] === null);
  };
  const from = (table: string) => {
    const filters: ((row: Row) => boolean)[] = [];
    let mode: "select" | "update" | "insert" = "select";
    let patch: Row = {};
    let inserted: Row[] = [];
    let cap = Infinity;
    const rows = () => (store[table] ?? []).filter((row) => visible(table, row) && filters.every((test) => test(row)));
    const run = () => {
      if (mode === "update") { for (const row of rows()) Object.assign(row, patch); return { data: null, error: null }; }
      if (mode === "insert") return { data: inserted, error: null };
      return { data: rows().slice(0, cap), error: null };
    };
    const read = (row: Row, column: string) => (column.startsWith("data->>") ? ((row["data"] as Row | undefined)?.[column.slice(7)] ?? null) : row[column]);
    const q: Record<string, unknown> = {
      select: () => q,
      eq: (column: string, value: unknown) => { filters.push((row) => read(row, column) === value); return q; },
      in: (column: string, values: unknown[]) => { filters.push((row) => values.includes(row[column])); return q; },
      is: (column: string, value: unknown) => { filters.push((row) => (row[column] ?? null) === value); return q; },
      or: (expression: string) => {
        const org = /organization_id\.eq\.([0-9a-f-]+)/.exec(expression)?.[1];
        const needle = /ilike\.%(.+?)%/.exec(expression)?.[1]?.toLowerCase();
        if (org) filters.push((row) => row["organization_id"] === null || row["organization_id"] === org);
        else if (needle) filters.push((row) => `${String(row["title"])} ${String(row["reference"])}`.toLowerCase().includes(needle));
        return q;
      },
      order: () => q,
      limit: (n: number) => { cap = n; return q; },
      update: (values: Row) => { mode = "update"; patch = values; return q; },
      insert: (values: Row | Row[]) => {
        mode = "insert";
        inserted = (Array.isArray(values) ? values : [values]).map((row) => {
          if (table === "contracts" && row["data"] && (row["data"] as Row)["createRequestId"] && (store[table] ?? []).some((old) => (old["data"] as Row)["createRequestId"] === (row["data"] as Row)["createRequestId"])) throw new Error("unexpected duplicate insert");
          const saved = { id: id(1000 + ++created + (store[table]?.length ?? 0)), ...(table === "contracts" ? { number: `CT-2026-${String((store[table]?.length ?? 0) + 1).padStart(4, "0")}`, created_at: "2026-12-28T09:30:00+00:00", sent_at: null, signed_at: null, doc_series: null, doc_number: null } : table === "contract_parties" ? { signed_at: null, signature_ip: null } : {}), ...row };
          (store[table] ??= []).push(saved);
          return saved;
        });
        return q;
      },
      upsert: async (row: Row) => {
        const old = (store[table] ?? []).find((r) => r["contact_id"] === row["contact_id"]);
        if (old) Object.assign(old, row); else (store[table] ??= []).push({ ...row });
        return { data: null, error: null };
      },
      maybeSingle: async () => { const { data } = run(); return { data: (data as Row[] | null)?.[0] ?? null, error: null }; },
      single: async () => { const { data } = run(); return { data: (data as Row[] | null)?.[0] ?? null, error: null }; },
      then: (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) => Promise.resolve(run()).then(resolve, reject),
    };
    return q;
  };
  const rpc = vi.fn(async (name: string, args?: Row) => {
    if (name === "current_org") return { data: options.org ?? null, error: null };
    if (name === "is_org_admin") return { data: false, error: null };
    if (name === "can_access_contact_identity") return { data: (store["contacts"] ?? []).some((c) => c["id"] === args?.["_contact_id"] && c["organization_id"] === options.org), error: null };
    if (name === "rate_limit_hit") return { data: true, error: null };
    return { data: null, error: null };
  });
  const storage = { from: vi.fn(() => { throw new Error("storage must not be used"); }) };
  return { db: { from, rpc, storage, auth: { getUser: async () => ({ data: { user: { email: "agent@agentie.test" } } }) } } as never, rpc, storage };
}

const kept = (token: string) => {
  const letters = token.replace(/[^\p{L}]/gu, "");
  return /\[\[|\d|\||_/.test(token) || /^[IVXLC]+$/.test(letters) || /(?<![\p{L}\p{N}])[a-z]\)/u.test(token) || letters === "";
};
const fake = (text: string) => text.split(/(\s+)/).map((token, index) => (index % 2 === 1 || kept(token) ? token : `${token}~`)).join("");
function translator(options: { fail?: boolean } = {}) {
  const requests: TranslationAiRequest[] = [];
  return {
    requests,
    deps: {
      async ai(request: TranslationAiRequest) {
        requests.push(request);
        if (options.fail) throw new ContractTranslationError("unavailable", "Serviciul de traducere nu este disponibil acum. Contractul nu a fost tradus; încearcă din nou.");
        return JSON.stringify(Object.fromEntries(Object.entries(JSON.parse(request.user) as Record<string, string>).map(([key, text]) => [key, fake(text)])));
      },
      hash: async (text: string) => createHash("sha256").update(text).digest("hex"),
      cacheGet: async () => null,
      cachePut: async () => undefined,
    },
  };
}

const person = (over: Partial<NewContractParty> = {}): NewContractParty => ({ ...emptyNewContractParty(), fullName: "Ana Exemplu", email: "ana@exemplu.test", phone: "0700 000 001", address: "Str. Fictivă nr. 7, Orașul Test", cnp: CNP_A, idSeries: SERIES, idNumber: NUMBER, idIssuer: "SPCLEP Orașul Test", idIssuedOn: "17.03.2021", birthDate: "01.01.1990", ...over });
const other = (over: Partial<NewContractParty> = {}) => person({ fullName: "Ion Fictiv", email: "ion@exemplu.test", phone: "0700 000 002", cnp: CNP_B, idNumber: "900002", ...over });

type Draft = ReturnType<typeof ContractDraft.parse>;
const draft = (over: Partial<Draft> & Pick<Draft, "kind" | "templateId">): Draft =>
  ContractDraft.parse({ classic: defaultClassicForm(), c5: defaultC5Form("Orașul Test", new Date("2026-12-28T09:30:00Z")), parties: {}, ...over });

const DRAFTS: Record<string, () => Draft> = {
  rent_agreement: () => draft({ kind: "rent_agreement", templateId: T.rent, propertyId: PROPERTY, classic: { ...defaultClassicForm(), durationMonths: "12", startDate: "01.02.2027", rent: "450", deposit: "900" }, parties: { landlord: person(), tenant: other() } }),
  exclusive_representation: () => draft({ kind: "exclusive_representation", templateId: T.exclusive, propertyId: PROPERTY, classic: { ...defaultClassicForm(), exclusiveProperty: { ...defaultClassicForm().exclusiveProperty, locality: "Orașul Test", price: "120000" } }, parties: { beneficiary: person() } }),
  commission: () => draft({ kind: "commission", templateId: T.commission, c5: { ...defaultC5Form("Orașul Test"), commission: "3% + TVA din prețul de vânzare" }, parties: { client: person() } }),
  loan_for_use: () => draft({ kind: "loan_for_use", templateId: T.loan, c5: { ...defaultC5Form("Orașul Test"), propertyAddress: "Str. Nicăieri nr. 11" }, parties: { lender: person(), borrower: other() } }),
  viewing: () => draft({ kind: "viewing", templateId: T.viewing, c5: { ...defaultC5Form("Orașul Test"), viewingPropertyIds: [PROPERTY, PROPERTY_2] }, parties: { client: person() } }),
};

let store: Store;
let server: ReturnType<typeof client>;
const asAgent = () => client(store, { org: ORG, user: AGENT });
const asStranger = () => client(store, { org: OTHER_ORG, user: STRANGER });
const refused = (promise: Promise<unknown>) => promise.then(() => null, (problem: { status?: number; message?: string }) => ({ status: problem.status, message: problem.message }));
const SENSITIVE = [CNP_A, CNP_B, CNP_BAD, NUMBER, "900002"];
const clean = (value: unknown) => SENSITIVE.every((secret) => !JSON.stringify(value).includes(secret));

beforeEach(() => {
  vi.clearAllMocks();
  store = seed();
  server = client(store);
  mocks.admin.current = server.db;
  mocks.active.mockResolvedValue(undefined);
  mocks.translation.current = translator().deps;
  mocks.provider.current = null;
  mocks.prepare.mockImplementation(async (image: { contentType: string; base64: string }) => ({ ok: true, attachment: { mimeType: image.contentType, base64: image.base64, bytes: 10 } }));
});

describe("accesul", () => {
  it("agenție inactivă: fiecare operație refuză cu 403 și nu scrie nimic", async () => {
    mocks.active.mockRejectedValue(new Error("ORG_SUSPENDED: Contul agenției este suspendat."));
    const caller = asAgent();
    for (const run of [
      () => mobileContractForm(caller.db, AGENT, {}),
      () => mobileContractProperties(caller.db, AGENT, undefined),
      () => mobileContractProperty(caller.db, AGENT, PROPERTY),
      () => mobileContractContact(caller.db, AGENT, CLIENT),
      () => mobileContractScan(caller.db, AGENT, { images: [{ contentType: "image/jpeg", base64: "AAAA" }] }),
      () => mobileContractCheck(caller.db, AGENT, DRAFTS["rent_agreement"]!()),
      () => mobileContractCreate(caller.db, AGENT, DRAFTS["rent_agreement"]!()),
      () => mobileContractInventory(caller.db, AGENT, id(1), []),
    ]) expect(await refused(run())).toEqual({ status: 403, message: "Contul agenției este suspendat." });
    expect(store["contracts"]).toEqual([]);
    expect(store["audit_logs"]).toEqual([]);
  });

  it("altă agenție: nu vede proprietatea, contactul sau șablonul agenției și nu poate crea cu ele", async () => {
    const caller = asStranger();
    expect(await refused(mobileContractProperty(caller.db, STRANGER, PROPERTY))).toMatchObject({ status: 404 });
    expect(await refused(mobileContractContact(caller.db, STRANGER, CLIENT))).toMatchObject({ status: 404 });
    expect((await mobileContractProperties(caller.db, STRANGER, undefined)).properties.map((p) => p.id)).toEqual([FOREIGN_PROPERTY]);
    const form = await mobileContractForm(caller.db, STRANGER, { propertyId: PROPERTY, contactId: CLIENT, leadId: LEAD });
    expect(form.start).toEqual({ property: null, contact: null, leadId: null, person: null });
    expect(form.kinds.find((k) => k.kind === "rent_agreement")!.templates.map((t) => t.id)).toEqual([T.foreign, T.rent]);
    expect(await refused(mobileContractCreate(caller.db, STRANGER, draft({ ...DRAFTS["rent_agreement"]!(), templateId: T.agencyRent })))).toEqual({ status: 409, message: "Șablonul nu aparține agenției tale." });
    // CR1: proprietatea altei agenții oprește crearea, cu aceeași propoziție ca pe site, chiar și cu adresa scrisă de mână.
    const foreign = draft({ ...DRAFTS["rent_agreement"]!(), classic: { ...defaultClassicForm(), manualPropertyAddress: "Adresă proprie" } });
    expect(await refused(mobileContractCreate(caller.db, STRANGER, foreign))).toEqual({ status: 409, message: "Proprietatea nu a fost găsită în agenția ta." });
    expect(store["contracts"]).toEqual([]);
    // Fără proprietate, cu adresa de mână, contractul se creează.
    const { propertyId: _dropped, ...own } = foreign;
    const created = await mobileContractCreate(caller.db, STRANGER, own as typeof foreign);
    expect(String(store["contracts"]!.find((c) => c["id"] === created.id)!["body"])).toContain("Adresă proprie");
  });
});

describe("formularul", () => {
  it("dă tipurile de pe site cu șabloanele, părțile, limbile și valorile implicite", async () => {
    const form = ContractForm.parse(await mobileContractForm(asAgent().db, AGENT, {}));
    expect(form.kinds.map((k) => k.label)).toEqual(["Contract de închiriere", "Contract de reprezentare exclusivă", "Contract de comision", "Contract de comodat", "Contract de vizionare"]);
    const rent = form.kinds[0]!;
    expect(rent.templates.map((t) => t.name)).toEqual(["Închiriere agenție", "Șablon rent_agreement · Habitoo"]);
    expect(rent.slots.map((s) => [s.title, s.linkable])).toEqual([["1. Proprietar (locator)", false], ["2. Chiriaș (locatar)", true]]);
    expect(rent.inventory).toBe(true);
    expect(form.kinds.filter((k) => k.note).map((k) => [k.kind, k.note])).toEqual([["exclusive_representation", "Setează seria în Setări → Numerotare contracte"], ["viewing", "Setează seria în Setări → Numerotare contracte"]]);
    expect(form.languages[0]).toEqual({ code: "en", name: "Engleză", nativeName: "English" });
    expect(form.languages).toHaveLength(32);
    expect(form.choices.inventoryConditions[0]).toBe("Nou");
    expect(form.defaults.classic).toMatchObject({ destination: "locuinta", currency: "EUR", commission: "3", negotiable: "DA", includeInventory: false, inventory: [] });
    expect(form.defaults.c5).toMatchObject({ locality: "Orașul Test", copies: "2", durationMonths: "6", protectionMonths: "12" });
    expect(form.defaults.party.citizenship).toBe("romana");
    expect(form.start).toEqual({ property: null, contact: null, leadId: null, person: null });
  });

  it("din fișa proprietății, a contactului sau a lead-ului, datele cunoscute vin completate, fără numere de act", async () => {
    const caller = asAgent();
    const fromProperty = ContractForm.parse(await mobileContractForm(caller.db, AGENT, { propertyId: PROPERTY }));
    expect(fromProperty.start.property).toMatchObject({
      id: PROPERTY, label: "HB-1 · Apartament fictiv", address: "Str. Nicăieri nr. 11, Orașul Test, Județul Test",
      classic: { rent: "450", currency: "EUR", commission: "2", negotiable: "DA", exclusiveProperty: { locality: "Orașul Test", street: "Nicăieri", streetNumber: "11", rooms: "2", floor: "3", usableSurface: "54", price: "450" } },
      c5: { commission: { sale: "2% + TVA din prețul de vânzare", rent: "2% + TVA din prețul de închiriere" } },
      owner: { id: OWNER, fullName: "Ana Exemplu", email: "ana@exemplu.test", phone: "0700 000 001" },
    });
    const fromLead = ContractForm.parse(await mobileContractForm(caller.db, AGENT, { leadId: LEAD }));
    expect(fromLead.start.leadId).toBe(LEAD);
    expect(fromLead.start.property?.id).toBe(PROPERTY);
    const contact = ContractContactPrefill.parse(await mobileContractContact(caller.db, AGENT, CLIENT));
    expect(fromLead.start.contact).toEqual(contact);
    expect(fromLead.start.person).toBeNull();
    // Un lead fără contact în CRM își dă numele și telefonul.
    expect((await mobileContractForm(caller.db, AGENT, { leadId: id(71) })).start).toEqual({ property: null, contact: null, leadId: id(71), person: { fullName: "Dan Inventat", email: "", phone: "0700 000 003" } });
    expect(contact).toMatchObject({ fullName: "Ion Fictiv", canAccessIdentity: true, storedNote: MOBILE_CONTRACT_STORED_NOTE, identity: { address: "Aleea Inventată nr. 9, Satul Demo", idIssuedOn: "2021-03-17" } });
    expect(JSON.stringify(contact)).not.toMatch(/CRIPTAT|valoare-din-fisa/);
    expect(ContractPropertyPrefill.parse(await mobileContractProperty(caller.db, AGENT, PROPERTY_2)).classic.exclusiveProperty.usableSurface).toBe("120");
    expect(ContractPropertyChoices.parse(await mobileContractProperties(caller.db, AGENT, "casă")).properties).toEqual([{ id: PROPERTY_2, label: "HB-2 · Casă fictivă" }]);
  });
});

describe("crearea, pe fiecare tip", () => {
  for (const kind of Object.keys(DRAFTS)) {
    it(`${kind}: se creează cu date valide, cu datele de act criptate`, async () => {
      const caller = asAgent();
      expect(ContractDraftCheck.parse(await mobileContractCheck(caller.db, AGENT, DRAFTS[kind]!())).problems).toEqual([]);
      const created = ContractCreated.parse(await mobileContractCreate(caller.db, AGENT, DRAFTS[kind]!()));
      const saved = store["contracts"]!.find((c) => c["id"] === created.id)!;
      expect(saved).toMatchObject({ organization_id: ORG, kind, status: "draft", created_by: AGENT, assigned_to: AGENT });
      expect(String(saved["body"]).length).toBeGreaterThan(200);
      const parties = store["contract_parties"]!.filter((p) => p["contract_id"] === created.id);
      expect(parties.map((p) => p["role"])).toEqual(
        { rent_agreement: ["landlord", "tenant"], exclusive_representation: ["agent", "seller"], commission: ["agent", "client"], loan_for_use: ["lender", "borrower"], viewing: ["agent", "client"] }[kind],
      );
      expect(parties.at(-1)).toMatchObject({ cnp_enc: "criptat(13)", id_series_enc: "criptat(2)", id_number_enc: "criptat(6)" });
      expect(parties.find((p) => p["role"] === "agent")?.["full_name"] ?? "Agent Fictiv").toBe("Agent Fictiv");
      // Nici jurnalul, nici răspunsul nu conțin date de act.
      expect(clean(store["audit_logs"])).toBe(true);
      expect(clean(created)).toBe(true);
      expect(store["audit_logs"]!.map((a) => a["action"])).toContain("contract.created");
      // Fișa de pe telefon se deschide și nu arată date de act.
      const detail = ContractDetail.parse(await mobileContract(caller.db, AGENT, created.id));
      expect(detail.kind).toBe(kind);
    });
  }

  it("închiriere: valorile din formular ajung în contract ca pe site, cu inventarul fără locație", async () => {
    const caller = asAgent();
    const input = DRAFTS["rent_agreement"]!();
    input.classic.includeInventory = true;
    input.classic.inventory = [{ name: "Frigider", quantity: 1, condition: "Nou", notes: "" }, { name: "   ", quantity: 2, condition: "Buna", notes: "fără nume" }];
    const created = await mobileContractCreate(caller.db, AGENT, input);
    const saved = store["contracts"]!.find((c) => c["id"] === created.id)!;
    expect(saved).toMatchObject({ price: 450, currency: "EUR", property_id: PROPERTY, title: "Contract de închiriere — Apartament fictiv" });
    const data = saved["data"] as { rental: Row; inventory: { included: boolean; items: Row[] } };
    expect(data.rental).toMatchObject({ destination: "locuinta", durationMonths: 12, startDate: "01.02.2027", deposit: 900, propertyAddress: "Str. Nicăieri nr. 11, Orașul Test, Județul Test" });
    expect(data.inventory).toMatchObject({ included: true, items: [{ name: "Frigider", quantity: 1, condition: "Nou", notes: "" }] });
    const detail = await mobileContract(caller.db, AGENT, created.id);
    expect(detail.canEditInventory).toBe(true);
    expect(detail.inventoryConditions[0]).toBe("Nou");
  });

  it("reprezentare exclusivă și comision: datele și nota GDPR ca pe site", async () => {
    const caller = asAgent();
    const exclusive = await mobileContractCreate(caller.db, AGENT, DRAFTS["exclusive_representation"]!());
    const saved = store["contracts"]!.find((c) => c["id"] === exclusive.id)!;
    expect(saved).toMatchObject({ price: 120000, commission: "3%" });
    expect((saved["data"] as Row)["negotiable"]).toBe("DA");
    expect((saved["data"] as Row)["gdprNotice"]).not.toBeNull();
    expect((await mobileContractCheck(caller.db, AGENT, DRAFTS["commission"]!())).notes).toEqual(["Se anexează nota de informare GDPR"]);
    // Fără date de act tastate, dar cu actul salvat pe fișa clientului: nota se anexează tot, iar actul se completează pe server.
    const linked = draft({ ...DRAFTS["commission"]!(), parties: { client: { ...emptyNewContractParty(), fullName: "Ion Fictiv", contactId: CLIENT } } });
    expect((await mobileContractCheck(caller.db, AGENT, linked)).notes).toEqual(["Se anexează nota de informare GDPR"]);
    const commission = await mobileContractCreate(caller.db, AGENT, linked);
    expect(store["contract_parties"]!.find((p) => p["contract_id"] === commission.id && p["role"] === "client")).toMatchObject({ contact_id: CLIENT, cnp_enc: "criptat(16)", address: "Aleea Inventată nr. 9, Satul Demo" });
    expect((await mobileContractCheck(caller.db, AGENT, DRAFTS["rent_agreement"]!())).notes).toEqual([]);
  });

  const REFUSALS: [string, () => Draft, string][] = [
    ["închiriere fără proprietate și fără adresă", () => draft({ ...DRAFTS["rent_agreement"]!(), propertyId: undefined }), "Completează adresa imobilului."],
    ["închiriere fără numele chiriașului", () => draft({ ...DRAFTS["rent_agreement"]!(), parties: { landlord: person(), tenant: other({ fullName: "I" }) } }), "Completează numele tuturor părților."],
    ["închiriere cu CNP greșit", () => draft({ ...DRAFTS["rent_agreement"]!(), parties: { landlord: person({ cnp: CNP_BAD }), tenant: other() } }), "CNP-ul pentru Ana Exemplu nu este valid."],
    ["închiriere cu email greșit", () => draft({ ...DRAFTS["rent_agreement"]!(), parties: { landlord: person({ email: "nu-e-email" }), tenant: other() } }), "Emailul unei părți nu este valid."],
    ["reprezentare exclusivă fără beneficiar", () => draft({ ...DRAFTS["exclusive_representation"]!(), parties: {} }), "Completează numele tuturor părților."],
    ["comision fără client", () => draft({ ...DRAFTS["commission"]!(), parties: {} }), "Completează numele pentru Client."],
    ["comodat fără comodatar", () => draft({ ...DRAFTS["loan_for_use"]!(), parties: { lender: person() } }), "Completează numele pentru Comodatar."],
    ["vizionare fără imobile", () => draft({ ...DRAFTS["viewing"]!(), c5: { ...defaultC5Form("Orașul Test") } }), "Alege cel puțin un imobil vizionat."],
    ["vizionare cu un imobil la care nu are acces", () => draft({ ...DRAFTS["viewing"]!(), c5: { ...defaultC5Form("Orașul Test"), viewingPropertyIds: [FOREIGN_PROPERTY] } }), "Imobilele alese pentru vizionare nu au putut fi citite."],
    ["câmpuri din act încă „de verificat”", () => draft({ ...DRAFTS["commission"]!(), parties: { client: person({ scanned: true, pending: ["cnp"] }) } }), "Client: confirmă câmpurile marcate „de verificat”."],
    ["act cu cip fără domiciliu", () => draft({ ...DRAFTS["commission"]!(), parties: { client: person({ scanned: true, needsAddress: true, address: "" }) } }), "Client: buletinul cu cip nu are domiciliul — adaugă certificatul de domiciliu sau completează manual."],
  ];
  for (const [name, make, sentence] of REFUSALS) {
    it(`refuzat: ${name}`, async () => {
      const caller = asAgent();
      const answer = await refused(mobileContractCreate(caller.db, AGENT, make()));
      expect(answer?.message).toBe(sentence);
      expect([409, 422]).toContain(answer?.status);
      expect(store["contracts"]).toEqual([]);
      expect(store["contract_parties"]).toEqual([]);
      // Verificarea finală spune același lucru înainte de creare, iar mesajul nu conține date de act.
      // (Accesul la imobilele vizionate îl verifică doar crearea.)
      if (answer?.status === 422) expect((await mobileContractCheck(caller.db, AGENT, make())).problems).toContain(sentence);
      expect(clean(answer)).toBe(true);
    });
  }

  it("partea citită din act și legată de un contact se salvează pe fișa lui doar cu bifa", async () => {
    const caller = asAgent();
    const make = (saveIdentity: boolean) => draft({ ...DRAFTS["commission"]!(), parties: { client: person({ fullName: "Ana Exemplu", contactId: OWNER, scanned: true, saveIdentity, docType: "ci", addressSource: "act", scannedAddress: "Altă adresă din act" }) } });
    await mobileContractCreate(caller.db, AGENT, make(false));
    expect(store["contact_identities"]!.some((i) => i["contact_id"] === OWNER)).toBe(false);
    const created = await mobileContractCreate(caller.db, AGENT, make(true));
    expect(created.warning).toBeNull();
    // Domiciliul schimbat de mână după citire nu mai are ca sursă actul.
    expect(store["contact_identities"]!.find((i) => i["contact_id"] === OWNER)).toMatchObject({ full_name: "Ana Exemplu", cnp_enc: "criptat(13)", address_source: "manual", confirmed_by: AGENT });
  });
});

describe("a doua limbă și cererea repetată", () => {
  it("contract bilingv reușit: traducerea se salvează cu contractul, iar AI-ul nu primește date personale", async () => {
    const ai = translator();
    mocks.translation.current = ai.deps;
    const caller = asAgent();
    const input = draft({ ...DRAFTS["rent_agreement"]!(), secondLanguage: "en" });
    expect((await mobileContractCheck(caller.db, AGENT, input)).notes).toEqual(["Contractul va fi în română și în engleză. Durează mai mult, pentru că se traduce tot textul."]);
    const created = await mobileContractCreate(caller.db, AGENT, input);
    const saved = store["contracts"]!.find((c) => c["id"] === created.id)!;
    expect((saved["data"] as Row)["secondLanguage"]).toBe("en");
    expect(ai.requests.length).toBeGreaterThan(0);
    const sent = JSON.stringify(ai.requests);
    for (const secret of [...SENSITIVE, "Ana Exemplu", "Ion Fictiv", "ana@exemplu.test", "0700 000 001", "Str. Fictivă nr. 7"]) expect(sent).not.toContain(secret);
    const detail = await mobileContract(caller.db, AGENT, created.id);
    expect(detail.language?.label).toBe("Română + engleză");
    expect(detail.translation).toMatchObject({ verified: false, canVerify: true });
  });

  it("traducere eșuată: niciun contract creat, iar refuzul e propoziția de pe site", async () => {
    mocks.translation.current = translator({ fail: true }).deps;
    const answer = await refused(mobileContractCreate(asAgent().db, AGENT, draft({ ...DRAFTS["rent_agreement"]!(), secondLanguage: "en" })));
    expect(answer).toEqual({ status: 409, message: "Serviciul de traducere nu este disponibil acum. Contractul nu a fost tradus; încearcă din nou." });
    expect(store["contracts"]).toEqual([]);
    expect(store["contract_parties"]).toEqual([]);
  });

  it("limbă necunoscută: refuzată înainte de orice traducere", async () => {
    const ai = translator();
    mocks.translation.current = ai.deps;
    expect(await refused(mobileContractCreate(asAgent().db, AGENT, draft({ ...DRAFTS["rent_agreement"]!(), secondLanguage: "xx" })))).toEqual({ status: 422, message: "Limba aleasă nu este disponibilă pentru contracte." });
    expect(ai.requests).toEqual([]);
  });

  it("aceeași cerere trimisă de două ori (apăsare dublă sau reîncercare) dă un singur contract", async () => {
    const caller = asAgent();
    const input = draft({ ...DRAFTS["rent_agreement"]!(), requestId: id(777) });
    const first = await mobileContractCreate(caller.db, AGENT, input);
    const again = await mobileContractCreate(caller.db, AGENT, input);
    expect(again.id).toBe(first.id);
    expect(store["contracts"]).toHaveLength(1);
    expect(store["contract_parties"]).toHaveLength(2);
    // O cerere nouă este alt contract.
    const next = await mobileContractCreate(caller.db, AGENT, draft({ ...input, requestId: id(778) }));
    expect(next.id).not.toBe(first.id);
  });
});

describe("inventarul unui contract în lucru", () => {
  const withInventory = async () => {
    const input = DRAFTS["rent_agreement"]!();
    input.classic.includeInventory = true;
    input.classic.inventory = [{ name: "Frigider", quantity: 1, condition: "Nou", notes: "" }];
    return (await mobileContractCreate(asAgent().db, AGENT, input)).id;
  };

  it("adaugă, modifică și șterge, cu starea „Nou” și fără locație", async () => {
    const contractId = await withInventory();
    const caller = asAgent();
    await mobileContractInventory(caller.db, AGENT, contractId, [
      { name: "Frigider", quantity: 2, condition: "Buna", notes: "zgâriat", location: "Bucătărie" },
      { name: "Canapea", quantity: 1, condition: "Nou", notes: "" },
    ]);
    const items = ((store["contracts"]!.find((c) => c["id"] === contractId)!["data"] as Row)["inventory"] as { items: Row[] }).items;
    expect(items).toEqual([{ name: "Frigider", quantity: 2, condition: "Buna", notes: "zgâriat" }, { name: "Canapea", quantity: 1, condition: "Nou", notes: "" }]);
    await mobileContractInventory(caller.db, AGENT, contractId, []);
    expect((await mobileContract(caller.db, AGENT, contractId)).inventory).toEqual([]);
    expect(store["audit_logs"]!.filter((a) => a["action"] === "contract.inventory.updated")).toHaveLength(2);
  });

  it("refuză o stare necunoscută, un contract trimis la semnat, unul fără anexă și unul al altei agenții", async () => {
    const contractId = await withInventory();
    const caller = asAgent();
    expect(await refused(mobileContractInventory(caller.db, AGENT, contractId, [{ name: "Pat", quantity: 1, condition: "Perfectă", notes: "" }]))).toMatchObject({ status: 422 });
    expect(await refused(mobileContractInventory(asStranger().db, STRANGER, contractId, []))).toEqual({ status: 404, message: "Contractul nu există sau nu ai acces la el." });
    store["contracts"]!.find((c) => c["id"] === contractId)!["status"] = "sent";
    expect(await refused(mobileContractInventory(caller.db, AGENT, contractId, []))).toEqual({ status: 409, message: "Inventarul nu mai poate fi modificat după trimiterea la semnat." });
    expect((await mobileContract(caller.db, AGENT, contractId)).canEditInventory).toBe(false);
    const plain = await mobileContractCreate(caller.db, AGENT, DRAFTS["rent_agreement"]!());
    expect(await refused(mobileContractInventory(caller.db, AGENT, plain.id, []))).toEqual({ status: 409, message: "Acest document nu include o anexă de inventar." });
  });
});

describe("citirea actului", () => {
  const IMAGE = { contentType: "image/jpeg", base64: "RkFLRS1JTUFHRS1CWVRFUw==" };
  const answer = (fields: Record<string, string | null>) => JSON.stringify({
    doc_type: "ci", doc_type_confidence: 0.99, mrz: null,
    fields: Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, { value, confidence: key === "issued_by" ? 0.4 : 0.98 }])),
  });
  const provider = (text: string | Error) => ({
    id: "gemini", model: "model-fictiv",
    generate: vi.fn(async () => { if (text instanceof Error) throw text; return { text, inputTokens: 10, outputTokens: 20 }; }),
  });

  it("reușită: valorile ajung în formular cu ce e „de verificat”, iar pe server nu rămâne nimic din fotografie", async () => {
    const ai = provider(answer({ last_name: "Exemplu", first_name: "Ana", cnp: CNP_A, birth_date: "1990-01-01", sex: "F", nationality: "ROU", doc_series: SERIES, doc_number: NUMBER, issued_by: "SPCLEP Orașul Test", issued_at: "2021-03-17", expires_at: "2031-03-17", address: "Str. Fictivă nr. 7" }));
    mocks.provider.current = ai;
    const caller = asAgent();
    const before = JSON.stringify(store);
    const result = ContractIdentityScan.parse(await mobileContractScan(caller.db, AGENT, { images: [IMAGE], docType: "ci" }));
    expect(result).toMatchObject({ read: true, message: null, docType: "ci", values: { fullName: "Exemplu Ana", cnp: CNP_A, idSeries: SERIES, idNumber: NUMBER, birthDate: "01.01.1990", idIssuedOn: "17.03.2021", address: "Str. Fictivă nr. 7" } });
    expect(result.pending.map((p) => p.field)).toContain("idIssuer");
    expect(result.pending.find((p) => p.field === "idIssuer")!.reasons.length).toBeGreaterThan(0);
    expect(ai.generate).toHaveBeenCalledTimes(1);
    // Singura urmă: acțiunea din jurnal, fără nicio valoare din act; nimic în spațiul de fișiere.
    expect(store["audit_logs"]!.map(({ id: _id, ...row }) => row)).toEqual([{ organization_id: ORG, actor_id: AGENT, action: "contact_identity.scanned", entity: "contract_party", entity_id: null }]);
    expect(JSON.stringify(store)).not.toContain(IMAGE.base64);
    expect({ ...JSON.parse(JSON.stringify(store)), audit_logs: [] }).toEqual(JSON.parse(before));
    expect(caller.storage.from).not.toHaveBeenCalled();
    expect(server.storage.from).not.toHaveBeenCalled();
    expect(JSON.stringify(mocks.usage.mock.calls)).not.toContain(CNP_A);
  });

  it("eșuată: un mesaj scurt, fără nimic din cerere, și nimic salvat", async () => {
    const caller = asAgent();
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    mocks.provider.current = provider(new Error(`provider exploded with ${CNP_A} and ${IMAGE.base64}`));
    expect(ContractIdentityScan.parse(await mobileContractScan(caller.db, AGENT, { images: [IMAGE] }))).toMatchObject({ read: false, message: MOBILE_CONTRACT_SCAN_FAILED, values: {} });
    expect(JSON.stringify(log.mock.calls)).not.toContain(CNP_A);
    expect(JSON.stringify(log.mock.calls)).not.toContain(IMAGE.base64);
    log.mockRestore();
    mocks.provider.current = null;
    expect(await mobileContractScan(caller.db, AGENT, { images: [IMAGE] })).toMatchObject({ read: false, message: "Citirea automată nu este disponibilă. Completează manual." });
    mocks.provider.current = provider("{}");
    mocks.prepare.mockResolvedValue({ ok: false });
    expect(await mobileContractScan(caller.db, AGENT, { images: [IMAGE] })).toMatchObject({ read: false, message: "Imaginea nu poate fi citită. Folosește o poză JPG, PNG, WEBP sau HEIC." });
    expect(await mobileContractScan(caller.db, AGENT, { images: [] })).toMatchObject({ read: false, message: MOBILE_CONTRACT_SCAN_EMPTY });
    // Contactul altei agenții: refuz, fără apel la AI.
    const ai = provider("{}");
    mocks.provider.current = ai;
    expect(await mobileContractScan(asStranger().db, STRANGER, { images: [IMAGE], contactId: CLIENT })).toMatchObject({ read: false, message: "Nu ai acces la datele de identitate ale acestui client." });
    expect(ai.generate).not.toHaveBeenCalled();
    expect(store["contact_identities"]).toHaveLength(1);
    expect(store["audit_logs"]).toEqual([]);
  });
});

/* ------------------------------------------------------------------ */
/* DP2: două persoane pe aceeași parte, din aplicația de telefon       */
/* ------------------------------------------------------------------ */

describe("două persoane pe aceeași parte (DP2)", () => {
  const CNP_C = cnp("900030398765");
  const CNP_D = cnp("900040445678");
  const third = (over: Partial<NewContractParty> = {}) => person({ fullName: "Mara Născocită", email: "mara@exemplu.test", phone: "0700 000 003", address: "Bd. Plăsmuit nr. 3, Orașul Test", cnp: CNP_C, idNumber: "900003", ...over });
  const fourth = (over: Partial<NewContractParty> = {}) => person({ fullName: "Dan Imaginar", email: "", phone: "0700 000 004", address: "Calea Nicăieri nr. 4, Orașul Test", cnp: CNP_D, idNumber: "900004", ...over });
  const secrets = [...SENSITIVE, CNP_C, CNP_D, "900003", "900004"];
  const spotless = (value: unknown) => secrets.every((secret) => !JSON.stringify(value).includes(secret));

  /** Fiecare tip, cu a doua persoană pe fiecare parte permisă. */
  const TWO: Record<string, { second: NonNullable<Draft["second"]>; roles: string[]; names: string[]; client: string; has: string[]; solidarity: number }> = {
    rent_agreement: {
      second: { landlord: third(), tenant: fourth() }, roles: ["landlord", "landlord", "tenant", "tenant"], names: ["Ana Exemplu", "Mara Născocită", "Ion Fictiv", "Dan Imaginar"],
      client: "Ana Exemplu și Mara Născocită", has: [jointNameSentence("PROPRIETAR"), jointNameSentence("CHIRIAS"), LANDLORD_CREDITORS_CLAUSE, solidarityClause("chirias", true)], solidarity: 1,
    },
    exclusive_representation: {
      second: { beneficiary: third() }, roles: ["agent", "seller", "seller"], names: ["Agent Fictiv", "Ana Exemplu", "Mara Născocită"],
      client: "Ana Exemplu și Mara Născocită", has: ['"BENEFICIAR"', "Domnul(a) Mara Născocită", solidarityClause("beneficiar", true)], solidarity: 1,
    },
    commission: { second: { client: third() }, roles: ["agent", "client", "client"], names: ["Agent Fictiv", "Ana Exemplu", "Mara Născocită"], client: "Ana Exemplu și Mara Născocită", has: ['împreună "client"'], solidarity: 1 },
    loan_for_use: {
      second: { lender: third(), borrower: fourth() }, roles: ["lender", "lender", "borrower", "borrower"], names: ["Ana Exemplu", "Mara Născocită", "Ion Fictiv", "Dan Imaginar"],
      client: "Ana Exemplu și Mara Născocită", has: ['împreună "comodant"', 'împreună "comodatar"'], solidarity: 1,
    },
    viewing: { second: { client: third() }, roles: ["agent", "client", "client"], names: ["Agent Fictiv", "Ana Exemplu", "Mara Născocită"], client: "Ana Exemplu și Mara Născocită", has: ['împreună "client"'], solidarity: 1 },
  };
  const two = (kind: string, over: Partial<Draft> = {}) => draft({ ...DRAFTS[kind]!(), second: TWO[kind]!.second, ...over });
  const solidarities = (text: string) => (text.match(/r[aă]spund solidar/g) ?? []).length;

  it("formularul spune, pentru fiecare parte, că admite a doua persoană, cu denumirile de pe site", async () => {
    const form = ContractForm.parse(await mobileContractForm(asAgent().db, AGENT, {}));
    const words = Object.fromEntries(form.kinds.flatMap((k) => k.slots.map((slot) => [`${k.kind}.${slot.target}`, slot.second])));
    for (const [key, second] of Object.entries(words)) {
      const target = key.split(".")[1] as keyof typeof SECOND_PERSON;
      const site = SECOND_PERSON[target];
      expect(second).toEqual({ add: site.add, drop: SECOND_PERSON_DROP, title: site.title, label: site.label, linkable: site.linkable });
    }
    expect(words["rent_agreement.tenant"]?.add).toBe("Adaugă al doilea chiriaș");
    expect(words["rent_agreement.landlord"]?.linkable).toBe(false);
    expect(words["loan_for_use.lender"]?.add).toBe("Adaugă al doilea comodant");
    expect(Object.keys(words)).toHaveLength(7);
    // Câte persoane admite o parte vine din regula comună, nu din formular.
    expect(MAX_PERSONS_PER_SIDE).toBe(2);
  });

  for (const kind of Object.keys(TWO)) {
    it(`${kind}: două persoane pe fiecare parte permisă — rânduri proprii, text ca pe site, fișa cu ambele`, async () => {
      const caller = asAgent();
      const expected = TWO[kind]!;
      expect(ContractDraftCheck.parse(await mobileContractCheck(caller.db, AGENT, two(kind))).problems).toEqual([]);
      const created = ContractCreated.parse(await mobileContractCreate(caller.db, AGENT, two(kind)));
      const parties = store["contract_parties"]!.filter((p) => p["contract_id"] === created.id);
      expect(parties.map((p) => p["role"])).toEqual(expected.roles);
      expect(parties.map((p) => p["full_name"])).toEqual(expected.names);
      for (const row of parties.filter((p) => p["role"] !== "agent")) expect(row).toMatchObject({ cnp_enc: "criptat(13)", id_number_enc: "criptat(6)" });
      const text = String(store["contracts"]!.find((c) => c["id"] === created.id)!["body"]);
      for (const name of expected.names.filter((n) => n !== "Agent Fictiv")) expect(text).toContain(name);
      for (const piece of expected.has) expect(text).toContain(piece);
      // La doi comodanți nu apare nicio clauză; restul tipurilor au câte o clauză de solidaritate a debitorilor.
      expect(solidarities(text)).toBe(expected.solidarity);
      const detail = ContractDetail.parse(await mobileContract(caller.db, AGENT, created.id));
      expect(detail.clientName).toBe(expected.client);
      expect(detail.parties.map((p) => p.fullName)).toEqual(expected.names);
      expect(detail.partiesTotal).toBe(expected.names.length);
      // Fiecare persoană are rândul ei la „Trimite la semnat” și la „Semnează pe loc”.
      expect(detail.parties.every((p) => p.canSend && p.canSignHere)).toBe(true);
      expect(new Set(detail.parties.map((p) => p.id)).size).toBe(expected.names.length);
      // În afara textului de citit al contractului, fișa nu poartă date de act.
      expect(spotless({ ...detail, text: [] })).toBe(true);
      expect(spotless(created)).toBe(true);
      expect(spotless(store["audit_logs"])).toBe(true);
    });
  }

  it("a doua persoană adăugată și apoi scoasă: cererea și contractul sunt cele cu o singură persoană", async () => {
    const caller = asAgent();
    const plain = await mobileContractCreate(caller.db, AGENT, DRAFTS["rent_agreement"]!());
    const { second: _gone, ...without } = two("rent_agreement");
    const again = await mobileContractCreate(caller.db, AGENT, ContractDraft.parse(without));
    const bodyOf = (cid: string) => String(store["contracts"]!.find((c) => c["id"] === cid)!["body"]);
    expect(bodyOf(again.id)).toBe(bodyOf(plain.id));
    expect(store["contract_parties"]!.filter((p) => p["contract_id"] === again.id).map((p) => p["role"])).toEqual(["landlord", "tenant"]);
  });

  it("cererea unei versiuni instalate, fără câmpurile noi, creează contractul ca până acum, la fiecare tip", async () => {
    const caller = asAgent();
    for (const kind of Object.keys(DRAFTS)) {
      // Exact ce trimite o versiune veche: niciun câmp `second`; un `second` gol înseamnă același lucru.
      const old = ContractDraft.parse(JSON.parse(JSON.stringify(DRAFTS[kind]!())));
      expect("second" in old).toBe(false);
      expect((await mobileContractCheck(caller.db, AGENT, old)).problems).toEqual([]);
      const created = await mobileContractCreate(caller.db, AGENT, old);
      const empty = await mobileContractCreate(caller.db, AGENT, draft({ ...DRAFTS[kind]!(), second: {} }));
      const saved = (cid: string) => store["contracts"]!.find((c) => c["id"] === cid)!;
      const text = String(saved(created.id)["body"]);
      expect(text).not.toMatch(/[iî]mpreun[aă]/);
      expect(solidarities(text)).toBe(0);
      const strip = (value: string) => value.replace(/CT-2026-\d+/g, "").replace(/nr\.\s*\d+/g, "");
      expect(strip(String(saved(empty.id)["body"]))).toBe(strip(text));
      expect(store["contract_parties"]!.filter((p) => p["contract_id"] === created.id).map((p) => p["role"])).toEqual(
        { rent_agreement: ["landlord", "tenant"], exclusive_representation: ["agent", "seller"], commission: ["agent", "client"], loan_for_use: ["lender", "borrower"], viewing: ["agent", "client"] }[kind],
      );
    }
  });

  const MISSING: [string, () => Draft, string][] = [
    ["închiriere, al doilea chiriaș fără nume", () => two("rent_agreement", { second: { tenant: fourth({ fullName: "" }) } }), "Completează numele tuturor părților."],
    ["reprezentare exclusivă, al doilea beneficiar fără nume", () => two("exclusive_representation", { second: { beneficiary: third({ fullName: "M" }) } }), "Completează numele tuturor părților."],
    ["comision, al doilea client fără nume", () => two("commission", { second: { client: third({ fullName: "" }) } }), "Completează numele pentru al doilea client."],
    ["comodat, al doilea comodatar fără nume", () => two("loan_for_use", { second: { borrower: fourth({ fullName: " " }) } }), "Completează numele pentru al doilea comodatar."],
    ["vizionare, al doilea client cu CNP greșit", () => two("viewing", { second: { client: third({ cnp: CNP_BAD }) } }), "CNP-ul pentru Mara Născocită nu este valid."],
    ["al doilea chiriaș cu email greșit", () => two("rent_agreement", { second: { tenant: fourth({ email: "nu-e-email" }) } }), "Emailul unei părți nu este valid."],
    ["al doilea chiriaș cu câmpuri „de verificat”", () => two("rent_agreement", { second: { tenant: fourth({ scanned: true, pending: ["idIssuer"] }) } }), "Al doilea chiriaș: confirmă câmpurile marcate „de verificat”."],
    ["al doilea client cu act cu cip, fără domiciliu", () => two("commission", { second: { client: third({ scanned: true, needsAddress: true, address: "" }) } }), "Al doilea client: buletinul cu cip nu are domiciliul — adaugă certificatul de domiciliu sau completează manual."],
    ["același CNP la proprietar și la al doilea chiriaș", () => two("rent_agreement", { second: { tenant: fourth({ cnp: CNP_A }) } }), DUPLICATE_CNP],
    ["același CNP la cei doi clienți", () => two("commission", { second: { client: third({ cnp: CNP_A }) } }), DUPLICATE_CNP],
    ["același CNP la cei doi beneficiari", () => two("exclusive_representation", { second: { beneficiary: third({ cnp: CNP_A }) } }), DUPLICATE_CNP],
  ];
  for (const [name, make, sentence] of MISSING) {
    it(`refuzat, cu numele părții: ${name}`, async () => {
      const caller = asAgent();
      const check = await mobileContractCheck(caller.db, AGENT, make());
      expect(check.problems).toContain(sentence);
      const answer = await refused(mobileContractCreate(caller.db, AGENT, make()));
      expect(answer).toEqual({ status: 422, message: check.problems[0] });
      expect(store["contracts"]).toEqual([]);
      expect(store["contract_parties"]).toEqual([]);
      expect(spotless(answer)).toBe(true);
      expect(spotless(check)).toBe(true);
    });
  }

  it("prea multe persoane: formularul nu poate cere a treia, iar regula serverului rămâne cea comună, cu mesajul ei", async () => {
    // Formularul telefonului are un singur loc pentru a doua persoană a fiecărei părți.
    expect(ContractDraft.safeParse({ ...two("commission"), second: { client: [third(), fourth()] } }).success).toBe(false);
    // Dacă cererea către nucleu ar avea totuși trei, nucleul refuză, iar propoziția lui ajunge la agent neschimbată.
    const { createContractCore } = await import("./contracts/create.server");
    const { createContractInput } = await import("./contracts/create-input");
    const { agentParty, newContractRequest } = await import("./contracts/new-contract");
    const built = newContractRequest(two("commission") as never, agentParty({ profileName: "Agent Fictiv", email: "agent@agentie.test" }));
    const extra = { ...built.parties.at(-1)!, fullName: "Dan Imaginar", cnp: CNP_D, idNumber: "900004" };
    const three = createContractInput.parse({ ...built, parties: [...built.parties, extra] });
    const problem = await createContractCore({ supabase: asAgent().db, userId: AGENT }, three).then(() => null, (error: Error) => error.message);
    expect(problem).toBe(TOO_MANY_PERSONS);
    expect(mobileContractRuleSentence(TOO_MANY_PERSONS)).toBe(true);
    expect(mobileContractRuleSentence(DUPLICATE_CNP)).toBe(true);
    expect(store["contracts"]).toEqual([]);
  });

  it("nota GDPR îi acoperă pe amândoi: se anexează și când doar a doua persoană are date de act", async () => {
    const caller = asAgent();
    const bare = { ...emptyNewContractParty(), fullName: "Ana Exemplu" };
    const onlySecond = draft({ ...DRAFTS["commission"]!(), parties: { client: bare }, second: { client: third() } });
    expect((await mobileContractCheck(caller.db, AGENT, onlySecond)).notes).toEqual(["Se anexează nota de informare GDPR"]);
    // A doua persoană legată de un contact cu actul pe fișă: la fel.
    const stored = draft({ ...DRAFTS["commission"]!(), parties: { client: bare }, second: { client: { ...emptyNewContractParty(), fullName: "Ion Fictiv", contactId: CLIENT } } });
    expect((await mobileContractCheck(caller.db, AGENT, stored)).notes).toEqual(["Se anexează nota de informare GDPR"]);
    expect((await mobileContractCheck(caller.db, AGENT, draft({ ...DRAFTS["commission"]!(), parties: { client: bare }, second: { client: { ...bare, fullName: "Mara Născocită" } } }))).notes).toEqual([]);
    const created = await mobileContractCreate(caller.db, AGENT, two("commission"));
    const detail = await mobileContract(caller.db, AGENT, created.id);
    expect(detail.gdprNotice).not.toBeNull();
    expect(spotless(detail.gdprNotice)).toBe(true);
    // A doua persoană legată de un contact se leagă la fel ca prima.
    const linked = await mobileContractCreate(caller.db, AGENT, stored);
    expect(store["contract_parties"]!.filter((p) => p["contract_id"] === linked.id && p["role"] === "client").map((p) => p["contact_id"] ?? null)).toEqual([null, CLIENT]);
  });

  it("contract bilingv cu patru persoane: AI-ul nu primește nimic din datele niciuneia", async () => {
    const ai = translator();
    mocks.translation.current = ai.deps;
    const caller = asAgent();
    const created = await mobileContractCreate(caller.db, AGENT, two("rent_agreement", { secondLanguage: "en" }));
    expect(ai.requests.length).toBeGreaterThan(0);
    const sent = JSON.stringify(ai.requests);
    for (const secret of [...secrets, "Ana Exemplu", "Ion Fictiv", "Mara Născocită", "Dan Imaginar", "Născocită", "Imaginar", "mara@exemplu.test", "0700 000 003", "0700 000 004", "Bd. Plăsmuit nr. 3", "Calea Nicăieri nr. 4"]) expect(sent).not.toContain(secret);
    // Clauzele noi se traduc ca restul textului.
    expect(sent).toContain("creditori");
    const detail = await mobileContract(caller.db, AGENT, created.id);
    expect(detail.language?.label).toBe("Română + engleză");
    expect(detail.parties).toHaveLength(4);
    expect(detail.text.some((row) => row.ro.includes("Mara Născocită"))).toBe(true);
  });
});
