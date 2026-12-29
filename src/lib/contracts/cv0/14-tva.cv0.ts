// CV0 · 14 — TV2: starea de plătitor de TVA a agenției vine de la ANAF la fiecare răspuns, CUI-ul se tipărește cu „RO”
// numai la firmele plătitoare, contractele deja trimise nu se schimbă, iar schimbarea stării este anunțată.
// ANAF este simulat; firmele sunt inventate.
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, expect, vi } from "vitest";
import { encryptPii } from "../crypto.server";
import { regeneratePdf, send } from "./life";
import { cv0, db } from "./state";
import { ADMIN_A, AGENT_A, ANA, C_ANA, C_ION, CUI_A, ION, ORG_A, ORG_B, CUI_B, actAs, contract, flat, mustCreate, pdfOf, requestFor, seed, useWorld, works, type Person } from "./world";

useWorld("14-tva");
const AREA = "14 Plătitor de TVA";
const T0 = "2027-03-01T01:05:00.000Z";
const DAY = 86_400_000;
const later = (iso: string, ms: number) => new Date(new Date(iso).getTime() + ms).toISOString();
const BECAME = "Firma a devenit plătitoare de TVA";
const CEASED = "Firma nu mai este plătitoare de TVA";

/** Răspunsul registrului pentru agenția A, cu aceleași date ca în baza de probă; numai starea de TVA diferă. */
const answer = (vat: boolean) => (cui: number) => ({
  cod: 200, message: "SUCCESS",
  found: [{
    date_generale: { cui, denumire: "AGENTIA FICTIVA NORD IMOBILIARE SRL", adresa: "", nrRegCom: "J40/9999/2020", telefon: "", codPostal: "30001", stare_inregistrare: "INREGISTRAT din data 10.05.2019" },
    inregistrare_scop_Tva: { scpTVA: vat },
    stare_inactiv: { statusInactivi: false, dataInactivare: "", dataRadiere: "" },
    adresa_sediu_social: { sdenumire_Strada: "Str. Sediului", snumar_Strada: "10", sdenumire_Localitate: "Sector 3 Mun. Bucureşti", sdenumire_Judet: "MUNICIPIUL BUCUREŞTI", sdetalii_Adresa: "Bl. A1", scod_Postal: "30001" },
  }],
  notFound: [],
});
const anaf = (vat: boolean) => { cv0.anaf.answer = answer(vat); };

type Preview = { ok: boolean; notices?: string[]; diffs?: unknown[] };
const fns = async () => (await import("@/lib/company-lookup.functions")) as unknown as Record<string, (input?: { data?: unknown }) => Promise<never>>;
const preview = async () => { actAs(ADMIN_A); return (await fns())["previewAnafReload"]!() as Promise<Preview>; };
const org = async (orgId = ORG_A) => (await db().sql<Record<string, unknown>>("select * from organizations where id = $1", [orgId]))[0]!;
const setVat = (value: boolean | null, orgId = ORG_A) => db().pg.query("update organizations set company_vat_payer = $2 where id = $1", [orgId, value]);
const setCui = (value: string) => db().pg.query("update organizations set cui = $2 where id = $1", [ORG_A, value]);
const notices = async () => db().sql<{ user_id: string; title: string; body: string; link: string }>("select user_id, title, body, link from notifications where type = 'company' order by created_at, title");
const vatLog = async () => db().sql<{ actor_id: string | null; old_values: unknown; new_values: unknown }>("select actor_id, old_values, new_values from audit_logs where action = 'organization.company_vat_changed' order by created_at");
async function recheck() {
  const { recheckCompanies } = await import("@/lib/company-recheck.server");
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return recheckCompanies(supabaseAdmin, { sleep: async () => undefined });
}
/** Agenția A scadentă la verificarea automată; B iese din verificare (agenție suspendată). */
async function due() {
  await db().pg.query("update organizations set company_status = 'activa', company_verified_at = $2, company_sync_attempted_at = null where id = $1", [ORG_A, later(T0, -31 * DAY)]);
  await db().pg.query("update organizations set status = 'suspended' where id = $1", [ORG_B]);
}

beforeEach(async () => {
  await seed();
  cv0.anaf.calls.length = 0;
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(T0));
});
afterEach(() => { vi.useRealTimers(); });

