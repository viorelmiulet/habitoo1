// CV0 · 12 — CR5: datele firmei rămân la zi cu ANAF. „Reîncarcă datele din ANAF” întreabă registrul din nou și
// salvează starea la fiecare reîncărcare reușită; verificarea automată, o dată la 30 de zile, actualizează singură
// numai starea fiscală și anunță adminul când diferă datele. ANAF este simulat; firmele sunt inventate.
import { afterEach, beforeEach, expect, vi } from "vitest";
import { cv0, db } from "./state";
import { ADMIN_A, ADMIN_B, AGENT_A, CUI_A, ORG_A, ORG_A_ROW, ORG_B, SEAT_A, actAs, id, seed, useWorld, validCui, withSeat, works } from "./world";

useWorld("12-anaf-la-zi");
const AREA = "12 ANAF la zi";
const T0 = "2027-03-01T01:05:00.000Z";
const at = (iso: string) => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date(iso)); };
const later = (iso: string, ms: number) => new Date(new Date(iso).getTime() + ms).toISOString();
const MIN = 60_000, DAY = 86_400_000;

type Firm = { name?: string; registry?: string; locality?: string; county?: string; street?: string; number?: string; details?: string; postal?: string; inactive?: string; struck?: string };
/** Răspunsul registrului pentru agenția A, cu aceleași date ca în baza de probă. */
function body(cui: number, over: Firm = {}) {
  return {
    cod: 200, message: "SUCCESS",
    found: [{
      date_generale: { cui, denumire: over.name ?? "AGENTIA FICTIVA NORD IMOBILIARE SRL", adresa: "", nrRegCom: over.registry ?? "J40/9999/2020", telefon: "", codPostal: over.postal ?? "30001", stare_inregistrare: over.struck ? "RADIERE din data 01.02.2027" : "INREGISTRAT din data 10.05.2019" },
      inregistrare_scop_Tva: { scpTVA: true },
      stare_inactiv: { statusInactivi: Boolean(over.inactive), dataInactivare: over.inactive ?? "", dataRadiere: over.struck ?? "" },
      adresa_sediu_social: { sdenumire_Strada: over.street ?? "Str. Sediului", snumar_Strada: over.number ?? "10", sdenumire_Localitate: over.locality ?? "Sector 3 Mun. Bucureşti", sdenumire_Judet: over.county ?? "MUNICIPIUL BUCUREŞTI", sdetalii_Adresa: over.details ?? "Bl. A1", scod_Postal: over.postal ?? "30001" },
    }],
    notFound: [],
  };
}
const anaf = (over: Firm = {}) => { cv0.anaf.answer = (cui) => body(cui, over); };
const down = () => { cv0.anaf.answer = () => new Error("timeout"); };

type Preview = { ok: boolean; message?: string; status?: string; version?: string; verifiedAt?: string; diffs?: { field: string; label: string; current: string | null; next: string }[] };
type Applied = { ok: boolean; changed?: string[]; stale?: boolean; version?: string; diffs?: Preview["diffs"] };
const fns = async () => (await import("@/lib/company-lookup.functions")) as unknown as Record<string, (input?: { data?: unknown }) => Promise<never>>;
const preview = async (userId = ADMIN_A) => { actAs(userId); return (await fns())["previewAnafReload"]!() as Promise<Preview>; };
const apply = async (fields: string[], version?: string) => { actAs(ADMIN_A); return (await fns())["applyAnafReload"]!({ data: { fields, ...(version ? { version } : {}) } }) as Promise<Applied>; };
const lookup = async (cui: string) => (await fns())["lookupCompanyByCui"]!({ data: { cui } }) as Promise<{ ok: boolean }>;
const org = async (orgId = ORG_A) => (await db().sql<Record<string, string | null>>("select * from organizations where id = $1", [orgId]))[0]!;
const iso = (value: unknown) => (value ? new Date(value as string).toISOString() : null);
const notices = async () => db().sql<{ user_id: string; organization_id: string; type: string; title: string; body: string; link: string }>("select user_id, organization_id, type, title, body, link from notifications where type = 'company' order by created_at, title");
const shown = (list: Preview["diffs"]) => (list ?? []).map((diff) => `${diff.label}: ${diff.current} → ${diff.next}`);

