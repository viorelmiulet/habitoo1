// CV0 · 8 — datele firmei de la ANAF (răspunsuri simulate): completarea la înscriere, completarea automată la prima
// deschidere, „Reîncarcă datele din ANAF”, date schimbate, cache de 24 de ore, ANAF indisponibil, CUI greșit,
// localități și sectoare, diacritice vechi, și efectul asupra contractelor noi și a celor existente.
import { afterEach, beforeEach, expect, vi } from "vitest";
import { cv0, db } from "./state";
import { ADMIN_A, AGENT_A, CUI_A, ORG_A, SEAT_A, actAs, contract, flat, mustCreate, pdfOf, requestFor, seed, useWorld, validCui, withSeat, works } from "./world";
import { refusal } from "./life";

useWorld("08-anaf");
beforeEach(async () => { await seed(); cv0.anaf.calls.length = 0; cv0.anaf.answer = () => ({ found: [], notFound: [] }); });
afterEach(() => { vi.useRealTimers(); });
const AREA = "8 ANAF";
const NEW_CUI = validCui("9900039");

/** Răspunsul registrului, în forma reală a serviciului (v9). */
function anafBody(over: { name?: string; registry?: string; locality?: string; county?: string; street?: string; number?: string; details?: string; postal?: string; inactive?: string; struck?: string; phone?: string } = {}) {
  return {
    cod: 200, message: "SUCCESS",
    found: [{
      date_generale: { cui: Number(NEW_CUI), denumire: over.name ?? "FIRMA FICTIVA DE PROBA SRL", adresa: "", nrRegCom: over.registry ?? "J40/1234/2019", telefon: over.phone ?? "", codPostal: over.postal ?? "30001", stare_inregistrare: over.struck ? "RADIERE din data 01.02.2026" : "INREGISTRAT din data 10.05.2019" },
      inregistrare_scop_Tva: { scpTVA: true },
      stare_inactiv: { statusInactivi: Boolean(over.inactive), dataInactivare: over.inactive ?? "", dataRadiere: over.struck ?? "" },
      adresa_sediu_social: { sdenumire_Strada: over.street ?? "Str. Sediului", snumar_Strada: over.number ?? "10", sdenumire_Localitate: over.locality ?? "Sector 3 Mun. Bucureşti", sdenumire_Judet: over.county ?? "MUNICIPIUL BUCUREŞTI", sdetalii_Adresa: over.details ?? "Bl. A1", scod_Postal: over.postal ?? "30001" },
    }],
    notFound: [],
  };
}
type Lookup = { ok: boolean; message?: string; reason?: string; alreadyRegistered?: boolean; company?: { legalName: string; tradeRegistryNumber: string | null; address: string | null; postalCode: string | null; county: string | null; city: string | null; status: string; inactiveSince?: string | null } };
const fns = async () => (await import("@/lib/company-lookup.functions")) as unknown as Record<string, (input?: { data?: unknown }) => Promise<never>>;
const lookup = async (cui: string) => (await fns())["lookupCompanyByCui"]!({ data: { cui } }) as Promise<Lookup>;
const registrationCheck = async (cui: string) => (await db().sql<{ ok: boolean; message: string | null; legal_name: string | null; company_status: string | null }>("select * from registration_company_check($1, null)", [cui]))[0]!;
const org = async () => (await db().sql<Record<string, string | null>>("select * from organizations where id = $1", [ORG_A]))[0]!;
const sync = async (userId = ADMIN_A) => { actAs(userId); return (await fns())["syncOrganizationFromCui"]!() as Promise<{ status: string; changed: string[] }>; };
const preview = async (userId = ADMIN_A) => { actAs(userId); return (await fns())["previewAnafReload"]!() as Promise<{ ok: boolean; message?: string; status?: string; diffs?: { field: string; label: string; current: string | null; next: string }[] }>; };
const apply = async (fields: string[], userId = ADMIN_A) => { actAs(userId); return (await fns())["applyAnafReload"]!({ data: { fields } }) as Promise<{ ok: boolean; changed: string[] }>; };
const at = (iso: string) => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date(iso)); };
const agencyAnswer = (over: Parameters<typeof anafBody>[0] = {}) => { cv0.anaf.answer = () => anafBody({ name: "AGENTIA FICTIVA NORD IMOBILIARE SRL", registry: "J40/9999/2020", ...over }); };

