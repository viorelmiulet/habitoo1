// TV3: sediul social complet de la ANAF, într-o singură formă, și compararea lui; aceeași regulă în migrarea 0454.
// Vumsi și Partner API primesc aceleași valori ca înainte. Firme și adrese inventate, fără rețea.
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { composeSeat, sameSeat } from "./company-seat";
import { buildOrgSyncPatch, companyFingerprint, companySeat, diffOrgWithCompany, noticeFingerprint, parseAnafResponse, seatApplyPatch, seatPatch } from "./company-lookup";
import { agencySeat, legacyAgencySeat, shownSeat } from "./contracts/printed";
import { agencyForPdf, agencySnapshot } from "./contracts/agency-snapshot";
import { contractTemplateVars } from "./contracts/template-vars";
import { agencyDataGaps } from "./contracts/agency-readiness";
import { vumsiCompanyPayload } from "./portals/vumsi/mapper";
import { mapPartnerAgency, type OrgRow } from "./partner-api/schema";

const CUI = "99000174";
const NOW = new Date("2027-04-01T01:05:00.000Z");
type Seat = { street?: string; number?: string; details?: string; locality?: string; county?: string; postal?: string; text?: string };
const anaf = (seat: Seat) => ({
  found: [{
    date_generale: { cui: Number(CUI), denumire: "FIRMA FICTIVA SRL", adresa: seat.text ?? "", nrRegCom: "J40/1/2020", stare_inregistrare: "INREGISTRAT din data 01.01.2020" },
    inregistrare_scop_Tva: { scpTVA: false }, stare_inactiv: {},
    adresa_sediu_social: seat.text ? {} : { sdenumire_Strada: seat.street, snumar_Strada: seat.number, sdetalii_Adresa: seat.details, sdenumire_Localitate: seat.locality, sdenumire_Judet: seat.county, scod_Postal: seat.postal },
  }],
});
const company = (seat: Seat) => parseAnafResponse(anaf(seat), CUI)!;
const seatOf = (seat: Seat) => companySeat(company(seat));

const VILLAGE: Seat = { street: "Str. Născocită", number: "35BIS", details: "CAMERA 1", locality: "SAT VALEA FICTIVĂ COM. POIANA DEMO", county: "ILFOV" };
const VILLAGE_SEAT = "Str. Născocită, nr. 35BIS, camera 1, sat Valea Fictivă, com. Poiana Demo, jud. Ilfov";

