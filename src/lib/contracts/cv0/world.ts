/**
 * CV0 — lumea fictivă a suitei: două agenții, utilizatorii lor, proprietăți, contacte, cererile de creare pe
 * fiecare tip de contract (construite cu aceleași funcții ca fereastra „Document nou”) și ajutoarele de scenariu.
 * Toate persoanele și firmele sunt inventate.
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, expect, it } from "vitest";

import { buildC5Request, defaultC5Form, type C5Form, type C5Kind } from "../c5";
import { cnp } from "../dp1-fixture";
import type { ContractKind } from "../templates";
import { openCv0Db } from "./db";
import { cv0, db } from "./state";

export const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

/** CUI fictiv cu cifră de control corectă. */
export function validCui(body: string): string {
  const key = "753217532";
  const padded = body.padStart(9, "0");
  let sum = 0;
  for (let i = 0; i < 9; i += 1) sum += Number(padded[i]) * Number(key[i]);
  let control = (sum * 10) % 11;
  if (control === 10) control = 0;
  return `${body}${control}`;
}

export const ORG_A = id(900);
export const ORG_B = id(901);
export const ADMIN_A = id(10);
export const AGENT_A = id(11);
export const COLLEAGUE_A = id(12);
export const ADMIN_B = id(20);
export const P1 = id(50), P2 = id(51), P3_RON = id(52), P_COLLEAGUE = id(53), P_B = id(59);
export const C_ANA = id(60), C_ION = id(61), C_COLLEAGUE = id(62);
export const CUI_A = validCui("9900017");
export const CUI_B = validCui("9900028");

const person = (n: number, fullName: string, street: string) => ({
  fullName, cnp: cnp(`290${n}0112345${n}`.padEnd(12, "0").slice(0, 12)), idSeries: `Z${"ABCDEFGH"[n]}`, idNumber: `90000${n}`,
  idIssuer: `SPCLEP Orașul Test ${n}`, idIssuedOn: `1${n}.03.2021`, birthDate: `0${n}.01.1990`, address: `${street} nr. ${n}, Orașul Test`,
  phone: `0700 000 00${n}`, email: `persoana${n}@exemplu.test`, citizenship: "română", docType: "ci" as const,
});
export const ANA = person(1, "Ana-Maria Exemplu", "Str. Fictivă");
export const ION = person(2, "Ion Fictiv", "Aleea Inventată");
export const MARA = person(3, "Mara Născocită", "Bd. Plăsmuit");
export const DAN = person(4, "Dan Imaginar", "Calea Nicăieri");
export type Person = typeof ANA;

export const ORG_A_ROW = {
  id: ORG_A, name: "Agenția Fictivă Nord", slug: "agentia-fictiva-nord", legal_name: "AGENTIA FICTIVA NORD IMOBILIARE SRL", cui: `RO${CUI_A}`,
  trade_registry_number: "J40/9999/2020", material_address: "Bd. Inventat nr. 3, et. 2, birou 5", registered_address: "Sector 3, Str. Sediului, nr. 10, Bl. A1",
  city: "București", county: "București", postal_code: "030001", phone: "0700 000 900", email: "contact@agentie-fictiva.test",
  legal_representative: "Maria Inventată", legal_representative_title: "administrator", status: "active",
};
export const ORG_B_ROW = {
  ...ORG_A_ROW, id: ORG_B, name: "Demo Rezidențial", slug: "demo-rezidential", legal_name: "DEMO REZIDENTIAL SRL", cui: `RO${CUI_B}`,
  trade_registry_number: "J12/8888/2021", material_address: "Str. Plăsmuită nr. 8", registered_address: "Str. Plăsmuită, nr. 8",
  city: "Cluj-Napoca", county: "Cluj", postal_code: "400001", email: "contact@demo-rezidential.test",
};

const PROPERTY = {
  organization_id: ORG_A, property_type: "apartment", status: "active", city: "Orașul Test", county: "Județul Demo", street: "Nicăieri", street_number: "11",
  rooms: 2, layout: "decomandat", floor: 3, comfort: "1", bathrooms: 1, balconies: 1, usable_surface: 54, surface: 60, currency: "EUR", negotiable: true,
};