/* ---------------- înscriere ---------------- */

works(AREA, "Înscriere: firmă activă găsită la ANAF — denumire, nr. de înregistrare, sediu, cod poștal, oraș, județ; cererea poate fi trimisă", async (say) => {
  cv0.anaf.answer = () => anafBody();
  const found = await lookup(`RO ${NEW_CUI}`);
  expect(found).toMatchObject({ ok: true, alreadyRegistered: false, company: { legalName: "FIRMA FICTIVA DE PROBA SRL", tradeRegistryNumber: "J40/1234/2019", address: "Sector 3, Str. Sediului, nr. 10, Bl. A1", postalCode: "030001", city: "București", county: "București", status: "activa" } });
  expect(await registrationCheck(NEW_CUI)).toMatchObject({ ok: true, legal_name: "FIRMA FICTIVA DE PROBA SRL", company_status: "activa" });
  say("Firma apare cu toate datele; baza de date acceptă cererea.");
});

works(AREA, "Înscriere: CUI cu cifră de control greșită — refuz fără nicio întrebare la ANAF", async (say) => {
  const wrong = `${NEW_CUI.slice(0, -1)}${(Number(NEW_CUI.at(-1)) + 1) % 10}`;
  expect(await lookup(wrong)).toMatchObject({ ok: false, message: "CUI invalid. Verifică cifrele." });
  expect(cv0.anaf.calls).toEqual([]);
  expect((await registrationCheck(wrong)).message).toBe("CUI invalid. Verifică cifrele.");
  say("CUI invalid. Verifică cifrele.");
});

works(AREA, "Înscriere: CUI corect ca formă, dar negăsit la ANAF", async (say) => {
  cv0.anaf.answer = () => ({ found: [], notFound: [Number(NEW_CUI)] });
  expect(await lookup(NEW_CUI)).toMatchObject({ ok: false, message: "Nu am găsit firma la ANAF. Verifică CUI-ul." });
  expect((await registrationCheck(NEW_CUI)).message).toBe("Nu am găsit firma la ANAF. Verifică CUI-ul.");
  say("Nu am găsit firma la ANAF. Verifică CUI-ul.");
});

for (const [label, answer] of [["nu răspunde (eroare de rețea)", new Error("timeout")], ["răspunde cu eroare 500", 500], ["răspunde cu altceva decât date", { cod: 500 }]] as const) {
  works(AREA, `Înscriere: ANAF ${label} — cererea nu poate fi trimisă, iar eșecul nu se ține minte`, async (say) => {
    cv0.anaf.answer = () => answer;
    expect((await lookup(NEW_CUI)).message).toBe("Registrul ANAF nu răspunde acum. Cererea se poate trimite doar după verificarea firmei. Încearcă din nou peste câteva minute.");
    expect((await registrationCheck(NEW_CUI)).message).toBe("Firma nu este verificată la ANAF. Apasă „Caută firma” și trimite din nou cererea.");
    cv0.anaf.answer = () => anafBody();
    expect((await lookup(NEW_CUI)).ok).toBe(true);
    say("Registrul ANAF nu răspunde acum. Cererea se poate trimite doar după verificarea firmei. Încearcă din nou peste câteva minute.");
  });
}

works(AREA, "Înscriere: firmă radiată — apare ca „Radiată”, iar cererea este refuzată", async (say) => {
  cv0.anaf.answer = () => anafBody({ struck: "2026-02-01" });
  expect((await lookup(NEW_CUI)).company?.status).toBe("radiata");
  expect((await registrationCheck(NEW_CUI)).message).toBe("Firma apare ca radiată la ANAF. Nu putem primi o cerere pentru o firmă radiată.");
  say("Firma apare ca radiată la ANAF. Nu putem primi o cerere pentru o firmă radiată.");
});