describe("Sediul social complet, din răspunsul ANAF", () => {
  it("sat cu comună: stradă, număr, detalii, sat, comună, județ", () => {
    expect(seatOf(VILLAGE)).toEqual({ seat: VILLAGE_SEAT, city: "Valea Fictivă, com. Poiana Demo", county: "Ilfov" });
  });
  it("comună cu același nume ca satul: numele o singură dată", () => {
    expect(seatOf({ street: "Str. Plăsmuită", number: "460E", locality: "SAT POIANA DEMO COM. POIANA DEMO", county: "CLUJ" }))
      .toEqual({ seat: "Str. Plăsmuită, nr. 460E, Poiana Demo, jud. Cluj", city: "Poiana Demo", county: "Cluj" });
  });
  it("oraș, cu cod poștal și cuvinte de legătură cu literă mică", () => {
    expect(seatOf({ street: "Str. Inventată", number: "27", locality: "MUN. ROŞIORI DE VEDE", county: "TELEORMAN", postal: "45100" }))
      .toEqual({ seat: "Str. Inventată, nr. 27, Roșiori de Vede, jud. Teleorman, cod poștal 045100", city: "Roșiori de Vede", county: "Teleorman" });
  });
  it("București cu sector: localitatea în față, fără județ", () => {
    expect(seatOf({ street: "Şos. Fictivă", number: "4", details: "CAMERA NR. 2", locality: "Sector 1 Mun. Bucureşti", county: "MUNICIPIUL BUCUREŞTI", postal: "14584" }))
      .toEqual({ seat: "București, Sector 1, Șos. Fictivă, nr. 4, camera nr. 2, cod poștal 014584", city: "București", county: "București" });
  });
  it("adresă primită numai ca text: aceeași formă", () => {
    expect(seatOf({ text: "JUD. ILFOV, SAT VALEA FICTIVĂ COM. POIANA DEMO, STR. NĂSCOCITĂ, NR.35BIS, CAMERA 1" })).toEqual({ seat: VILLAGE_SEAT, city: "Valea Fictivă, com. Poiana Demo", county: "Ilfov" });
    expect(seatOf({ text: "MUNICIPIUL BUCUREŞTI, SECTOR 3, STR. PLĂSMUITĂ, NR.3, BL.A1, SC.B, AP.12" })?.seat).toBe("București, Sector 3, Str. Plăsmuită, nr. 3, bl. A1, sc. B, ap. 12");
    expect(seatOf({ text: "JUD. MUREŞ, SAT VALEA FICTIVĂ COM. POIANA DE CÂMPIE, NR.68/A" })?.seat).toBe("nr. 68/A, sat Valea Fictivă, com. Poiana de Câmpie, jud. Mureș");
  });
  it("fără repetări și fără litere mari peste tot; un răspuns păstrat în forma veche dă același sediu", () => {
    const seat = seatOf(VILLAGE)!.seat;
    for (const word of ["Valea Fictivă", "Poiana Demo", "Ilfov"]) expect(seat.split(word), word).toHaveLength(2);
    expect(seat).not.toMatch(/[A-ZĂÂÎȘȚ]{4,}/);
    expect(composeSeat({ address: "Str. Născocită, nr. 35BIS, camera 1", city: "Valea Fictivă Com. Poiana Demo", county: "Ilfov", postalCode: null })?.seat).toBe(VILLAGE_SEAT);
    expect(composeSeat({ address: "Str. Născocită, nr. 35BIS, camera 1", city: "Valea Fictivă, com. Poiana Demo", county: "Ilfov" })?.seat).toBe(VILLAGE_SEAT);
  });
  it("fără stradă și fără localitate nu există sediu", () => {
    expect(composeSeat({})).toBeNull();
    expect(composeSeat(null)).toBeNull();
  });
});

describe("Sediul este separat de birou", () => {
  // Biroul în București, sediul de la ANAF în alt județ.
  const org = { registered_seat: VILLAGE_SEAT, registered_address: "Str. Născocită, nr. 35BIS, camera 1", material_address: "Bd. Inventat nr. 3", city: "Bucuresti", county: "Ilfov", postal_code: "066040" };
  it("contractul tipărește sediul complet salvat, fără orașul biroului: text, variabilă, date păstrate", () => {
    expect(agencySeat(org)).toBe(VILLAGE_SEAT);
    expect(shownSeat(org)).toBe(VILLAGE_SEAT);
    expect(contractTemplateVars({ kind: "commission", org: { ...org, name: "Agenția Demo" } as never, client: { role: "client", fullName: "Ana Exemplu" } as never, parties: [], price: null, currency: "EUR", commission: null, viewingProperties: [] })["agentie.adresa"]).toBe(VILLAGE_SEAT);
    expect(agencySnapshot({ ...org, name: "Agenția Demo" }, NOW.toISOString()).address).toBe(VILLAGE_SEAT);
    expect(agencyDataGaps({ kind: "exclusive_representation", org: { registered_seat: VILLAGE_SEAT } })).not.toContain("sediul social");
  });
  it("schimbarea biroului nu schimbă sediul", () => {
    expect(agencySeat({ ...org, city: "Orașul Biroului", county: "Județul Biroului", material_address: "Str. Biroului nr. 2" })).toBe(VILLAGE_SEAT);
  });
  it("fără sediu complet încă rămâne forma veche; contractul trimis fără date păstrate nu își schimbă sediul", () => {
    const old = { registered_address: "Str. Plăsmuită, nr. 8", city: "Cluj-Napoca", county: "Cluj" };
    expect(agencySeat(old)).toBe("Str. Plăsmuită, nr. 8, Cluj-Napoca, jud. Cluj");
    expect(legacyAgencySeat({ ...old, registered_seat: VILLAGE_SEAT })).toBe("Str. Plăsmuită, nr. 8, Cluj-Napoca, jud. Cluj");
    const now = NOW.toISOString();
    expect(agencyForPdf({ data: {}, status: "sent", org: { ...old, registered_seat: VILLAGE_SEAT }, now }).agency.address).toBe("Str. Plăsmuită, nr. 8, Cluj-Napoca, jud. Cluj");
    expect(agencyForPdf({ data: {}, status: "draft", org: { ...old, registered_seat: VILLAGE_SEAT }, now }).agency.address).toBe(VILLAGE_SEAT);
    const kept = { agency: { name: "Agenția Demo", address: "Sediul tipărit atunci", snapshotAt: "2026-12-01T10:00:00.000Z" } };
    for (const status of ["draft", "sent", "signed"]) expect(agencyForPdf({ data: kept, status, org: { ...old, registered_seat: VILLAGE_SEAT }, now }).agency.address, status).toBe("Sediul tipărit atunci");
    // Sediul social nu este adresa biroului.
    expect(shownSeat({ material_address: "Bd. Inventat nr. 3", city: "București" })).toBeNull();
  });
});

