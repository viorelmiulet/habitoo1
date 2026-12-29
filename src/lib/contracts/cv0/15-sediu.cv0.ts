// CV0 · 15 — TV3: sediul social complet vine de la ANAF și este separat de orașul și adresa biroului. Contractele noi
// tipăresc sediul complet salvat, cele trimise rămân cum au fost, iar „Reîncarcă” și verificarea lunară compară
// sediul complet cu sediul complet. ANAF este simulat; firmele și adresele sunt inventate.
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, expect, vi } from "vitest";
import { regeneratePdf, send } from "./life";
import { cv0, db } from "./state";
import { ADMIN_A, AGENT_A, CUI_A, CUI_B, ORG_A, ORG_B, actAs, contract, flat, mustCreate, pdfOf, requestFor, seed, useWorld, withSeat, works } from "./world";

useWorld("15-sediu");
const AREA = "15 Sediul social";
const T0 = "2027-04-01T01:05:00.000Z";
const DAY = 86_400_000;
const later = (iso: string, ms: number) => new Date(new Date(iso).getTime() + ms).toISOString();
/** Sediul firmei A la ANAF: într-un sat cu comună, în alt județ decât biroul din București. */
const VILLAGE = { street: "Str. Născocită", number: "35BIS", details: "CAMERA 1", locality: "SAT VALEA FICTIVĂ COM. POIANA DEMO", county: "ILFOV", postal: "" };
const VILLAGE_SEAT = "Str. Născocită, nr. 35BIS, camera 1, sat Valea Fictivă, com. Poiana Demo, jud. Ilfov";
const OFFICE = { material_address: "Bd. Inventat nr. 3, et. 2, birou 5", city: "București", county: "București", postal_code: "030001" };
const OLD_SEAT = "București, Sector 3, Str. Sediului, nr. 10, Bl. A1";

type Firm = { name?: string; street?: string; number?: string; details?: string; locality?: string; county?: string; postal?: string; text?: string };
const answer = (over: Firm) => (cui: number) => ({
  cod: 200, message: "SUCCESS",
  found: [{
    date_generale: { cui, denumire: over.name ?? "AGENTIA FICTIVA NORD IMOBILIARE SRL", adresa: over.text ?? "", nrRegCom: "J40/9999/2020", telefon: "", codPostal: "", stare_inregistrare: "INREGISTRAT din data 10.05.2019" },
    inregistrare_scop_Tva: { scpTVA: false },
    stare_inactiv: { statusInactivi: false, dataInactivare: "", dataRadiere: "" },
    adresa_sediu_social: over.text ? {} : { sdenumire_Strada: over.street ?? "", snumar_Strada: over.number ?? "", sdenumire_Localitate: over.locality ?? "", sdenumire_Judet: over.county ?? "", sdetalii_Adresa: over.details ?? "", scod_Postal: over.postal ?? "" },
  }],
  notFound: [],
});
const anaf = (over: Firm = VILLAGE) => { cv0.anaf.answer = answer(over); };

type Preview = { ok: boolean; version?: string; notices?: string[]; diffs?: { field: string; label: string; current: string | null; next: string }[] };
const fns = async () => (await import("@/lib/company-lookup.functions")) as unknown as Record<string, (input?: { data?: unknown }) => Promise<never>>;
const preview = async () => { actAs(ADMIN_A); return (await fns())["previewAnafReload"]!() as Promise<Preview>; };
const apply = async (fields: string[], version?: string) => { actAs(ADMIN_A); return (await fns())["applyAnafReload"]!({ data: { fields, ...(version ? { version } : {}) } }) as Promise<{ ok: boolean; changed?: string[] }>; };
const org = async (orgId = ORG_A) => (await db().sql<Record<string, unknown>>("select * from organizations where id = $1", [orgId]))[0]!;
const notices = async () => db().sql<{ title: string }>("select title from notifications where type = 'company' order by created_at, title");
const shown = (list: Preview["diffs"]) => (list ?? []).map((diff) => `${diff.label}: ${diff.current} → ${diff.next}`);
const cache = (cui: string, result: unknown, found = true) =>
  db().pg.query("insert into company_lookup_cache (cui, result, found) values ($1, $2::jsonb, $3) on conflict (cui) do update set result = excluded.result, found = excluded.found", [cui, JSON.stringify(result), found]);