/* ---------------- „Reîncarcă datele din ANAF” ---------------- */

for (const [label, before, now, text] of [["devine plătitoare", false, true, BECAME], ["nu mai este plătitoare", true, false, CEASED]] as const) {
  works(AREA, `Reîncarcă: firma ${label} de TVA — starea se salvează și schimbarea apare lângă diferențe, o singură dată`, async (say) => {
    await setVat(before);
    anaf(now);
    const first = await preview();
    expect(first).toMatchObject({ ok: true, diffs: [], notices: [text] });
    expect((await org())["company_vat_payer"]).toBe(now);
    expect(await vatLog()).toEqual([{ actor_id: ADMIN_A, old_values: { company_vat_payer: before }, new_values: { company_vat_payer: now } }]);
    // A doua reîncărcare (același răspuns, păstrat 5 minute) nu mai are ce anunța.
    expect((await preview()).notices).toEqual([]);
    expect(await vatLog()).toHaveLength(1);
    expect(await notices()).toEqual([]);
    say(text);
  });
}

works(AREA, "Reîncarcă: stare necunoscută până acum — se completează fără să fie arătată ca schimbare", async (say) => {
  expect((await org())["company_vat_payer"]).toBeNull();
  anaf(true);
  expect(await preview()).toMatchObject({ ok: true, notices: [] });
  expect((await org())["company_vat_payer"]).toBe(true);
  expect(await vatLog()).toEqual([]);
  say("Plătitor de TVA: Da; nicio schimbare anunțată.");
});

works(AREA, "Reîncarcă: ANAF nu răspunde — starea de TVA salvată rămâne", async (say) => {
  await setVat(true);
  cv0.anaf.answer = () => new Error("timeout");
  expect((await preview()).ok).toBe(false);
  expect((await org())["company_vat_payer"]).toBe(true);
  say("Starea rămâne „Da”.");
});

/* ---------------- verificarea automată lunară ---------------- */

for (const [label, before, now, text] of [["devine plătitoare", false, true, BECAME], ["nu mai este plătitoare", true, false, CEASED]] as const) {
  works(AREA, `Verificarea lunară: firma ${label} de TVA — starea se actualizează singură și adminul primește anunțul`, async (say) => {
    await due();
    await setVat(before);
    anaf(now);
    expect(await recheck()).toMatchObject({ checked: 1, statusChanged: 0, dataNotices: 0 });
    expect((await org())["company_vat_payer"]).toBe(now);
    expect(await notices()).toEqual([{ user_id: ADMIN_A, title: text, body: "Detalii în Setări → Agenție.", link: "/app/settings?tab=agency" }]);
    expect(await vatLog()).toEqual([{ actor_id: null, old_values: { company_vat_payer: before }, new_values: { company_vat_payer: now } }]);
    expect([...cv0.signEmails, ...cv0.finalEmails]).toEqual([]);
    say(text);
  });
}

works(AREA, "Verificarea lunară: aceeași stare sau stare necunoscută până acum — niciun anunț", async (say) => {
  await due();
  anaf(true);
  await recheck();
  expect((await org())["company_vat_payer"]).toBe(true);
  await due();
  vi.setSystemTime(new Date(later(T0, DAY)));
  await recheck();
  expect(await notices()).toEqual([]);
  expect(await vatLog()).toEqual([]);
  say("Niciun anunț.");
});

/* ---------------- completarea pentru agențiile existente ---------------- */