works(AREA, "Înscriere: firmă inactivă fiscal — apare cu data inactivării, iar cererea trece", async (say) => {
  cv0.anaf.answer = () => anafBody({ inactive: "2025-11-07" });
  expect((await lookup(NEW_CUI)).company).toMatchObject({ status: "inactiva", inactiveSince: "2025-11-07" });
  expect(await registrationCheck(NEW_CUI)).toMatchObject({ ok: true, company_status: "inactiva" });
  say("Inactivă din 2025-11-07; cererea este primită.");
});

works(AREA, "Înscriere: CUI-ul unei agenții care există deja", async (say) => {
  agencyAnswer();
  expect(await lookup(CUI_A)).toMatchObject({ ok: true, alreadyRegistered: true });
  expect((await registrationCheck(CUI_A)).message).toBe("Există deja o agenție înregistrată cu acest CUI. Cere administratorului agenției o invitație în echipă.");
  say("Există deja o agenție înregistrată cu acest CUI. Cere administratorului agenției o invitație în echipă.");
});

works(AREA, "Înscriere: mai mult de 10 căutări într-un minut de la aceeași adresă", async (say) => {
  cv0.anaf.answer = () => anafBody();
  for (let n = 0; n < 10; n += 1) expect((await lookup(NEW_CUI)).ok).toBe(true);
  expect((await lookup(NEW_CUI)).message).toBe("Prea multe căutări într-un minut. Încearcă din nou puțin mai târziu.");
  say("Prea multe căutări într-un minut. Încearcă din nou puțin mai târziu.");
});

/* ---------------- cache de 24 de ore ---------------- */

works(AREA, "Cache de 24 de ore: a doua căutare nu mai întreabă ANAF; după 24 de ore întreabă din nou", async (say) => {
  at("2027-01-10T08:00:00Z");
  cv0.anaf.answer = () => anafBody();
  await lookup(NEW_CUI); await lookup(NEW_CUI);
  expect(cv0.anaf.calls).toHaveLength(1);
  at("2027-01-11T07:59:00Z");
  await db().pg.exec("truncate public.rate_limit_hits");
  await lookup(NEW_CUI);
  expect(cv0.anaf.calls).toHaveLength(1);
  at("2027-01-11T08:00:01Z");
  cv0.anaf.answer = () => anafBody({ name: "FIRMA FICTIVA REDENUMITA SRL" });
  expect((await lookup(NEW_CUI)).company?.legalName).toBe("FIRMA FICTIVA REDENUMITA SRL");
  expect(cv0.anaf.calls).toHaveLength(2);
  say("O singură întrebare la ANAF în 24 de ore.");
});

works(AREA, "Cache de 24 de ore și pentru „negăsit”: o firmă apărută între timp la ANAF rămâne negăsită până a doua zi", async (say) => {
  at("2027-01-10T08:00:00Z");
  cv0.anaf.answer = () => ({ found: [], notFound: [Number(NEW_CUI)] });
  await lookup(NEW_CUI);
  cv0.anaf.answer = () => anafBody();
  at("2027-01-10T20:00:00Z");
  await db().pg.exec("truncate public.rate_limit_hits");
  expect((await lookup(NEW_CUI)).message).toBe("Nu am găsit firma la ANAF. Verifică CUI-ul.");
  say("Nu am găsit firma la ANAF. Verifică CUI-ul. (până trec 24 de ore)");
});

/* ---------------- localități, sectoare, diacritice ---------------- */

works(AREA, "Sectoarele Bucureștiului: „Sector 3 Mun. Bucureşti” → oraș și județ „București”, sediu „Sector 3, …”", async (say) => {
  cv0.anaf.answer = () => anafBody({ locality: "Sector 3 Mun. Bucureşti", county: "MUNICIPIUL BUCUREŞTI" });
  expect((await lookup(NEW_CUI)).company).toMatchObject({ city: "București", county: "București", address: "Sector 3, Str. Sediului, nr. 10, Bl. A1" });
  say("Oraș „București”, județ „București”, sediu „Sector 3, Str. Sediului, nr. 10, Bl. A1”.");
});