/** Agenția A verificată la `when`, ca firmă activă; agenția B verificată de curând, ca să nu fie scadentă. */
async function verified(when: string, orgId = ORG_A) {
  await db().pg.query("update organizations set company_status = 'activa', company_verified_at = $2, company_sync_attempted_at = null where id = $1", [orgId, when]);
}
/** Scenariile care trec peste 30 de zile urmăresc numai agenția A: B iese din verificare (agenție suspendată). */
const onlyA = () => db().pg.query("update organizations set status = 'suspended' where id = $1", [ORG_B]);
const pauses: number[] = [];
async function recheck(options: { stopAt?: number; clock?: () => number } = {}) {
  const { recheckCompanies } = await import("@/lib/company-recheck.server");
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return recheckCompanies(supabaseAdmin, { sleep: async (ms) => { pauses.push(ms); }, ...options });
}

beforeEach(async () => {
  await seed();
  cv0.anaf.calls.length = 0; pauses.length = 0;
  anaf();
  at(T0);
  await verified(later(T0, -31 * DAY));
  await verified(later(T0, -2 * DAY), ORG_B);
});
afterEach(() => { vi.useRealTimers(); });

/* ---------------- „Reîncarcă datele din ANAF” ---------------- */

works(AREA, "Reîncarcă: răspunsul păstrat de o căutare de acum o oră este ocolit, iar ANAF are alte date", async (say) => {
  await lookup(CUI_A); // cineva a căutat firma (de exemplu la înscriere): răspunsul se păstrează 24 de ore
  expect(cv0.anaf.calls).toHaveLength(1);
  at(later(T0, 60 * MIN));
  anaf({ name: "AGENTIA FICTIVA NORD GRUP SRL" });
  const seen = await preview();
  expect(shown(seen.diffs)).toEqual(["Denumire legală: AGENTIA FICTIVA NORD IMOBILIARE SRL → AGENTIA FICTIVA NORD GRUP SRL"]);
  expect(cv0.anaf.calls).toHaveLength(2);
  expect((await org())["legal_name"]).toBe("AGENTIA FICTIVA NORD IMOBILIARE SRL"); // denumirea se schimbă numai la „Aplică”
  say("ANAF întrebat din nou; diferența de denumire apare.");
});

works(AREA, "Reîncarcă fără diferențe, dar cu starea schimbată: starea fiscală și data verificării se salvează fără nicio confirmare", async (say) => {
  anaf({ inactive: "2027-02-10" });
  const seen = await preview();
  expect(seen).toMatchObject({ ok: true, diffs: [], status: "inactiva", verifiedAt: T0 });
  const saved = await org();
  expect(saved["company_status"]).toBe("inactiva");
  expect(iso(saved["company_inactive_since"])!.slice(0, 10)).toBe("2027-02-10");
  expect(iso(saved["company_verified_at"])).toBe(T0);
  const { roDateTime } = await import("@/lib/contracts/printed");
  expect(roDateTime(new Date(seen.verifiedAt!)).slice(0, -3)).toBe("01.03.2027, 03:05"); // „Verificat la ANAF:”, pe ora României
  say("Stare „inactivă” din 10.02.2027; „Verificat la ANAF: 01.03.2027, 03:05”.");
});

works(AREA, "Reîncarcă fără diferențe și fără schimbare de stare: se salvează numai data verificării", async (say) => {
  const before = await org();
  expect(await preview()).toMatchObject({ ok: true, diffs: [], status: "activa" });
  const after = await org();
  expect(iso(after["company_verified_at"])).toBe(T0);
  for (const field of ["legal_name", "registered_address", "city", "county", "postal_code", "trade_registry_number", "company_status"]) expect(after[field], field).toBe(before[field]);
  say("Verificat la ANAF: 01.03.2027, 03:05; nimic altceva schimbat.");
});

for (const [label, answer, message] of [
  ["nu răspunde", () => new Error("timeout"), "Registrul ANAF nu răspunde acum. Încearcă mai târziu."],
  ["răspunde cu eroare 503", () => 503, "Registrul ANAF nu răspunde acum. Încearcă mai târziu."],
  ["nu are niciun răspuns pentru CUI", () => ({ found: [], notFound: [Number(CUI_A)] }), "ANAF nu are date pentru acest CUI."],
] as const) {
  works(AREA, `Reîncarcă atunci când ANAF ${label}: nimic din ce era salvat nu se schimbă, iar firma nu devine radiată`, async (say) => {
    const before = await org();
    cv0.anaf.answer = answer;
    expect(await preview()).toEqual({ ok: false, message });
    const after = await org();
    for (const field of ["legal_name", "registered_address", "city", "county", "company_status", "company_inactive_since"]) expect(after[field], field).toBe(before[field]);
    expect(iso(after["company_verified_at"])).toBe(iso(before["company_verified_at"]));
    say(message);
  });
}