async function recheck() {
  const { recheckCompanies } = await import("@/lib/company-recheck.server");
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return recheckCompanies(supabaseAdmin, { sleep: async () => undefined });
}
async function due() {
  await db().pg.query("update organizations set company_status = 'activa', company_verified_at = $2, company_sync_attempted_at = null where id = $1", [ORG_A, later(T0, -31 * DAY)]);
  await db().pg.query("update organizations set status = 'suspended' where id = $1", [ORG_B]);
}
const agencyLine = (body: string) => body.split("\n").find((row) => /cu sediul [iî]n/.test(row)) ?? "";
const kept = (row: { data: unknown }) => (row.data as { agency: { address: string | null } }).agency.address;

beforeEach(async () => {
  await seed();
  cv0.anaf.calls.length = 0;
  anaf();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(T0));
});
afterEach(() => { vi.useRealTimers(); });

/* ---------------- completarea pentru agențiile existente ---------------- */

works(AREA, "Migrarea: sediul complet din răspunsul ANAF păstrat, fără anunțuri; rulată de două ori dă același rezultat și nu atinge biroul", async (say) => {
  await cache(CUI_A, { cui: CUI_A, legalName: "AGENTIA FICTIVA NORD IMOBILIARE SRL", address: "Str. Născocită, nr. 35BIS, camera 1", city: "Valea Fictivă Com. Poiana Demo", county: "Ilfov", postalCode: null, status: "activa" });
  const before = { a: await org(), b: await org(ORG_B) };
  const migration = readFileSync(new URL("../../../../drizzle/migrations/0454_tv3_registered_seat.sql", import.meta.url), "utf8");
  for (let run = 0; run < 2; run += 1) {
    await db().pg.exec(migration);
    expect(await org()).toMatchObject({ registered_seat: VILLAGE_SEAT, registered_city: "Valea Fictivă, com. Poiana Demo", registered_county: "Ilfov" });
    expect(await org(ORG_B)).toMatchObject({ registered_seat: null, registered_city: null, registered_county: null }); // fără răspuns păstrat
  }
  const after = { a: await org(), b: await org(ORG_B) };
  for (const key of ["a", "b"] as const) {
    for (const field of ["name", "legal_name", "cui", "registered_address", "material_address", "city", "county", "postal_code", "default_commission_sale", "updated_at", "company_verified_at"]) {
      expect(after[key][field], `${key}.${field}`).toEqual(before[key][field]);
    }
  }
  expect(after.a).toMatchObject(OFFICE);
  expect(await notices()).toEqual([]);
  expect(cv0.anaf.calls).toEqual([]);
  // Un sediu deja completat nu este rescris de un răspuns păstrat; „negăsit” nu completează nimic.
  await withSeat("Str. Confirmată, nr. 1, Orașul Test, jud. Demo", "Orașul Test", "Demo");
  await cache(CUI_B, null, false);
  await db().pg.exec(migration);
  expect((await org())["registered_seat"]).toBe("Str. Confirmată, nr. 1, Orașul Test, jud. Demo");
  expect((await org(ORG_B))["registered_seat"]).toBeNull();
  say(`A: ${VILLAGE_SEAT} · B: valoarea veche rămâne · niciun anunț.`);
});

works(AREA, "Agenția nu își poate schimba singură sediul social, nici prin cerere directă către baza de date; biroul rămâne al ei", async (say) => {
  await withSeat(VILLAGE_SEAT, "Valea Fictivă, com. Poiana Demo", "Ilfov");
  const asAdmin = (sql: string) => db().pg.transaction(async (tx) => {
    await tx.query("select set_config('test.uid', $1, true)", [ADMIN_A]);
    await tx.exec("set local role authenticated");
    return tx.query(sql);
  });
  for (const column of ["registered_seat", "registered_city", "registered_county"]) {
    await expect(asAdmin(`update organizations set ${column} = 'Altceva' where id = '${ORG_A}'`), column).rejects.toThrow("Sediul social vine de la ANAF și nu poate fi modificat.");
  }
  await asAdmin(`update organizations set city = 'Orașul Biroului', material_address = 'Str. Biroului nr. 2' where id = '${ORG_A}'`);
  expect(await org()).toMatchObject({ registered_seat: VILLAGE_SEAT, registered_city: "Valea Fictivă, com. Poiana Demo", city: "Orașul Biroului", material_address: "Str. Biroului nr. 2" });
  say("Sediul social vine de la ANAF și nu poate fi modificat.");
});