works(AREA, "Municipiu și oraș: „Mun. Cluj-Napoca” / „CLUJ”, „Orş. Voluntari” / „ILFOV”", async (say) => {
  cv0.anaf.answer = () => anafBody({ locality: "Mun. Cluj-Napoca", county: "CLUJ" });
  expect((await lookup(NEW_CUI)).company).toMatchObject({ city: "Cluj-Napoca", county: "Cluj" });
  await db().pg.exec("truncate public.company_lookup_cache");
  cv0.anaf.answer = () => anafBody({ locality: "Orş. Voluntari", county: "ILFOV" });
  expect((await lookup(NEW_CUI)).company).toMatchObject({ city: "Voluntari", county: "Ilfov" });
  say("„Cluj-Napoca”, „Cluj”; „Voluntari”, „Ilfov”.");
});

// CR5 (D20): satul și comuna se despart corect.
works(AREA, "Sat care ține de o comună: „Sat Dudu Com. Chiajna”, județul Ilfov → „Dudu, com. Chiajna”", async (say) => {
  cv0.anaf.answer = () => anafBody({ locality: "Sat Dudu Com. Chiajna", county: "ILFOV", street: "Str. Rezervelor", number: "56", details: "" });
  const company = (await lookup(NEW_CUI)).company!;
  expect(company).toMatchObject({ city: "Dudu, com. Chiajna", county: "Ilfov", address: "Str. Rezervelor, nr. 56" });
  const { agencySeat } = await import("@/lib/contracts/printed");
  expect(agencySeat({ registered_address: company.address, city: company.city, county: company.county })).toBe("Str. Rezervelor, nr. 56, Dudu, com. Chiajna, jud. Ilfov");
  say("Oraș: „Dudu, com. Chiajna”; sediu tipărit: „Str. Rezervelor, nr. 56, Dudu, com. Chiajna, jud. Ilfov”");
});

works(AREA, "Sat și comună cu același nume, cuvinte de legătură și cratime: „Floreşti Com. Floreşti”, „Herghelia Com. Ceuaşu De Câmpie”, „Băleni-Români Com. Băleni”", async (say) => {
  const seen: string[] = [];
  for (const [locality, expected] of [["FLOREŞTI COM. FLOREŞTI", "Florești"], ["Sat Herghelia Com. Ceuaşu De Câmpie", "Herghelia, com. Ceuașu de Câmpie"], ["BĂLENI-ROMÂNI COM. BĂLENI", "Băleni-Români, com. Băleni"]] as const) {
    await db().pg.exec("truncate public.company_lookup_cache; truncate public.rate_limit_hits");
    cv0.anaf.answer = () => anafBody({ locality, county: "CLUJ" });
    const city = (await lookup(NEW_CUI)).company!.city;
    expect(city, locality).toBe(expected);
    seen.push(`„${city}”`);
  }
  say(seen.join(", "));
});

works(AREA, "Localitate cu „de” în nume: „Orş. Roşiori de Vede” → „Roșiori de Vede”", async (say) => {
  cv0.anaf.answer = () => anafBody({ locality: "Orş. Roşiori de Vede", county: "TELEORMAN" });
  expect((await lookup(NEW_CUI)).company!.city).toBe("Roșiori de Vede");
  say("Oraș: „Roșiori de Vede”");
});

works(AREA, "Diacritice vechi de la ANAF (ş, ţ): „Mun. Timişoara”, „TIMIŞ”, „ŞTEFAN ŢIRIAC CONSTRUCŢII SRL” ajung cu virgulă (ș, ț)", async (say) => {
  cv0.anaf.answer = () => anafBody({ name: "ŞTEFAN ŢIRIAC CONSTRUCŢII SRL", locality: "Mun. Timişoara", county: "TIMIŞ", street: "Str. Mărăşeşti" });
  const company = (await lookup(NEW_CUI)).company!;
  expect(company).toMatchObject({ legalName: "ȘTEFAN ȚIRIAC CONSTRUCȚII SRL", city: "Timișoara", county: "Timiș", address: "Str. Mărășești, nr. 10, Bl. A1" });
  say("„ȘTEFAN ȚIRIAC CONSTRUCȚII SRL”, „Timișoara”, „Timiș”, „Str. Mărășești”");
});