works(AREA, "Două apăsări la rând pe „Reîncarcă”: ANAF este întrebat o singură dată în 5 minute pentru o agenție", async (say) => {
  const first = await preview();
  at(later(T0, 4 * MIN + 59_000));
  anaf({ name: "AGENTIA FICTIVA NORD GRUP SRL" });
  const second = await preview();
  expect(cv0.anaf.calls).toHaveLength(1);
  expect(second).toMatchObject({ diffs: [], version: first.version, verifiedAt: T0 });
  at(later(T0, 5 * MIN + 1000));
  const third = await preview();
  expect(cv0.anaf.calls).toHaveLength(2);
  expect(third.diffs).toHaveLength(1);
  expect(third.version).not.toBe(first.version);
  say("A doua apăsare arată același răspuns; după 5 minute ANAF este întrebat din nou.");
});

works(AREA, "„Aplică” folosește exact răspunsul arătat, fără o nouă întrebare la ANAF", async (say) => {
  anaf({ name: "AGENTIA FICTIVA NORD GRUP SRL" });
  const seen = await preview();
  at(later(T0, 20 * MIN));
  anaf({ name: "AGENTIA FICTIVA NORD HOLDING SRL" }); // ANAF s-a schimbat, dar nimeni nu a mai reîncărcat
  expect(await apply(["legal_name"], seen.version)).toEqual({ ok: true, changed: ["legal_name"] });
  expect(cv0.anaf.calls).toHaveLength(1);
  expect((await org())["legal_name"]).toBe("AGENTIA FICTIVA NORD GRUP SRL");
  say("Salvat „AGENTIA FICTIVA NORD GRUP SRL”, exact cum a fost arătat.");
});

works(AREA, "Datele s-au schimbat între previzualizare și „Aplică”: nu se salvează nimic, diferențele se arată din nou", async (say) => {
  await withSeat();
  anaf({ name: "AGENTIA FICTIVA NORD GRUP SRL" });
  const seen = await preview();
  at(later(T0, 6 * MIN));
  anaf({ name: "AGENTIA FICTIVA NORD HOLDING SRL", street: "Bd. Mutării" });
  const other = await preview(); // o altă fereastră a reîncărcat între timp
  const answer = await apply(["legal_name"], seen.version);
  expect(answer).toMatchObject({ ok: false, stale: true, version: other.version });
  expect(shown(answer.diffs)).toEqual([
    "Denumire legală: AGENTIA FICTIVA NORD IMOBILIARE SRL → AGENTIA FICTIVA NORD HOLDING SRL",
    `Sediul social: ${SEAT_A} → București, Sector 3, Bd. Mutării, nr. 10, bl. A1, cod poștal 030001`,
  ]);
  expect((await org())["legal_name"]).toBe("AGENTIA FICTIVA NORD IMOBILIARE SRL");
  expect(await apply(["legal_name"], answer.version)).toEqual({ ok: true, changed: ["legal_name"] });
  expect((await org())["legal_name"]).toBe("AGENTIA FICTIVA NORD HOLDING SRL");
  say("Prima aplicare refuzată cu diferențele noi; a doua salvează ce a fost arătat.");
});

works(AREA, "Sediu salvat în altă formă („STR. … SAT DUDU COM. CHIAJNA”): „Reîncarcă” nu îl arată ca schimbare; orașul biroului rămâne al agenției", async (say) => {
  // TV3: sediul complet se compară cu sediul complet. Orașul, județul și codul poștal sunt ale biroului și nu mai apar ca diferențe.
  await db().pg.query("update organizations set city = 'Dudu Com. Chiajna', county = 'Ilfov', registered_address = 'Str. Rezervelor, nr. 56', postal_code = '077040' where id = $1", [ORG_A]);
  await withSeat("STR. REZERVELOR NR.56, SAT DUDU COM. CHIAJNA, JUD. ILFOV, 077040", "Dudu Com. Chiajna", "ILFOV");
  anaf({ locality: "Sat Dudu Com. Chiajna", county: "ILFOV", street: "Str. Rezervelor", number: "56", details: "", postal: "77040" });
  const seen = await preview();
  expect(shown(seen.diffs)).toEqual([]);
  expect(await notices()).toEqual([]);
  // Forma unică se scrie fără întrebare; biroul rămâne cum l-a scris agenția.
  expect(await org()).toMatchObject({
    registered_seat: "Str. Rezervelor, nr. 56, sat Dudu, com. Chiajna, jud. Ilfov, cod poștal 077040", registered_city: "Dudu, com. Chiajna", registered_county: "Ilfov",
    city: "Dudu Com. Chiajna", county: "Ilfov", postal_code: "077040", registered_address: "Str. Rezervelor, nr. 56",
  });
  say("Nicio diferență arătată; sediul rămâne același, în forma unică.");
});