describe("„Reîncarcă” și verificarea lunară: sediu complet cu sediu complet", () => {
  const saved = { legal_name: "FIRMA FICTIVA SRL", trade_registry_number: "J40/1/2020", registered_seat: VILLAGE_SEAT, registered_city: "Valea Fictivă, com. Poiana Demo", registered_county: "Ilfov", registered_address: "Str. Născocită, nr. 35BIS, camera 1", material_address: "Bd. Inventat nr. 3", city: "Bucuresti", county: "Ilfov", postal_code: "066040" };
  it("același sediu: nicio diferență, nimic de scris, niciun anunț — chiar dacă orașul, județul și codul poștal ale biroului sunt altele", () => {
    expect(diffOrgWithCompany(saved, company(VILLAGE))).toEqual([]);
    expect(seatPatch(saved, company(VILLAGE))).toEqual({});
    expect(noticeFingerprint(diffOrgWithCompany(saved, company(VILLAGE)))).toBeNull();
  });
  it("o simplă diferență de formă nu este o schimbare; forma unică se scrie fără întrebare", () => {
    const old = { ...saved, registered_seat: "STR. NĂSCOCITĂ NR.35BIS CAMERA 1, SAT VALEA FICTIVĂ COM. POIANA DEMO, JUD. ILFOV" };
    expect(sameSeat(old.registered_seat, VILLAGE_SEAT)).toBe(true);
    expect(diffOrgWithCompany(old, company(VILLAGE))).toEqual([]);
    expect(seatPatch(old, company(VILLAGE))).toEqual({ registered_seat: VILLAGE_SEAT, registered_city: "Valea Fictivă, com. Poiana Demo", registered_county: "Ilfov" });
  });
  it("sediu schimbat cu adevărat: o singură diferență, cu sediul complet vechi și nou; nimic scris fără confirmare", () => {
    const moved = company({ street: "Bd. Mutării", number: "7", locality: "MUN. TÂRGU DEMO", county: "OLT", postal: "230054" });
    const next = "Bd. Mutării, nr. 7, Târgu Demo, jud. Olt, cod poștal 230054";
    expect(diffOrgWithCompany(saved, moved)).toEqual([{ field: "registered_seat", label: "Sediul social", current: VILLAGE_SEAT, next }]);
    expect(seatPatch(saved, moved)).toEqual({});
    expect(seatApplyPatch(moved)).toEqual({ registered_seat: next, registered_city: "Târgu Demo", registered_county: "Olt", registered_address: "Bd. Mutării, nr. 7" });
    for (const [a, b] of [[VILLAGE_SEAT, next], [VILLAGE_SEAT, VILLAGE_SEAT.replace("35BIS", "36")], [VILLAGE_SEAT, ""], ["", ""]] as const) expect(sameSeat(a, b), `${a} / ${b}`).toBe(false);
  });
  it("agenție fără sediu complet: se completează la prima verificare, fără diferență arătată; biroul rămâne al agenției", () => {
    const empty = { ...saved, registered_seat: null, registered_city: null, registered_county: null };
    expect(diffOrgWithCompany(empty, company(VILLAGE))).toEqual([]);
    expect(seatPatch(empty, company(VILLAGE))).toEqual({ registered_seat: VILLAGE_SEAT, registered_city: "Valea Fictivă, com. Poiana Demo", registered_county: "Ilfov" });
    const patch = buildOrgSyncPatch(empty, company(VILLAGE), NOW);
    expect(patch).toMatchObject({ registered_seat: VILLAGE_SEAT });
    for (const field of ["city", "county", "postal_code", "material_address", "registered_address", "legal_name", "cui"]) expect(field in patch, field).toBe(false);
  });
  it("amprenta răspunsului arătat rămâne aceeași ca înainte de TV3", () => {
    expect(companyFingerprint(company(VILLAGE))).toBe(companyFingerprint({ ...company(VILLAGE) }));
    expect(Object.keys(company(VILLAGE)).sort()).toEqual(["address", "city", "county", "cui", "inactiveSince", "legalName", "phone", "postalCode", "status", "tradeRegistryNumber", "vatPayer"]);
  });
});