/* ---------------- completarea automată la prima deschidere ---------------- */

works(AREA, "Prima deschidere a aplicației de către administrator: câmpurile goale ale agenției se completează din ANAF", async (say) => {
  await db().pg.query("update organizations set legal_name = null, trade_registry_number = null, registered_address = null, material_address = null, postal_code = null, city = null, county = null where id = $1", [ORG_A]);
  agencyAnswer();
  const done = await sync();
  expect(done.status).toBe("verified");
  expect(await org()).toMatchObject({ legal_name: "AGENTIA FICTIVA NORD IMOBILIARE SRL", trade_registry_number: "J40/9999/2020", registered_address: "Sector 3, Str. Sediului, nr. 10, Bl. A1", material_address: "Sector 3, Str. Sediului, nr. 10, Bl. A1", postal_code: "030001", city: "București", county: "București", company_status: "activa" });
  say("Denumire, nr. de înregistrare, sediu, adresa biroului (aceeași cu sediul), cod poștal, oraș, județ.");
});

works(AREA, "Completarea automată nu atinge ce a scris agenția", async (say) => {
  agencyAnswer({ name: "ALTA DENUMIRE LA ANAF SRL", street: "Str. Alta", locality: "Mun. Cluj-Napoca", county: "CLUJ" });
  const before = await org();
  const done = await sync();
  expect(done).toMatchObject({ status: "verified", changed: [] });
  const after = await org();
  for (const field of ["legal_name", "registered_address", "material_address", "city", "county", "postal_code"]) expect(after[field], field).toBe(before[field]);
  say("Nimic schimbat; firma este marcată ca verificată.");
});

works(AREA, "Completarea automată cerută de un agent, nu de administrator", async (say) => {
  expect(await refusal(() => sync(AGENT_A))).toBe("Doar adminul agenției poate actualiza datele firmei.");
  expect(cv0.anaf.calls).toEqual([]);
  say("Doar adminul agenției poate actualiza datele firmei.");
});

works(AREA, "ANAF indisponibil la prima deschidere: agenția rămâne neverificată, se reîncearcă cel mult o dată pe zi", async (say) => {
  at("2027-01-10T08:00:00Z");
  cv0.anaf.answer = () => new Error("timeout");
  expect((await sync()).status).toBe("unverified");
  at("2027-01-10T18:00:00Z");
  expect((await sync()).status).toBe("skipped");
  expect(cv0.anaf.calls).toHaveLength(1);
  at("2027-01-11T08:00:01Z");
  agencyAnswer();
  expect((await sync()).status).toBe("verified");
  say("Fără mesaj pe ecran; a doua zi verificarea reușește.");
});

// CR5 (D21): verificarea automată, o dată la 30 de zile, ține starea fiscală la zi.
works(AREA, "Firma devine radiată la ANAF după un an: verificarea automată actualizează singură starea, iar denumirea rămâne cea salvată", async (say) => {
  at("2027-01-10T08:00:00Z");
  agencyAnswer();
  expect((await sync()).status).toBe("verified");
  at("2028-02-15T01:05:00Z");
  agencyAnswer({ name: "AGENTIA FICTIVA NORD IMOBILIARE SRL - IN LICHIDARE", struck: "2028-01-05" });
  const { recheckCompanies } = await import("@/lib/company-recheck.server");
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  await recheckCompanies(supabaseAdmin, { sleep: async () => undefined });
  const now = await org();
  expect(now).toMatchObject({ company_status: "radiata", legal_name: "AGENTIA FICTIVA NORD IMOBILIARE SRL" });
  expect(new Date(now["company_verified_at"] as string).toISOString()).toBe("2028-02-15T01:05:00.000Z");
  say("După 13 luni: stare „radiată”, verificată la 15.02.2028; denumirea nu s-a schimbat singură.");
});

/* ---------------- „Reîncarcă datele din ANAF” ---------------- */

works(AREA, "„Reîncarcă datele din ANAF”, fără nicio diferență", async (say) => {
  agencyAnswer();
  expect(await preview()).toMatchObject({ ok: true, diffs: [], status: "activa" });
  say("Nicio diferență de aplicat.");
});