/** TV3: sediul complet al agenției A, în forma în care îl dă răspunsul ANAF de probă. */
export const SEAT_A = "București, Sector 3, Str. Sediului, nr. 10, bl. A1, cod poștal 030001";
/** Agenția A cu sediul complet deja salvat (ca după migrarea TV3 sau după prima verificare la ANAF). */
export async function withSeat(seat = SEAT_A, city = "București", county = "București", orgId = ORG_A) {
  await db().pg.query("update organizations set registered_seat = $2, registered_city = $3, registered_county = $4 where id = $1", [orgId, seat, city, county]);
}

export async function seed() {
  const d = db();
  // O traducere refuzată lasă în urmă cereri pornite în paralel; li se dă timp să se încheie înainte de curățare.
  await new Promise((resolve) => setTimeout(resolve, 25));
  await d.pg.exec(`
    truncate public.contract_signature_tokens, public.contract_documents, public.contract_parties, public.contracts, public.contract_number_series,
      public.contract_number_counters, public.contact_identities, public.contract_translations, public.company_lookup_cache, public.rate_limit_hits,
      public.audit_logs, public.notifications, public.documents, public.leads, public.properties, public.contacts, public.user_roles, public.profiles cascade;
    delete from public.contract_templates where organization_id is not null or kind = 'rent_agreement';
    delete from public.organizations;
    alter sequence public.contract_number_seq restart with 1001;`);
  d.storage.files.clear();
  d.storage.failUpload = null;
  cv0.signEmails.length = 0; cv0.finalEmails.length = 0; cv0.usage.length = 0; cv0.ai.calls.length = 0; cv0.ai.mode = "sensible"; cv0.ai.spoil = null;
  cv0.finalEmailAnswer = () => ({ sent: true });
  const insert = async (table: string, rows: Record<string, unknown>[]) => {
    const { error } = await d.admin.from(table).insert(rows);
    if (error) throw new Error(`cv0 seed ${table}: ${error.message}`);
  };
  await insert("organizations", [ORG_A_ROW, ORG_B_ROW]);
  await insert("profiles", [
    { id: ADMIN_A, organization_id: ORG_A, full_name: "Adina Administrator", email: "admin@agentie-fictiva.test", phone: "0700 000 010" },
    { id: AGENT_A, organization_id: ORG_A, full_name: "Andrei Agent", email: "agent@agentie-fictiva.test", phone: "0700 000 011" },
    { id: COLLEAGUE_A, organization_id: ORG_A, full_name: "Carmen Colegă", email: "colega@agentie-fictiva.test", phone: "0700 000 012" },
    { id: ADMIN_B, organization_id: ORG_B, full_name: "Bogdan Altundeva", email: "admin@demo-rezidential.test", phone: "0700 000 020" },
  ]);
  await insert("user_roles", [
    { user_id: ADMIN_A, organization_id: ORG_A, role: "agency_admin" }, { user_id: AGENT_A, organization_id: ORG_A, role: "agent" },
    { user_id: COLLEAGUE_A, organization_id: ORG_A, role: "agent" }, { user_id: ADMIN_B, organization_id: ORG_B, role: "agency_admin" },
  ]);
  await insert("contacts", [
    { id: C_ANA, organization_id: ORG_A, first_name: "Ana-Maria", last_name: "Exemplu", email: ANA.email, phone: ANA.phone, assigned_to: AGENT_A },
    { id: C_ION, organization_id: ORG_A, first_name: "Ion", last_name: "Fictiv", email: ION.email, phone: ION.phone, assigned_to: AGENT_A },
    { id: C_COLLEAGUE, organization_id: ORG_A, first_name: "Mara", last_name: "Născocită", email: MARA.email, phone: MARA.phone, assigned_to: COLLEAGUE_A },
  ]);
  await insert("properties", [
    { ...PROPERTY, id: P1, title: "Apartament de probă 2 camere", reference: "HB-TEST-77", address: "Str. Nicăieri nr. 11", price: 98765.5, commission: "3", assigned_to: AGENT_A, created_by: AGENT_A, owner_contact_id: C_ANA },
    { ...PROPERTY, id: P2, title: "Garsonieră de probă", reference: "HB-TEST-78", address: "Aleea Plăsmuită nr. 2", price: 87000, commission: "3% + TVA", rooms: 1, assigned_to: AGENT_A, created_by: AGENT_A },
    { ...PROPERTY, id: P3_RON, title: "Casă de probă", reference: "HB-TEST-79", address: "Str. Închipuită nr. 5", price: 450000, currency: "RON", commission: "2%", property_type: "house", assigned_to: AGENT_A, created_by: AGENT_A },
    { ...PROPERTY, id: P_COLLEAGUE, title: "Apartamentul colegei", reference: "HB-TEST-80", address: "Str. Colegei nr. 1", price: 70000, commission: "2500 EUR", assigned_to: COLLEAGUE_A, created_by: COLLEAGUE_A },
    { ...PROPERTY, id: P_B, organization_id: ORG_B, title: "Apartament din altă agenție", reference: "HB-ALT-1", address: "Str. Străină nr. 9", price: 55000, commission: "3", assigned_to: ADMIN_B, created_by: ADMIN_B },
  ]);
  // Baza de date reală are un șablon de platformă pentru închiriere care nu vine din nicio migrare; aici îl adaugă suita.
  await insert("contract_templates", [{ organization_id: null, kind: "rent_agreement", name: "Contract de închiriere (Habitoo)", body: "Conținutul juridic este randat dinamic din datele contractului." }]);
}