works(AREA, "Completarea inițială: din ultimul răspuns ANAF păstrat, fără anunțuri; fără răspuns păstrat rămâne necunoscut; rulată de două ori dă același rezultat", async (say) => {
  const cache = (cui: string, result: unknown, found = true) => db().pg.query("insert into company_lookup_cache (cui, result, found) values ($1, $2::jsonb, $3)", [cui, JSON.stringify(result), found]);
  await cache(CUI_A, { cui: CUI_A, legalName: "AGENTIA FICTIVA NORD IMOBILIARE SRL", status: "activa", vatPayer: true });
  const before = await org();
  const migration = readFileSync(new URL("../../../../drizzle/migrations/0449_tv2_company_vat_payer.sql", import.meta.url), "utf8");
  for (let run = 0; run < 2; run += 1) {
    await db().pg.exec(migration);
    expect((await org())["company_vat_payer"]).toBe(true); // CUI salvat cu „RO”, răspuns păstrat după cifre
    expect((await org(ORG_B))["company_vat_payer"]).toBeNull(); // fără răspuns păstrat
  }
  const after = await org();
  for (const field of ["legal_name", "cui", "registered_address", "city", "county", "company_status", "company_verified_at"]) expect(after[field], field).toEqual(before[field]);
  expect(await notices()).toEqual([]);
  expect(await vatLog()).toEqual([]);
  expect(cv0.anaf.calls).toEqual([]);
  // O valoare deja cunoscută nu este înlocuită de un răspuns păstrat mai vechi.
  await setVat(false);
  await db().pg.exec(migration);
  expect((await org())["company_vat_payer"]).toBe(false);
  // Un răspuns păstrat „negăsit” sau fără informația de TVA nu completează nimic.
  await cache(CUI_B, { cui: CUI_B, legalName: "DEMO REZIDENTIAL SRL", status: "activa" });
  await db().pg.exec(migration);
  expect((await org(ORG_B))["company_vat_payer"]).toBeNull();
  say("A: Da · B: Neverificat · niciun anunț.");
});

works(AREA, "Agenția nu își poate schimba singură starea de TVA, nici prin cerere directă către baza de date", async (say) => {
  await setVat(false);
  const asAdmin = (sql: string) => db().pg.transaction(async (tx) => {
    await tx.query("select set_config('test.uid', $1, true)", [ADMIN_A]);
    await tx.exec("set local role authenticated");
    return tx.query(sql);
  });
  await expect(asAdmin(`update organizations set company_vat_payer = true where id = '${ORG_A}'`)).rejects.toThrow("Starea de plătitor de TVA vine de la ANAF și nu poate fi modificată.");
  // Celelalte date pe care le poate schimba rămân editabile.
  await asAdmin(`update organizations set phone = '0700 000 901' where id = '${ORG_A}'`);
  expect(await org()).toMatchObject({ company_vat_payer: false, phone: "0700 000 901" });
  say("Starea de plătitor de TVA vine de la ANAF și nu poate fi modificată.");
});

/* ---------------- CUI-ul tipărit în contracte ---------------- */

const DIGITS = CUI_A;
const AGENCY_KINDS = ["commission", "viewing", "exclusive_representation"] as const;
const SAVED = [["numai cu cifre", DIGITS], ["cu „RO” deja în față", `RO${DIGITS}`]] as const;
const STATES = [["plătitoare de TVA", true, `RO${DIGITS}`], ["neplătitoare de TVA", false, DIGITS]] as const;

for (const [state, vat, printed] of STATES) for (const [form, saved] of SAVED) {
  works(AREA, `Contract nou, firmă ${state}, CUI salvat ${form}: se tipărește „${printed}” în text, în antet și în datele păstrate`, async (say) => {
    for (const kind of AGENCY_KINDS) {
      await seed();
      await setCui(saved);
      await setVat(vat);
      const row = await contract(await mustCreate(AGENT_A, await requestFor(kind)));
      expect(row.body, kind).toMatch(new RegExp(`C\\.?U\\.?I\\.?\\s+${printed}\\b`, "i"));
      expect(row.body, kind).not.toContain("RORO");
      if (!vat) expect(row.body, kind).not.toContain(`RO${DIGITS}`);
      expect((row.data as { agency: { cui: string } }).agency.cui, kind).toBe(printed);
      const pdf = flat((await pdfOf(row.id)).text);
      expect(pdf, kind).toContain(`CUI ${printed} · J40/9999/2020`);
      expect(pdf, kind).not.toContain("RORO");
      if (!vat) expect(pdf, kind).not.toContain(`RO${DIGITS}`);
    }
    say(`CUI ${printed}`);
  });
}

works(AREA, "Contract nou, stare de TVA necunoscută: CUI-ul se tipărește exact cum este salvat, ca până acum", async (say) => {
  for (const [, saved] of SAVED) {
    await seed();
    await setCui(saved);
    const row = await contract(await mustCreate(AGENT_A, await requestFor("commission")));
    expect((row.data as { agency: { cui: string } }).agency.cui).toBe(saved);
    expect(flat((await pdfOf(row.id)).text)).toContain(`CUI ${saved} · J40/9999/2020`);
  }
  say("Neschimbat.");
});