works(AREA, "Reîncarcă cerut de un agent", async (say) => {
  let message = "";
  try { await preview(AGENT_A); } catch (error) { message = error instanceof Error ? error.message : ""; }
  expect(message).toBe("Doar adminul agenției poate actualiza datele firmei.");
  expect(cv0.anaf.calls).toEqual([]);
  say(message);
});

/* ---------------- verificarea automată ---------------- */

works(AREA, "Verificarea automată: agenția verificată acum 31 de zile este întrebată, cea verificată acum 2 zile nu", async (say) => {
  const summary = await recheck();
  expect(summary).toEqual({ due: 1, checked: 1, unavailable: 0, statusChanged: 0, dataNotices: 0 });
  expect(cv0.anaf.calls).toEqual([Number(CUI_A)]);
  expect(iso((await org())["company_verified_at"])).toBe(T0);
  expect(iso((await org(ORG_B))["company_verified_at"])).toBe(later(T0, -2 * DAY));
  expect(await notices()).toEqual([]);
  say("O singură întrebare la ANAF; data verificării agenției A devine 01.03.2027.");
});

works(AREA, "Verificarea automată cu 29 de zile de la ultima verificare: nimeni nu este întrebat", async (say) => {
  await verified(later(T0, -29 * DAY));
  expect((await recheck()).due).toBe(0);
  expect(cv0.anaf.calls).toEqual([]);
  say("Nicio întrebare la ANAF.");
});

works(AREA, "Verificarea automată nu atinge agențiile suspendate, anulate sau fără CUI valid", async (say) => {
  await db().pg.query("update organizations set status = 'suspended' where id = $1", [ORG_A]);
  await db().pg.query("update organizations set cui = 'RO123', company_verified_at = null where id = $1", [ORG_B]);
  expect((await recheck()).due).toBe(0);
  expect(cv0.anaf.calls).toEqual([]);
  say("Nicio întrebare la ANAF.");
});

for (const [label, answer] of [["nu răspunde", () => new Error("timeout")], ["nu are niciun răspuns pentru CUI", () => ({ found: [], notFound: [Number(CUI_A)] })]] as const) {
  works(AREA, `Verificarea automată când ANAF ${label}: nimic nu se schimbă, firma nu devine radiată, se reîncearcă în altă zi`, async (say) => {
    const before = await org();
    cv0.anaf.answer = answer;
    expect(await recheck()).toMatchObject({ due: 1, checked: 0, unavailable: 1 });
    const after = await org();
    for (const field of ["legal_name", "registered_address", "city", "company_status", "company_inactive_since"]) expect(after[field], field).toBe(before[field]);
    expect(iso(after["company_verified_at"])).toBe(iso(before["company_verified_at"]));
    expect(await notices()).toEqual([]);
    at(later(T0, 3 * 60 * MIN)); // aceeași zi, altă rulare
    expect((await recheck()).due).toBe(0);
    expect(cv0.anaf.calls).toHaveLength(1);
    at(later(T0, DAY));
    anaf();
    expect(await recheck()).toMatchObject({ due: 1, checked: 1 });
    expect(iso((await org())["company_verified_at"])).toBe(later(T0, DAY));
    say("Starea rămâne „activă”; a doua zi verificarea reușește.");
  });
}

works(AREA, "Firma devine inactivă fiscal: starea se actualizează singură, adminul primește o notificare în aplicație, fără email", async (say) => {
  anaf({ inactive: "2027-02-10" });
  expect(await recheck()).toMatchObject({ checked: 1, statusChanged: 1, dataNotices: 0 });
  const saved = await org();
  expect(saved["company_status"]).toBe("inactiva");
  expect(iso(saved["company_inactive_since"])!.slice(0, 10)).toBe("2027-02-10");
  expect(saved["status"]).toBe("active"); // agenția nu este suspendată
  expect(await notices()).toEqual([{ user_id: ADMIN_A, organization_id: ORG_A, type: "company", title: "Firma agenției apare inactivă fiscal la ANAF", body: "Poți lucra în continuare, dar verifică situația firmei. Detalii în Setări → Agenție.", link: "/app/settings?tab=agency" }]);
  expect([...cv0.signEmails, ...cv0.finalEmails]).toEqual([]);
  say("Firma agenției apare inactivă fiscal la ANAF");
});