export async function templateId(kind: ContractKind): Promise<string> {
  const rows = await db().sql<{ id: string }>("select id from contract_templates where organization_id is null and kind = $1 and is_active", [kind]);
  if (!rows[0]) throw new Error(`cv0: lipsește șablonul ${kind}`);
  return rows[0].id;
}

/** Utilizatorul care lucrează acum: funcțiile de server primesc clientul lui. */
export function actAs(userId: string) {
  const profileEmail: Record<string, string> = { [ADMIN_A]: "admin@agentie-fictiva.test", [AGENT_A]: "agent@agentie-fictiva.test", [COLLEAGUE_A]: "colega@agentie-fictiva.test", [ADMIN_B]: "admin@demo-rezidential.test" };
  const supabase = db().as(userId, profileEmail[userId]);
  cv0.context = { supabase, userId };
  return { supabase: supabase as never, userId };
}

const party = (p: Person, role: string, extra: Record<string, unknown> = {}) => ({ role, ...p, ...extra });
export const AGENT_PARTY = { role: "agent", fullName: "Andrei Agent", email: "agent@agentie-fictiva.test" };

export type RequestOptions = {
  persons?: 1 | 2;
  language?: string;
  propertyId?: string | null;
  manual?: { address: string; rooms?: string };
  commission?: string;
  c5?: Partial<C5Form>;
  overrides?: Record<string, unknown>;
  /** Înlocuiește persoana principală (de exemplu fără date de act). */
  first?: Record<string, unknown>;
};