works(AREA, "„Reîncarcă datele din ANAF”: denumire și sediu schimbate — diferențele apar, se aplică doar cele bifate", async (say) => {
  await withSeat();
  agencyAnswer({ name: "AGENTIA FICTIVA NORD GRUP SRL", street: "Bd. Mutării", number: "7", details: "Et. 4", locality: "Mun. Cluj-Napoca", county: "CLUJ", postal: "400001" });
  const seen = await preview();
  // TV3: sediul complet se compară cu sediul complet; orașul, județul și codul poștal ale biroului nu mai sunt diferențe.
  expect(seen.diffs!.map((diff) => `${diff.label}: ${diff.current} → ${diff.next}`)).toEqual([
    "Denumire legală: AGENTIA FICTIVA NORD IMOBILIARE SRL → AGENTIA FICTIVA NORD GRUP SRL",
    `Sediul social: ${SEAT_A} → Bd. Mutării, nr. 7, et. 4, Cluj-Napoca, jud. Cluj, cod poștal 400001`,
  ]);
  expect(await org()).toMatchObject({ legal_name: "AGENTIA FICTIVA NORD IMOBILIARE SRL", registered_seat: SEAT_A }); // previzualizarea nu scrie
  expect((await apply(["legal_name", "registered_seat"])).changed).toEqual(["legal_name", "registered_seat"]);
  expect(await org()).toMatchObject({
    legal_name: "AGENTIA FICTIVA NORD GRUP SRL", registered_seat: "Bd. Mutării, nr. 7, et. 4, Cluj-Napoca, jud. Cluj, cod poștal 400001",
    registered_city: "Cluj-Napoca", registered_county: "Cluj", registered_address: "Bd. Mutării, nr. 7, Et. 4",
    city: "București", county: "București", postal_code: "030001", material_address: "Bd. Inventat nr. 3, et. 2, birou 5",
  });
  const log = await db().sql<{ old_values: Record<string, string> }>("select old_values from audit_logs where action = 'organization.company_reloaded_anaf'");
  expect(log[0]!.old_values).toMatchObject({ legal_name: "AGENTIA FICTIVA NORD IMOBILIARE SRL" });
  say("2 diferențe afișate și aplicate, cu valorile vechi păstrate în jurnal; biroul neatins.");
});

works(AREA, "După „Reîncarcă datele din ANAF” cu sediul schimbat, un contract nou tipărește sediul nou", async (say) => {
  await db().pg.query("update organizations set material_address = registered_address where id = $1", [ORG_A]); // agenție cu biroul la sediu, cum o completează prima verificare
  await withSeat();
  agencyAnswer({ street: "Bd. Mutării", number: "7", details: "Et. 4" });
  await apply((await preview()).diffs!.map((diff) => diff.field));
  expect(await org()).toMatchObject({
    registered_seat: "București, Sector 3, Bd. Mutării, nr. 7, et. 4, cod poștal 030001", registered_address: "Sector 3, Bd. Mutării, nr. 7, Et. 4",
    material_address: "Sector 3, Str. Sediului, nr. 10, Bl. A1",
  });
  const body = (await contract(await mustCreate(AGENT_A, await requestFor("commission")))).body;
  expect(body).toContain("cu sediul în București, Sector 3, Bd. Mutării, nr. 7, et. 4, cod poștal 030001,");
  expect(body).not.toContain("Str. Sediului");
  say("Contract nou: „…cu sediul în București, Sector 3, Bd. Mutării, nr. 7, et. 4, cod poștal 030001…”");
});

works(AREA, "Denumire schimbată prin reîncărcare: contractul nou o folosește, cel existent își păstrează textul", async (say) => {
  const old = await mustCreate(AGENT_A, await requestFor("commission"));
  agencyAnswer({ name: "AGENTIA FICTIVA NORD GRUP SRL" });
  await apply(["legal_name"]);
  await db().pg.exec("truncate public.contracts cascade; truncate public.contract_number_counters"); // doar ca numărul 1 să fie din nou liber (D01)
  const fresh = await contract(await mustCreate(AGENT_A, await requestFor("commission")));
  expect(fresh.body).toContain("1.1. AGENTIA FICTIVA NORD GRUP SRL, cu sediul");
  void old;
  say("Contract nou: „AGENTIA FICTIVA NORD GRUP SRL”.");
});