describe("Vumsi și Partner API: aceleași valori ca înainte", () => {
  const base = { id: "00000000-0000-4000-8000-000000000900", name: "Agenția Demo", legal_name: "FIRMA FICTIVA SRL", cui: CUI, city: "Bucuresti", registered_address: "Str. Născocită, nr. 35BIS, camera 1", material_address: "Bd. Inventat nr. 3" };
  const withSeat = { ...base, registered_seat: VILLAGE_SEAT, registered_city: "Valea Fictivă, com. Poiana Demo", registered_county: "Ilfov" };
  it("Vumsi: strada și orașul separat, fără oraș dublat și fără sediul complet", () => {
    const owner = { userUuid: null, externalUserId: "agent-1" };
    const before = vumsiCompanyPayload(base, owner);
    expect(vumsiCompanyPayload(withSeat, owner)).toEqual(before);
    expect(before).toMatchObject({ city: "Bucuresti", line1: "Str. Născocită, nr. 35BIS, camera 1", company_number: CUI });
    expect(JSON.stringify(vumsiCompanyPayload(withSeat, owner))).not.toContain("Valea Fictivă");
  });
  it("Partner API: `address`, `city`, `county` și `cui` neschimbate", () => {
    const row: OrgRow = { id: base.id, name: base.name, legal_name: base.legal_name, cui: CUI, email: "contact@agentie-demo.test", phone: "0700 000 900", material_website: null, logo_path: null, logo_url: null, registered_address: base.registered_address, city: "Bucuresti", county: "Ilfov" };
    const before = mapPartnerAgency(row, null);
    expect(mapPartnerAgency({ ...row, ...({ registered_seat: VILLAGE_SEAT, registered_city: "Valea Fictivă, com. Poiana Demo", company_vat_payer: true } as object) }, null)).toEqual(before);
    expect(before).toMatchObject({ address: "Str. Născocită, nr. 35BIS, camera 1", city: "Bucuresti", county: "Ilfov", cui: CUI });
  });
  it("citirile lor nu cer coloanele noi", () => {
    const read = readFileSync(new URL("./partner-api/read.server.ts", import.meta.url), "utf8");
    const vumsi = readFileSync(new URL("./portals/vumsi/preview.server.ts", import.meta.url), "utf8");
    for (const source of [read, vumsi]) expect(source).not.toMatch(/registered_seat|registered_city|registered_county/);
  });
});