/* ---------------- contracte ---------------- */

const AGENCY_KINDS = ["commission", "viewing", "exclusive_representation"] as const;

works(AREA, "Biroul în alt oraș decât sediul: contractul nou tipărește sediul de la ANAF, în text, în nota GDPR, în PDF și în datele păstrate", async (say) => {
  for (const kind of AGENCY_KINDS) {
    await seed();
    await withSeat(VILLAGE_SEAT, "Valea Fictivă, com. Poiana Demo", "Ilfov"); // biroul rămâne în București
    const row = await contract(await mustCreate(AGENT_A, await requestFor(kind)));
    expect(agencyLine(row.body), kind).toMatch(new RegExp(`cu sediul [iî]n ${VILLAGE_SEAT.replace(/[.]/g, "\\.")},`));
    expect(agencyLine(row.body), kind).not.toMatch(/Bucure|Sediului|Bd\. Inventat/);
    expect(kept(row), kind).toBe(VILLAGE_SEAT);
    const pdf = flat((await pdfOf(row.id)).text);
    expect(pdf, kind).toContain(`cu sediul în ${VILLAGE_SEAT}, e-mail`);
    expect(pdf, kind).not.toContain(OLD_SEAT);
  }
  say(`„…cu sediul în ${VILLAGE_SEAT}…”`);
});

works(AREA, "Schimbarea orașului și a adresei biroului nu schimbă sediul tipărit", async (say) => {
  await withSeat(VILLAGE_SEAT, "Valea Fictivă, com. Poiana Demo", "Ilfov");
  await db().pg.query("update organizations set city = 'Orașul Biroului', county = 'Județul Biroului', material_address = 'Str. Biroului nr. 2', postal_code = '123456' where id = $1", [ORG_A]);
  const row = await contract(await mustCreate(AGENT_A, await requestFor("commission")));
  expect(agencyLine(row.body)).toContain(`cu sediul în ${VILLAGE_SEAT},`);
  expect(row.body).not.toMatch(/Orașul Biroului|Județul Biroului|Str\. Biroului/);
  say("Sediul rămâne cel de la ANAF.");
});

works(AREA, "Contract trimis la semnat înainte de sediul complet: textul, antetul și datele păstrate rămân; contractul nou are sediul de la ANAF", async (say) => {
  const id = await mustCreate(AGENT_A, await requestFor("commission"));
  const sent = await contract(id);
  expect(kept(sent)).toBe(OLD_SEAT);
  await send(id);
  await withSeat(VILLAGE_SEAT, "Valea Fictivă, com. Poiana Demo", "Ilfov");
  await regeneratePdf(id);
  const after = await contract(id);
  expect(after.body).toBe(sent.body);
  expect(kept(after)).toBe(OLD_SEAT);
  expect(flat((await pdfOf(id)).text)).not.toContain("Valea Fictivă");
  const fresh = await contract(await mustCreate(AGENT_A, await requestFor("commission")));
  expect(kept(fresh)).toBe(VILLAGE_SEAT);
  say(`Contractul trimis: ${OLD_SEAT}. Contractul nou: ${VILLAGE_SEAT}.`);
});

works(AREA, "Contract vechi trimis la semnat, fără date păstrate: la regenerare sediul rămâne în forma veche", async (say) => {
  const id = await mustCreate(AGENT_A, await requestFor("commission"));
  await send(id);
  await db().pg.query("update contracts set data = data - 'agency' where id = $1", [id]);
  await withSeat(VILLAGE_SEAT, "Valea Fictivă, com. Poiana Demo", "Ilfov");
  await regeneratePdf(id);
  expect(kept(await contract(id))).toBe(OLD_SEAT);
  say(OLD_SEAT);
});

/* ---------------- „Reîncarcă datele din ANAF” ---------------- */