/** Cererea de creare, așa cum o trimite fereastra „Document nou” pentru fiecare tip. */
export async function requestFor(kind: ContractKind, options: RequestOptions = {}) {
  const two = options.persons === 2;
  const propertyId = options.propertyId === null ? undefined : options.propertyId ?? P1;
  const common = { templateId: await templateId(kind), ...(options.language ? { secondLanguage: options.language } : {}) };
  const first = (p: Person, role: string) => party(p, role, options.first);
  if (kind === "rent_agreement") {
    return {
      ...common, kind, ...(options.manual ? { manualPropertyAddress: options.manual.address, manualRooms: options.manual.rooms } : { propertyId }),
      price: 450.5, currency: "EUR", durationMonths: 12, startDate: "01.02.2027", destination: "locuinta", deposit: 900,
      includeInventory: true, inventory: [{ name: "Frigider", quantity: 1, condition: "Buna", notes: "" }, { name: "Canapea extensibila", quantity: 1, condition: "Foarte buna", notes: "pată mică pe brațul stâng" }],
      parties: [first(ANA, "landlord"), ...(two ? [party(MARA, "landlord")] : []), party(ION, "tenant"), ...(two ? [party(DAN, "tenant")] : [])],
      ...options.overrides,
    };
  }
  if (kind === "exclusive_representation") {
    return {
      ...common, kind, propertyId, price: 98765.5, currency: "EUR", durationMonths: 6, commission: options.commission ?? "3", negotiable: "DA",
      exclusiveProperty: { locality: "Orașul Test", street: "Nicăieri", streetNumber: "11", county: "Județul Demo", rooms: "2", layout: "decomandat", floor: "3", comfort: "1", bathrooms: "1", balconies: "1", usableSurface: "54", price: "98765.5", currency: "EUR" },
      parties: [AGENT_PARTY, first(ANA, "seller"), ...(two ? [party(MARA, "seller")] : [])],
      ...options.overrides,
    };
  }
  const form: C5Form = {
    ...defaultC5Form("București"), commission: options.commission ?? "3% + TVA din prețul de vânzare", propertyAddress: "Str. Nicăieri nr. 11, Orașul Test, Județul Demo",
    landBook: "123456", cadastralNumber: "654321", startDate: "01.02.2027", viewingDate: "20.01.2027", viewingPropertyIds: kind === "viewing" ? [P1, P2] : [], ...options.c5,
  };
  const parties = kind === "loan_for_use" ? { lender: first(ANA, "lender"), borrower: party(ION, "borrower") } : { client: first(kind === "viewing" ? ION : ANA, "client") };
  const second = !two ? {} : kind === "loan_for_use" ? { lender: party(MARA, "lender"), borrower: party(DAN, "borrower") } : { client: party(kind === "viewing" ? DAN : MARA, "client") };
  const built = buildC5Request(kind as C5Kind, form, parties as never, AGENT_PARTY as never, second as never);
  return { ...common, ...built, propertyId: kind === "viewing" ? undefined : propertyId, ...options.overrides };
}

/** Creează prin funcția de server a site-ului; întoarce identificatorul sau mesajul pe care îl vede agentul. */
export async function createOnSite(userId: string, input: unknown): Promise<{ id: string; warning: string | null } | { refused: string }> {
  actAs(userId);
  const { createContract } = await import("@/lib/contracts.functions");
  try {
    const made = await (createContract as unknown as (input: { data: unknown }) => Promise<{ id: string; identityWarning: string | null }>)({ data: input });
    return { id: made.id, warning: made.identityWarning };
  } catch (error) {
    return { refused: error instanceof Error ? error.message : String(error) };
  }
}
/**
 * CR1: pune două cereri pe același număr tipărit, ca și cum blocarea rândului agenției nu le-ar fi așezat una după
 * alta. Un declanșator de probă, rulat după cel real, dă fiecărui contract de comision numărul 1.
 */
export async function withSameNumber<T>(run: () => Promise<T>): Promise<T> {
  await db().pg.exec(`
    create or replace function public.cv0_same_number() returns trigger language plpgsql as $$
    begin if new.kind = 'commission' then new.doc_number := 1; end if; return new; end $$;
    create trigger contracts_zz_cv0_same_number before insert on public.contracts for each row execute function public.cv0_same_number();`);
  try { return await run(); } finally {
    await db().pg.exec("drop trigger contracts_zz_cv0_same_number on public.contracts; drop function public.cv0_same_number();");
  }
}
export async function mustCreate(userId: string, input: unknown): Promise<string> {
  const made = await createOnSite(userId, input);
  if ("refused" in made) throw new Error(`cv0: crearea a fost refuzată: ${made.refused}`);
  return made.id;
}

type ContractRow = { id: string; number: string; doc_series: string | null; doc_number: number | null; kind: string; title: string; status: string; body: string; data: Record<string, unknown>; price: number | null; currency: string | null; commission: string | null; document_path: string | null; signed_document_path: string | null; signed_at: string | null; created_at: string };
export async function contract(contractId: string): Promise<ContractRow> {
  const { data } = await db().admin.from("contracts").select("*").eq("id", contractId).single();
  return data as unknown as ContractRow;
}
export async function partiesOf(contractId: string) {
  const { data } = await db().admin.from("contract_parties").select("*").eq("contract_id", contractId).order("sign_order");
  return (data ?? []) as unknown as { id: string; role: string; full_name: string; email: string | null; signed_at: string | null; contact_id: string | null; cnp_enc: string | null; sign_order: number }[];
}