works(AREA, "Contractul existent după schimbarea denumirii: textul rămâne cel de la creare", async (say) => {
  const id = await mustCreate(AGENT_A, await requestFor("commission"));
  agencyAnswer({ name: "AGENTIA FICTIVA NORD GRUP SRL" });
  await apply(["legal_name"]);
  expect((await contract(id)).body).toContain("1.1. AGENTIA FICTIVA NORD IMOBILIARE SRL, cu sediul");
  const pdf = flat((await pdfOf(id)).text);
  expect(pdf).toContain("1.1. AGENTIA FICTIVA NORD IMOBILIARE SRL, cu sediul");
  // CR4: și antetul PDF-ului păstrează denumirea de la creare.
  expect(pdf.slice(0, 80)).toContain("AGENTIA FICTIVA NORD IMOBILIARE SRL");
  expect(pdf).not.toContain("AGENTIA FICTIVA NORD GRUP SRL");
  say("Textul și antetul PDF-ului nu se schimbă.");
});

works(AREA, "Reîncărcare când firma a devenit inactivă fiscal: starea se salvează, chiar fără nicio bifă", async (say) => {
  agencyAnswer({ inactive: "2026-11-07" });
  expect((await preview()).status).toBe("inactiva");
  await apply([]);
  const saved = await org();
  expect(saved["company_status"]).toBe("inactiva");
  expect(new Date(saved["company_inactive_since"] as string).toISOString().slice(0, 10)).toBe("2026-11-07");
  say("Stare „inactivă” din 07.11.2026.");
});

const STRUCK_CREATE = "Firma agenției apare radiată la ANAF, de aceea nu se pot crea contracte noi.";
const STRUCK_SEND = "Firma agenției apare radiată la ANAF, de aceea ciornele nu se pot trimite la semnat.";
const INACTIVE = "Firma agenției apare inactivă fiscal la ANAF. Poți continua, dar verifică situația firmei înainte de semnare.";
const readiness = async (userId = AGENT_A) => {
  actAs(userId);
  const { getContractReadiness } = await import("@/lib/contracts.functions");
  return (getContractReadiness as unknown as () => Promise<{ blocked: string | null; warning: string | null; templates: Record<string, string> }>)();
};
const strike = async () => { agencyAnswer({ struck: "2026-12-01" }); expect((await preview()).status).toBe("radiata"); await apply([]); expect((await org())["company_status"]).toBe("radiata"); };

works(AREA, "Agenție a cărei firmă apare radiată la ANAF: niciun contract nou, la niciun tip, cu motivul spus", async (say) => {
  await strike();
  expect((await readiness()).blocked).toBe(STRUCK_CREATE); // de la deschiderea ferestrei „Document nou”
  const { createOnSite } = await import("./world");
  for (const kind of ["commission", "viewing", "loan_for_use", "exclusive_representation", "rent_agreement"] as const) {
    expect(await createOnSite(AGENT_A, await requestFor(kind)), kind).toEqual({ refused: STRUCK_CREATE });
    expect(await createOnSite(ADMIN_A, await requestFor(kind, { language: "en" })), kind).toEqual({ refused: STRUCK_CREATE });
  }
  expect(await db().sql("select id from contracts")).toEqual([]);
  say(STRUCK_CREATE);
});

works(AREA, "Firmă radiată: ciorna creată înainte nu mai pleacă la semnat", async (say) => {
  const id = await mustCreate(AGENT_A, await requestFor("commission"));
  await strike();
  const { send } = await import("./life");
  expect(await refusal(() => send(id))).toBe(STRUCK_SEND);
  expect((await contract(id)).status).toBe("draft");
  expect(await db().sql("select id from contract_signature_tokens")).toEqual([]);
  expect(cv0.signEmails).toEqual([]);
  say(STRUCK_SEND);
});