works(AREA, "Reîncarcă, agenție fără sediu complet încă: se completează din răspuns, fără să fie arătat ca schimbare; biroul neatins", async (say) => {
  expect((await org())["registered_seat"]).toBeNull();
  const seen = await preview();
  expect(seen).toMatchObject({ ok: true, diffs: [], notices: [] });
  expect(await org()).toMatchObject({ registered_seat: VILLAGE_SEAT, registered_city: "Valea Fictivă, com. Poiana Demo", registered_county: "Ilfov", registered_address: "Sector 3, Str. Sediului, nr. 10, Bl. A1", ...OFFICE });
  expect(await notices()).toEqual([]);
  say("Sediul completat; nicio diferență arătată.");
});

works(AREA, "Reîncarcă fără diferențe reale: același sediu, scris altfel, nu este anunțat", async (say) => {
  await withSeat("STR. NĂSCOCITĂ NR.35BIS CAMERA 1, SAT VALEA FICTIVĂ COM. POIANA DEMO, JUD. ILFOV", "Valea Fictivă Com. Poiana Demo", "ILFOV");
  expect(await preview()).toMatchObject({ ok: true, diffs: [], notices: [] });
  expect((await org())["registered_seat"]).toBe(VILLAGE_SEAT);
  // Aceeași formă, a doua oară: nimic de scris, nimic de arătat.
  vi.setSystemTime(new Date(later(T0, 6 * 60_000)));
  expect(await preview()).toMatchObject({ ok: true, diffs: [] });
  say("Datele sunt deja la zi cu ANAF.");
});

works(AREA, "Reîncarcă, sediu schimbat cu adevărat: diferența arată sediul complet vechi și nou; după confirmare se salvează, biroul rămâne", async (say) => {
  await withSeat(VILLAGE_SEAT, "Valea Fictivă, com. Poiana Demo", "Ilfov");
  anaf({ street: "Bd. Mutării", number: "7", details: "ET. 4, AP. 12", locality: "MUN. TÂRGU DEMO", county: "OLT", postal: "230054" });
  const seen = await preview();
  const next = "Bd. Mutării, nr. 7, et. 4, ap. 12, Târgu Demo, jud. Olt, cod poștal 230054";
  expect(shown(seen.diffs)).toEqual([`Sediul social: ${VILLAGE_SEAT} → ${next}`]);
  expect((await org())["registered_seat"]).toBe(VILLAGE_SEAT); // nimic scris fără confirmare
  expect(await apply(["registered_seat"], seen.version)).toEqual({ ok: true, changed: ["registered_seat"] });
  expect(await org()).toMatchObject({ registered_seat: next, registered_city: "Târgu Demo", registered_county: "Olt", registered_address: "Bd. Mutării, nr. 7, ET. 4, AP. 12", ...OFFICE });
  say(`Sediul social: ${VILLAGE_SEAT} → ${next}`);
});

works(AREA, "Reîncarcă, adresă primită de la ANAF numai ca text: sediul are aceeași formă", async (say) => {
  anaf({ text: "JUD. ILFOV, SAT VALEA FICTIVĂ COM. POIANA DEMO, STR. NĂSCOCITĂ, NR.35BIS, CAMERA 1" });
  expect(await preview()).toMatchObject({ ok: true, diffs: [] });
  expect(await org()).toMatchObject({ registered_seat: VILLAGE_SEAT, registered_city: "Valea Fictivă, com. Poiana Demo", registered_county: "Ilfov" });
  say(VILLAGE_SEAT);
});

/* ---------------- verificarea automată lunară ---------------- */

works(AREA, "Verificarea lunară: sediu lipsă sau scris altfel — se completează fără anunț; sediu schimbat cu adevărat — un singur anunț, fără scriere", async (say) => {
  await due();
  expect(await recheck()).toMatchObject({ checked: 1, dataNotices: 0 });
  expect((await org())["registered_seat"]).toBe(VILLAGE_SEAT);
  expect(await notices()).toEqual([]);
  vi.setSystemTime(new Date(later(T0, 31 * DAY)));
  anaf({ street: "Bd. Mutării", number: "7", locality: "MUN. TÂRGU DEMO", county: "OLT" });
  expect(await recheck()).toMatchObject({ checked: 1, dataNotices: 1 });
  expect(await org()).toMatchObject({ registered_seat: VILLAGE_SEAT, ...OFFICE });
  expect(await notices()).toEqual([{ title: "Datele firmei s-au schimbat la ANAF" }]);
  say("Completat fără anunț; schimbarea reală anunțată o singură dată.");
});