describe("Migrarea 0454 are aceeași regulă ca aplicația", () => {
  const CASES: [string | null, string | null, string | null, string | null][] = [
    ["Str. Născocită, nr. 35BIS, camera 1", "Valea Fictivă Com. Poiana Demo", "Ilfov", null],
    ["Str. Născocită, nr. 35BIS, camera 1", "Valea Fictivă, com. Poiana Demo", "Ilfov", null],
    ["Str. Plăsmuită, nr. 460E", "Poiana Demo Com. Poiana Demo", "Cluj", null],
    ["Str. Inventată, nr. 27", "Roşiori De Vede", "Teleorman", "045100"],
    ["Sector 1, Şos. Fictivă, nr. 4, CAMERA NR. 2", "București", "București", "014584"],
    ["Sector 2, Şos. Fictivă, nr. 1, COMPARTIMENT 31", "București", "București", null],
    ["JUD. MUREŞ, SAT VALEA FICTIVĂ COM. POIANA DE CÂMPIE, NR.68/A", "Valea Fictivă Com. Poiana De Câmpie", "Mureş", null],
    ["JUD. CLUJ, MUN. TÂRGU DEMO, STR. ROŞIORI DE VEDE, NR.5, BL.A1, SC.B, AP.12", null, null, null],
    ["MUNICIPIUL BUCUREŞTI, SECTOR 3, STR. PLĂSMUITĂ, NR.3, CAMERA 3", null, null, "031455"],
    [null, "Târgu Demo", "Olt", null],
    [null, null, null, null],
  ];
  let pg: PGlite;
  beforeAll(async () => {
    pg = new PGlite();
    await pg.exec(`create role authenticated; create role anon;
      create table public.organizations (id int primary key, cui text, registered_address text, material_address text, city text, county text, postal_code text, updated_at timestamptz);
      create table public.company_lookup_cache (cui text primary key, result jsonb, found boolean);`);
    for (const [index, [address, city, county, postalCode]] of CASES.entries()) {
      await pg.query("insert into organizations (id, cui, registered_address, material_address, city, county, postal_code) values ($1, $2, 'Str. Veche, nr. 1', 'Bd. Biroului nr. 9', 'Orașul Biroului', 'Județul Biroului', '123456')", [index, index % 2 ? `RO ${9000 + index}` : String(9000 + index)]);
      await pg.query("insert into company_lookup_cache values ($1, $2::jsonb, true)", [String(9000 + index), JSON.stringify({ address, city, county, postalCode })]);
    }
    await pg.query("insert into organizations (id, cui, city) values (900, '777', 'Orașul Biroului')"); // fără răspuns păstrat
    await pg.query("insert into organizations (id, cui) values (901, '778')");
    await pg.query("insert into company_lookup_cache values ('778', null, false)"); // „negăsit”
  }, 60_000);
  afterAll(async () => { await pg?.close(); });

  it("aceleași valori ca `composeSeat`; rulată de două ori, același rezultat; biroul neatins; funcțiile ajutătoare nu rămân", async () => {
    const migration = readFileSync(new URL("../../drizzle/migrations/0454_tv3_registered_seat.sql", import.meta.url), "utf8");
    const read = async () => (await pg.query<Record<string, string | null>>("select * from organizations order by id")).rows;
    await pg.exec(migration);
    const first = await read();
    await pg.exec(migration);
    expect(await read()).toEqual(first);
    for (const [index, [address, city, county, postalCode]] of CASES.entries()) {
      const expected = composeSeat({ address, city, county, postalCode });
      const row = first[index]!;
      expect({ seat: row["registered_seat"], city: row["registered_city"], county: row["registered_county"] }, String(address ?? city)).toEqual({ seat: expected?.seat ?? null, city: expected?.city ?? null, county: expected?.county ?? null });
      expect(row).toMatchObject({ registered_address: "Str. Veche, nr. 1", material_address: "Bd. Biroului nr. 9", city: "Orașul Biroului", county: "Județul Biroului", postal_code: "123456" });
    }
    for (const row of first.slice(CASES.length)) expect(row).toMatchObject({ registered_seat: null, registered_city: null, registered_county: null });
    expect(first[0]!["registered_seat"]).toBe(VILLAGE_SEAT);
    expect((await pg.query("select 1 from pg_proc where proname like 'tv3_%'")).rows).toEqual([]);
  }, 60_000);
});