works(AREA, "Firmă radiată după trimiterea la semnat: contractul trimis se poate semna, iar linkul se poate retrimite", async (say) => {
  const id = await mustCreate(AGENT_A, await requestFor("commission"));
  const { send, sign } = await import("./life");
  const links = await send(id);
  await strike();
  const again = await send(id);
  expect(again).toHaveLength(links.length);
  for (const [index, link] of again.entries()) await sign(link.token, index + 1);
  expect((await contract(id)).status).toBe("signed");
  say("Semnat de toate părțile.");
});

works(AREA, "Firmă inactivă fiscal: avertisment vizibil, contractul se creează și pleacă la semnat", async (say) => {
  agencyAnswer({ inactive: "2026-11-07" });
  await apply([]);
  expect(await readiness()).toMatchObject({ blocked: null, warning: INACTIVE });
  actAs(AGENT_A);
  const { createContract } = await import("@/lib/contracts.functions");
  const made = await (createContract as unknown as (input: { data: unknown }) => Promise<{ id: string; companyWarning: string | null }>)({ data: await requestFor("commission") });
  expect(made.companyWarning).toBe(INACTIVE);
  const { send } = await import("./life");
  expect((await send(made.id)).length).toBeGreaterThan(0);
  say(INACTIVE);
});

works(AREA, "Firmă activă: niciun avertisment despre starea firmei", async (say) => {
  expect(await readiness()).toMatchObject({ blocked: null, warning: null });
  say("Niciun mesaj.");
});

works(AREA, "Reîncărcare când ANAF nu răspunde", async (say) => {
  cv0.anaf.answer = () => 503;
  expect(await preview()).toEqual({ ok: false, message: "Registrul ANAF nu răspunde acum. Încearcă mai târziu." });
  expect(await refusal(() => apply(["legal_name"]))).toBe("Registrul ANAF nu răspunde acum. Încearcă mai târziu.");
  say("Registrul ANAF nu răspunde acum. Încearcă mai târziu.");
});

works(AREA, "Reîncărcare când ANAF nu mai are firma", async (say) => {
  cv0.anaf.answer = () => ({ found: [], notFound: [Number(CUI_A)] });
  expect(await preview()).toEqual({ ok: false, message: "ANAF nu are date pentru acest CUI." });
  say("ANAF nu are date pentru acest CUI.");
});

works(AREA, "Reîncărcare când CUI-ul agenției este greșit sau lipsește", async (say) => {
  await db().pg.query("update organizations set cui = 'RO123' where id = $1", [ORG_A]);
  expect(await preview()).toEqual({ ok: false, message: "CUI-ul agenției lipsește sau este invalid." });
  expect(cv0.anaf.calls).toEqual([]);
  say("CUI-ul agenției lipsește sau este invalid.");
});

works(AREA, "Reîncărcare cerută de un agent", async (say) => {
  expect(await refusal(() => preview(AGENT_A))).toBe("Doar adminul agenției poate actualiza datele firmei.");
  expect(await refusal(() => apply(["legal_name"], AGENT_A))).toBe("Doar adminul agenției poate actualiza datele firmei.");
  say("Doar adminul agenției poate actualiza datele firmei.");
});

// CR5 (D23): „Reîncarcă” întreabă ANAF din nou, nu răspunsul păstrat 24 de ore.
works(AREA, "„Reîncarcă datele din ANAF” la mai puțin de 24 de ore după o căutare: date schimbate între timp la ANAF", async (say) => {
  at("2027-01-10T08:00:00Z");
  agencyAnswer();
  await preview();
  at("2027-01-10T15:00:00Z");
  agencyAnswer({ name: "AGENTIA FICTIVA NORD GRUP SRL" });
  const seen = await preview();
  expect(seen.diffs!.map((diff) => `${diff.label}: ${diff.next}`)).toEqual(["Denumire legală: AGENTIA FICTIVA NORD GRUP SRL"]);
  expect(cv0.anaf.calls).toHaveLength(2);
  say("O diferență: denumirea nouă (ANAF a fost întrebat din nou).");
});