/** Generează PDF-ul cu funcția reală și îl citește din spațiul de fișiere. */
export async function pdfOf(contractId: string, actor = AGENT_A) {
  const { renderAndStorePdf } = await import("@/lib/contracts.functions");
  const made = await renderAndStorePdf(contractId, actor);
  const bytes = db().storage.files.get(`contract-documents/${made.path}`);
  if (!bytes) throw new Error("cv0: PDF-ul nu a ajuns în spațiul de fișiere");
  return { ...made, bytes, text: pdfText(bytes) };
}

const scratch = mkdtempSync(join(tmpdir(), "cv0-"));
let scratchCount = 0;
/** Textul PDF-ului, extras cu `pdftotext` (același fișier pe care îl primește semnatarul). */
export function pdfText(bytes: Uint8Array): string {
  const file = join(scratch, `doc-${(scratchCount += 1)}.pdf`);
  writeFileSync(file, bytes);
  return execFileSync("pdftotext", ["-layout", "-enc", "UTF-8", file, "-"], { encoding: "utf8" });
}
export const pdfPages = (text: string) => text.split("\f").filter((page) => page.trim() !== "").length;
/** Textul fără întreruperi de rând, pentru căutarea unei propoziții care trece pe rândul următor. */
export const flat = (text: string) => text.replace(/\s+/g, " ");

const OUT = process.env["CV0_OUT"];
/** Păstrează PDF-ul pentru a fi privit (doar când suita rulează cu `CV0_OUT`). */
export function keepPdf(name: string, bytes: Uint8Array) {
  if (!OUT) return;
  mkdirSync(join(OUT, "pdf"), { recursive: true });
  writeFileSync(join(OUT, "pdf", `${name}.pdf`), bytes);
}

/* ------------------------------------------------------------------ */
/* Scenarii și rezultate                                               */
/* ------------------------------------------------------------------ */

export type Verdict = "merge" | "nu merge" | "merge greșit";
export type ResultRow = { area: string; scenario: string; verdict: Verdict; message: string; file: string; defect: string | null; how: "rulat" };
const results: ResultRow[] = [];
type Say = (message: string) => void;

/** Scenariu care merge: un test obișnuit. `say` notează mesajul pe care îl vede agentul. */
export function works(area: string, scenario: string, run: (say: Say) => Promise<void>) {
  it(`${area} · ${scenario}`, async () => {
    let message = "";
    await run((text) => { message = text; });
    results.push({ area, scenario, verdict: "merge", message, file: "", defect: null, how: "rulat" });
  });
}

/**
 * Scenariu cu defect. `observe` arată cum se poartă codul acum (test obișnuit, trebuie să treacă), iar `shouldBe`
 * spune cum ar trebui să fie și rămâne `it.fails`, cu motivul în nume, până la reparație.
 */
export function defect<T>(
  meta: { area: string; scenario: string; verdict: Exclude<Verdict, "merge">; code: string; reason: string; file: string },
  observe: (say: Say) => Promise<T>,
  shouldBe: (seen: T) => void | Promise<void>,
) {
  let seen: { value: T } | null = null;
  it(`${meta.area} · ${meta.scenario} [cum merge acum]`, async () => {
    let message = "";
    const value = await observe((text) => { message = text; });
    seen = { value };
    results.push({ area: meta.area, scenario: meta.scenario, verdict: meta.verdict, message, file: meta.file, defect: meta.code, how: "rulat" });
  });
  it.fails(`${meta.area} · ${meta.scenario} — DEFECT ${meta.code}: ${meta.reason}`, async () => {
    // Fără observație (testul de mai sus a picat) nu se aruncă nimic, deci acest test apare ca eșuat.
    if (!seen) return;
    await shouldBe(seen.value);
  });
}

/** Deschide baza de date o dată pe fișier și scrie rezultatele la final. */
export function useWorld(file: string) {
  beforeAll(async () => {
    cv0.db = await openCv0Db();
    await seed();
  });
  afterAll(async () => {
    // Niciun apel spre exterior (AI, portaluri, email) nu a fost nici măcar încercat.
    expect(cv0.blocked).toEqual([]);
    if (OUT) {
      mkdirSync(OUT, { recursive: true });
      writeFileSync(join(OUT, `rezultate-${file}.json`), JSON.stringify(results, null, 1));
    }
    await cv0.db?.close();
    cv0.db = null;
  });
}

export { expect };