works(AREA, "Firma devine radiată: starea se actualizează singură, adminul este anunțat, iar contractele noi sunt refuzate ca până acum", async (say) => {
  anaf({ struck: "2027-02-01" });
  expect(await recheck()).toMatchObject({ checked: 1, statusChanged: 1 });
  const saved = await org();
  expect(saved).toMatchObject({ company_status: "radiata", status: "active", legal_name: "AGENTIA FICTIVA NORD IMOBILIARE SRL" });
  expect((await notices()).map((row) => `${row.user_id}: ${row.title}`)).toEqual([`${ADMIN_A}: Firma agenției apare radiată la ANAF`]);
  actAs(AGENT_A);
  const { getContractReadiness } = await import("@/lib/contracts.functions");
  expect(((await (getContractReadiness as unknown as () => Promise<{ blocked: string | null }>)()).blocked)).toBe("Firma agenției apare radiată la ANAF, de aceea nu se pot crea contracte noi.");
  const log = await db().sql<{ old_values: Record<string, string>; new_values: Record<string, string> }>("select old_values, new_values from audit_logs where action = 'organization.company_rechecked_anaf'");
  expect(log).toHaveLength(1);
  expect(log[0]).toMatchObject({ old_values: { company_status: "activa" }, new_values: { company_status: "radiata" } });
  say("Firma agenției apare radiată la ANAF");
});

works(AREA, "Firma inactivă redevine activă: starea și data inactivării se curăță singure, fără notificare", async (say) => {
  await db().pg.query("update organizations set company_status = 'inactiva', company_inactive_since = '2026-11-07' where id = $1", [ORG_A]);
  expect(await recheck()).toMatchObject({ checked: 1, statusChanged: 1 });
  expect(await org()).toMatchObject({ company_status: "activa", company_inactive_since: null });
  expect(await notices()).toEqual([]);
  say("Stare „activă”; nicio notificare.");
});

works(AREA, "Denumire schimbată la ANAF: datele agenției nu se schimbă singure, adminul primește o singură notificare", async (say) => {
  await onlyA();
  await withSeat();
  anaf({ name: "AGENTIA FICTIVA NORD GRUP SRL", street: "Bd. Mutării", registry: "J40/1111/2027", postal: "30002", locality: "Mun. Cluj-Napoca", county: "CLUJ" });
  const before = await org();
  expect(await recheck()).toMatchObject({ checked: 1, statusChanged: 0, dataNotices: 1 });
  const after = await org();
  for (const field of ["legal_name", "registered_address", "registered_seat", "registered_city", "registered_county", "material_address", "postal_code", "city", "county", "trade_registry_number"]) expect(after[field], field).toBe(before[field]);
  expect(await notices()).toEqual([{ user_id: ADMIN_A, organization_id: ORG_A, type: "company", title: "Datele firmei s-au schimbat la ANAF", body: "Verifică-le în Setări → Agenție.", link: "/app/settings?tab=agency" }]);
  // Următoarele verificări, cu aceleași diferențe: nicio notificare nouă.
  at(later(T0, 31 * DAY));
  expect(await recheck()).toMatchObject({ checked: 1, dataNotices: 0 });
  at(later(T0, 62 * DAY));
  expect(await recheck()).toMatchObject({ checked: 1, dataNotices: 0 });
  expect(await notices()).toHaveLength(1);
  // Adminul vede diferențele la „Reîncarcă” și le confirmă el.
  const seen = await preview();
  expect(seen.diffs!.map((diff) => diff.field)).toEqual(["legal_name", "trade_registry_number", "registered_seat"]);
  await apply(seen.diffs!.map((diff) => diff.field), seen.version);
  // Sediul confirmat are localitatea și județul de la ANAF; orașul biroului rămâne al agenției.
  expect(await org()).toMatchObject({ legal_name: "AGENTIA FICTIVA NORD GRUP SRL", registered_city: "Cluj-Napoca", registered_county: "Cluj", city: "București", county: "București", postal_code: "030001" });
  say("Datele firmei s-au schimbat la ANAF. Verifică-le în Setări → Agenție. (o singură dată)");
});