async function storedIdentity(contactId: string, p: Person) {
  const { error } = await db().admin.from("contact_identities").insert({
    contact_id: contactId, doc_type: "ci", full_name: p.fullName, birth_date: "1990-01-01", citizenship: "română", id_issuer: p.idIssuer, id_issued_on: "2021-03-11",
    address: p.address, address_source: "act", extracted_at: "2026-12-01T10:00:00Z", confirmed_by: AGENT_A,
    cnp_enc: encryptPii(p.cnp), id_series_enc: encryptPii(p.idSeries), id_number_enc: encryptPii(p.idNumber),
  });
  if (error) throw new Error(error.message);
}
async function fromCrm(kind: "commission" | "exclusive_representation") {
  await storedIdentity(C_ANA, ANA);
  await storedIdentity(C_ION, ION);
  const input = (await requestFor(kind)) as { parties: { fullName: string; contactId?: string }[] };
  for (const party of input.parties) {
    if (party.fullName === ANA.fullName) party.contactId = C_ANA;
    if (party.fullName === ION.fullName) party.contactId = C_ION;
  }
  return mustCreate(AGENT_A, { ...input, contactId: C_ANA });
}
async function messages(contractId: string) {
  actAs(AGENT_A);
  const { checkContractBeforeSigning } = await import("../check.functions");
  return (await (checkContractBeforeSigning as unknown as (input: { data: unknown }) => Promise<{ issues: { message: string }[] }>)({ data: { id: contractId } })).issues.map((issue) => issue.message);
}

for (const [label, before, now, old] of [["devine plătitoare", false, true, DIGITS], ["nu mai este plătitoare", true, false, `RO${DIGITS}`]] as const) {
  works(AREA, `Contract trimis la semnat, apoi firma ${label} de TVA: textul, antetul și datele păstrate rămân; verificarea nu semnalează CUI-ul`, async (say) => {
    await setCui(DIGITS);
    await setVat(before);
    const id = await fromCrm("commission");
    const sent = await contract(id);
    await send(id);
    await setVat(now);
    await regeneratePdf(id);
    const after = await contract(id);
    expect(after.body).toBe(sent.body);
    expect((after.data as { agency: { cui: string } }).agency.cui).toBe(old);
    expect(flat((await pdfOf(id)).text)).toContain(`CUI ${old} · J40/9999/2020`);
    expect(await messages(id)).toEqual([]);
    // Un contract nou, creat după schimbare, are forma nouă.
    const fresh = await contract(await mustCreate(AGENT_A, await requestFor("commission")));
    expect((fresh.data as { agency: { cui: string } }).agency.cui).toBe(now ? `RO${DIGITS}` : DIGITS);
    say(`Contractul trimis: CUI ${old}. Contractul nou: CUI ${now ? `RO${DIGITS}` : DIGITS}.`);
  });
}

works(AREA, "Contract vechi trimis la semnat, fără date păstrate: la regenerare antetul păstrează CUI-ul cum era salvat", async (say) => {
  await setCui(DIGITS);
  const id = await mustCreate(AGENT_A, await requestFor("commission"));
  await send(id);
  await db().pg.query("update contracts set data = data - 'agency' where id = $1", [id]);
  await setVat(true);
  await regeneratePdf(id);
  expect(flat((await pdfOf(id)).text)).toContain(`CUI ${DIGITS} · J40/9999/2020`);
  expect((( await contract(id)).data as { agency: { cui: string } }).agency.cui).toBe(DIGITS);
  say(`CUI ${DIGITS}`);
});

works(AREA, "Verificarea contractului: „RO…” și cifrele sunt același CUI; un alt CUI este semnalat", async (say) => {
  await setCui(DIGITS);
  await setVat(true);
  const id = await fromCrm("commission");
  expect(((await contract(id)).data as { agency: { cui: string } }).agency.cui).toBe(`RO${DIGITS}`);
  expect(await messages(id)).toEqual([]);
  await setCui(`RO ${DIGITS}`);
  expect(await messages(id)).toEqual([]);
  await setCui("RO11111111");
  expect(await messages(id)).toEqual(["CUI agenție: nu corespunde cu datele agenției."]);
  say("CUI agenție: nu corespunde cu datele agenției. (numai la alt CUI)");
});