works(AREA, "O schimbare nouă la ANAF, după cea deja anunțată, dă o notificare nouă", async (say) => {
  await onlyA();
  anaf({ name: "AGENTIA FICTIVA NORD GRUP SRL" });
  await recheck();
  at(later(T0, 31 * DAY));
  anaf({ name: "AGENTIA FICTIVA NORD HOLDING SRL" });
  expect(await recheck()).toMatchObject({ dataNotices: 1 });
  expect(await notices()).toHaveLength(2);
  say("Două schimbări diferite, două notificări.");
});

works(AREA, "Diferențele văzute deja de admin la „Reîncarcă” și lăsate neaplicate nu mai dau notificare la verificarea automată", async (say) => {
  await onlyA();
  anaf({ name: "AGENTIA FICTIVA NORD GRUP SRL", street: "Bd. Mutării" });
  const seen = await preview();
  await apply(["legal_name"], seen.version); // sediul rămâne cum l-a scris agenția
  at(later(T0, 31 * DAY));
  expect(await recheck()).toMatchObject({ checked: 1, dataNotices: 0 });
  expect(await notices()).toEqual([]);
  expect((await org())["registered_address"]).toBe("Sector 3, Str. Sediului, nr. 10, Bl. A1");
  say("Nicio notificare.");
});

works(AREA, "Agenție cu doi administratori: fiecare primește câte o notificare", async (say) => {
  await db().pg.query("insert into user_roles (user_id, organization_id, role) values ($1, $2, 'agency_admin')", [AGENT_A, ORG_A]);
  anaf({ struck: "2027-02-01" });
  await recheck();
  expect((await notices()).map((row) => row.user_id).sort()).toEqual([ADMIN_A, AGENT_A].sort());
  expect((await notices()).some((row) => row.user_id === ADMIN_B)).toBe(false);
  say("Câte o notificare pentru fiecare administrator al agenției, niciuna pentru altă agenție.");
});

works(AREA, "Agenție neverificată niciodată: verificarea automată completează câmpurile goale, ca la prima deschidere, fără notificare", async (say) => {
  await db().pg.query("update organizations set company_verified_at = null, company_status = null, legal_name = null, postal_code = null where id = $1", [ORG_A]);
  expect(await recheck()).toMatchObject({ due: 1, checked: 1, dataNotices: 0 });
  expect(await org()).toMatchObject({ legal_name: "AGENTIA FICTIVA NORD IMOBILIARE SRL", postal_code: "030001", company_status: "activa", city: "București" });
  expect(await notices()).toEqual([]);
  say("Denumirea și codul poștal completate; firma marcată ca verificată.");
});

works(AREA, "Între două întrebări către ANAF trec cel puțin 1,5 secunde, iar o rulare verifică cel mult 20 de agenții", async (say) => {
  const rows = Array.from({ length: 24 }, (_, n) => ({ ...ORG_A_ROW, id: id(2000 + n), name: `Agenția Fictivă ${n}`, slug: `agentia-fictiva-${n}`, cui: validCui(String(8800100 + n)), company_verified_at: later(T0, -(40 + n) * DAY), company_status: "activa" }));
  const { error } = await db().admin.from("organizations").insert(rows);
  expect(error).toBeNull();
  const summary = await recheck();
  expect(summary).toMatchObject({ due: 20, checked: 20 });
  expect(cv0.anaf.calls).toHaveLength(20);
  expect(pauses).toEqual(Array.from({ length: 19 }, () => 1500));
  at(later(T0, DAY));
  cv0.anaf.calls.length = 0;
  expect(await recheck()).toMatchObject({ due: 5, checked: 5 }); // restul, a doua zi
  say("20 de întrebări, cu 19 pauze de 1,5 secunde; restul de 5 a doua zi.");
});

works(AREA, "Rularea se oprește când nu mai are timp pentru o verificare întreagă; agențiile rămase așteaptă rularea următoare", async (say) => {
  await verified(later(T0, -40 * DAY), ORG_B);
  let elapsed = 0;
  const summary = await recheck({ stopAt: 12_000, clock: () => { elapsed += 3000; return elapsed; } });
  expect(summary).toMatchObject({ due: 2, checked: 1 });
  expect(cv0.anaf.calls).toHaveLength(1);
  expect(iso((await org(ORG_B))["company_verified_at"])).toBe(later(T0, -40 * DAY));
  say("O verificare făcută, una lăsată pentru rularea următoare.");
});
