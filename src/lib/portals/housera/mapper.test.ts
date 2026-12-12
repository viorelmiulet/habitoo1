import { describe, expect, it, vi } from "vitest";
import { houseraAffectedCodes, houseraMappingCodes, mapPropertyToHousera, streetFromAddress, stripHouseraContacts, type HouseraMapperProperty } from "./mapper";
import type { HouseraSchema } from "./schema";
import { fetchHouseraSchema } from "./taxonomy.server";

const ALL = ["apartment", "house", "land", "commercial", "warehouse"];
const schema: HouseraSchema = {
  version: "v1",
  currencies: ["EUR", "RON"],
  types: [
    { code: "apartment", transactions: ["sale", "rent"], subtypes: [{ code: "studio" }, { code: "standard" }, { code: "penthouse" }] },
    { code: "house", transactions: ["sale", "rent"], subtypes: [{ code: "detached" }, { code: "villa" }] },
    { code: "land", transactions: ["sale", "rent"], subtypes: [{ code: "building" }] },
  ],
  fields: Object.fromEntries([
    ...["title", "description", "content_locale", "latitude", "longitude", "city", "street", "street_number", "county", "area", "postal_code", "country", "price", "price_currency", "negotiable", "features", "year_built"].map((f) => [f, { type: "text", types: ALL }]),
    ["usable_area_sqm", { type: "decimal", types: ["apartment", "house"] }],
    ["built_area_sqm", { type: "decimal", types: ["apartment", "house"] }],
    ["land_area_sqm", { type: "decimal", types: ["house", "land"] }],
    ["surface_balconies", { type: "decimal", types: ["apartment", "house"] }],
    ["surface_yard", { type: "decimal", types: ["warehouse"] }],
    ["rooms", { type: "integer", types: ["apartment", "house"] }],
    ["bedrooms", { type: "integer", types: ["apartment", "house"] }],
    ["bathrooms", { type: "integer", types: ["apartment", "house"] }],
    ["floor", { type: "level", types: ["apartment"] }],
    ["total_floors", { type: "integer", types: ["apartment", "house"] }],
    ["partitioning", { type: "code", types: ["apartment"], values: [{ code: "detached" }, { code: "semi_detached" }] }],
    ["attic", { type: "code", types: ["house"], values: [{ code: "attic" }, { code: "none" }] }],
    ["underground_levels", { type: "codes", types: ["house"], values: [{ code: "semi_basement" }, { code: "basement" }, { code: "none" }] }],
    ["heating_types", { type: "codes", types: ["apartment", "house"], values: [{ code: "gas" }, { code: "district" }] }],
    ["energy_certificate", { type: "code", types: ["apartment", "house"], values: [{ code: "a" }, { code: "b" }] }],
    ["condition", { type: "code", types: ["apartment", "house"], values: [{ code: "renovated" }] }],
    ["construction_status", { type: "code", types: ["apartment", "house"], values: ["finished", "semi_finished", "under_construction", "grey", "red", "structure", "project"].map((code) => ({ code })) }],
    ["flood_risk", { type: "boolean", types: ["house", "land"] }],
    ["land_classification", { type: "code", types: ["land"], values: [{ code: "inside_built_up_area" }, { code: "outside_built_up_area" }] }],
  ]),
  features: [
    { code: "elevator", types: ["apartment"] },
    { code: "intercom", types: null },
    { code: "garden", types: ["house"] },
  ],
  retired: [{ kind: "feature", code: "intercom", replaced_by: "intercom_v2" }, { kind: "feature", code: "unused_code", replaced_by: "x" }],
  withdrawn: [],
};

const ID = "11111111-2222-3333-4444-555555555555";
function prop(over: Partial<HouseraMapperProperty> = {}): HouseraMapperProperty {
  return {
    id: ID, property_type: "apartment", category: null, destination: null, for_sale: true, for_rent: false,
    title: "Apartament 3 camere Copou, renovat", description: "Apartament luminos cu trei camere, renovat complet în 2022, aproape de parc.",
    lat: 47.1752, lng: 27.5701, location_precise: true, city: "Iași", county: "Iași", district: "Copou", street: "Strada Vasile Lupu", street_number: "12",
    postal_code: "700123", price: 120000, currency: "EUR", sale_price: 125000, sale_currency: "EUR", rent_price: 600, rent_currency: "EUR",
    negotiable: true, usable_surface: 72.456, surface: null, built_surface: 80, land_surface: null, balcony_surface: 6,
    terrace_surface: null, garden_surface: 20, rooms: 3, bedrooms: 2, bathrooms: 1, floor: 3, building_floors: 8, layout: "Decomandat",
    build_year: 1985, construction_stage: "Finalizată", has_attic: false, heating: null, heating_systems: ["Centrală proprie", "Calorifere"], energy_class: "A",
    finish_state: "Renovat", features: ["Necunoscut"], building_amenities: ["Lift", "Interfon"], appliances: [], misc_features: [],
    utilities: [], views: [], cooling_systems: [], additional_spaces: [], parking: null, bathroom_window: false, ...over,
  };
}

describe("mapPropertyToHousera", () => {
  it("apartament de vânzare complet", () => {
    const r = mapPropertyToHousera(prop(), schema, { agentEmail: "agent@agentie.ro" });
    expect(r.errors).toEqual([]);
    expect(r.listings).toHaveLength(1);
    expect(r.listings[0].payload).toEqual({
      type: "apartment", subtype: "standard", transaction: "sale",
      title: "Apartament 3 camere Copou, renovat", description: prop().description, content_locale: "ro",
      latitude: 47.1752, longitude: 27.5701, location_precision: "exact", city: "Iași", street: "Strada Vasile Lupu", street_number: "12",
      county: "Iași", area: "Copou", postal_code: "700123", country: "RO",
      price: 125000, price_currency: "EUR", negotiable: true,
      usable_area_sqm: 72.46, built_area_sqm: 80, surface_balconies: 6,
      rooms: 3, bedrooms: 2, bathrooms: 1, floor: 3, total_floors: 8, partitioning: "detached", year_built: 1985, construction_status: "finished",
      heating_types: ["gas"], energy_certificate: "a", condition: "renovated",
      features: ["elevator", "intercom"], agent: "agent@agentie.ro",
    });
    expect(r.listings[0].payload).not.toHaveProperty("contact_phone");
    expect(r.listings[0].payload).not.toHaveProperty("contact_as");
  });

  it("vânzare + închiriere → două payload-uri cu ref-uri diferite", () => {
    const r = mapPropertyToHousera(prop({ for_rent: true }), schema, { agentEmail: "a@b.ro" });
    expect(r.listings.map((l) => l.externalRef)).toEqual([`${ID}-sale`, `${ID}-rent`]);
    expect(r.listings.map((l) => [l.payload["transaction"], l.payload["price"]])).toEqual([["sale", 125000], ["rent", 600]]);
    for (const l of r.listings) expect(l.externalRef).toMatch(/^[A-Za-z0-9._:/-]{1,100}$/);
  });

  it("descriere cu telefon/email/link → curățată, cu avertisment", () => {
    const description = "Apartament superb, sunați la 0722 123 456 sau scrieți la contact@agentie.ro. Detalii pe www.agentie.ro/oferta. Preț 125.000 EUR.";
    const r = mapPropertyToHousera(prop({ description }), schema, { agentEmail: "a@b.ro" });
    const d = String(r.listings[0].payload["description"]);
    expect(d).not.toMatch(/0722|@|www\.|agentie\.ro/);
    expect(d).toContain("125.000 EUR");
    expect(r.warnings.some((w) => w.includes("date de contact"))).toBe(true);
  });

  it("casă fără flood_risk → eroare blocantă", () => {
    const r = mapPropertyToHousera(prop({ property_type: "house", category: "Vilă", land_surface: 300, floor: null }), schema, { agentEmail: "a@b.ro" });
    expect(r.errors).toContain("Declarația de risc de inundație lipsește: completează «Zonă cu risc de inundație» în fișa proprietății.");
    expect(r.listings[0].payload).not.toHaveProperty("flood_risk");
  });

  it("casă cu flood_risk=false → trimis, fără eroare", () => {
    const r = mapPropertyToHousera(prop({ property_type: "house", category: "Vilă", land_surface: 300, floor: null, flood_risk: false }), schema, { agentEmail: "a@b.ro" });
    expect(r.listings[0].payload["flood_risk"]).toBe(false);
    expect(r.errors.some((e) => e.includes("inundație"))).toBe(false);
  });

  it("teren extravilan fără stradă → fără eroare de stradă", () => {
    const r = mapPropertyToHousera(prop({ property_type: "land", category: "Construcții", land_surface: 1000, floor: null, street: null, street_number: null, flood_risk: false, land_classification: "extravilan" }), schema, { agentEmail: "a@b.ro" });
    expect(r.errors).not.toContain("Strada lipsește.");
    expect(r.listings[0].payload["land_classification"]).toBe("outside_built_up_area");
  });

  it("teren fără încadrare declarată, categorie intravilan → inside_built_up_area", () => {
    const r = mapPropertyToHousera(prop({ property_type: "land", category: "Construcții, Intravilan", land_surface: 1000, floor: null, flood_risk: true, land_classification: null }), schema, { agentEmail: "a@b.ro" });
    expect(r.listings[0].payload["land_classification"]).toBe("inside_built_up_area");
    expect(r.listings[0].payload["flood_risk"]).toBe(true);
  });

  it("fără coordonate → eroare blocantă", () => {
    const r = mapPropertyToHousera(prop({ lat: null, lng: null }), schema, { agentEmail: "a@b.ro" });
    expect(r.errors).toContain("Coordonatele (latitudine/longitudine) lipsesc.");
  });

  it("etaj 0 → floor 0", () => {
    const r = mapPropertyToHousera(prop({ floor: 0 }), schema, { agentEmail: "a@b.ro" });
    expect(r.listings[0].payload["floor"]).toBe(0);
    expect(r.errors).toEqual([]);
  });

  it("casă fără subtip sigur → eroare, nu ghicim", () => {
    const r = mapPropertyToHousera(prop({ property_type: "house" }), schema, { agentEmail: null });
    expect(r.errors.some((e) => e.startsWith("Subtipul casei lipsește"))).toBe(true);
  });
});

describe("underground_levels (HS1, API 1.4.0)", () => {
  const house = (over: Partial<HouseraMapperProperty> = {}) => prop({ property_type: "house", category: "Vilă", land_surface: 300, floor: null, flood_risk: false, ...over });
  const levels = (p: HouseraMapperProperty, s: HouseraSchema = schema) => mapPropertyToHousera(p, s, { agentEmail: "a@b.ro" });

  it("casă fără subsol și fără demisol → [\"none\"]", () => {
    const r = levels(house());
    expect(r.errors).toEqual([]);
    expect(r.listings[0].payload["underground_levels"]).toEqual(["none"]);
    expect(levels(house({ has_basement: false, has_semi_basement: null })).listings[0].payload["underground_levels"]).toEqual(["none"]);
  });
  it("casă cu subsol → [\"basement\"]", () => {
    expect(levels(house({ has_basement: true })).listings[0].payload["underground_levels"]).toEqual(["basement"]);
  });
  it("casă cu demisol → [\"semi_basement\"]", () => {
    expect(levels(house({ has_semi_basement: true })).listings[0].payload["underground_levels"]).toEqual(["semi_basement"]);
  });
  it("casă cu amândouă → ambele coduri, fără none", () => {
    expect(levels(house({ has_basement: true, has_semi_basement: true })).listings[0].payload["underground_levels"]).toEqual(["basement", "semi_basement"]);
  });
  it("apartament → câmpul lipsește, chiar cu bifele puse", () => {
    const r = levels(prop({ has_basement: true, has_semi_basement: true }));
    expect(r.errors).toEqual([]);
    expect(r.listings[0].payload).not.toHaveProperty("underground_levels");
  });
  it("nomenclator fără underground_levels → câmpul lipsește, fără eroare", () => {
    const { underground_levels: _gone, ...fields } = schema.fields;
    const r = levels(house({ has_basement: true }), { ...schema, fields });
    expect(r.errors).toEqual([]);
    expect(r.listings[0].payload).not.toHaveProperty("underground_levels");
  });
  it("se trimit doar codurile din nomenclator; none nu înlocuiește un nivel lipsă", () => {
    const only = (codes: string[]): HouseraSchema => ({ ...schema, fields: { ...schema.fields, underground_levels: { type: "codes", types: ["house"], values: codes.map((code) => ({ code })) } } });
    expect(levels(house({ has_basement: true, has_semi_basement: true }), only(["basement", "none"])).listings[0].payload["underground_levels"]).toEqual(["basement"]);
    expect(levels(house({ has_semi_basement: true }), only(["basement", "none"])).listings[0].payload).not.toHaveProperty("underground_levels");
    expect(levels(house(), only(["basement"])).listings[0].payload).not.toHaveProperty("underground_levels");
  });
  it("retragerea câmpului din nomenclator este semnalată", () => {
    const withdrawn = [{ kind: "field", code: "underground_levels" }, { kind: "value:underground_levels", code: "semi_basement" }, { kind: "field", code: "altceva" }];
    expect(houseraAffectedCodes({ ...schema, withdrawn }).withdrawn.map((w) => `${w.kind}:${w.code}`)).toEqual(["field:underground_levels", "value:underground_levels:semi_basement"]);
  });
});

describe("nomenclator", () => {
  it("semnalează doar codurile retrase folosite în mapare", () => {
    expect(houseraAffectedCodes(schema).retired.map((r) => r.code)).toEqual(["intercom"]);
  });
  it("trimite If-None-Match și tratează 304 ca neschimbat", async () => {
    const f = vi.fn(async () => new Response(null, { status: 304 }));
    const r = await fetchHouseraSchema({ env: { HOUSERA_ENV: "staging" }, etag: 'W/"abc"', fetch: f as unknown as typeof fetch });
    expect(r.status).toBe("unchanged");
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://staging.housera.ro/api/v1/schema?locale=ro");
    expect((init.headers as Record<string, string>)["If-None-Match"]).toBe('W/"abc"');
  });
  it("stripHouseraContacts păstrează prețuri și ani", () => {
    expect(stripHouseraContacts("Construit în 1985, preț 125.000 EUR").removed).toEqual([]);
  });
});

describe("streetFromAddress (H3.1)", () => {
  it.each([
    ["tineretului 79", "Tineretului", "79"],
    ["tineretului nr 13", "Tineretului", "13"],
    ["tineretului 35 bis", "Tineretului", "35 bis"],
    ["Str. Mihai Eminescu nr. 5, Sector 1", "Strada Mihai Eminescu", "5"],
    ["Bd. Iuliu Maniu 7A", "Bulevardul Iuliu Maniu", "7A"],
  ])("%s", (address, street, number) => {
    expect(streetFromAddress(address)).toEqual({ street, number });
    const r = mapPropertyToHousera(prop({ street: null, street_number: null, address }), schema, { agentEmail: null });
    expect(r.listings[0].payload.street).toBe(street);
    expect(r.listings[0].payload.street_number).toBe(number);
    expect(r.warnings).toContain(`Strada a fost preluată din adresă: «${street}» nr. «${number}». Verifică.`);
  });

  it("adresă goală → eroarea rămâne", () => {
    const r = mapPropertyToHousera(prop({ street: null, street_number: null, address: "" }), schema, { agentEmail: null });
    expect(r.errors).toContain("Strada lipsește.");
  });

  it("street completat → adresa nu se folosește", () => {
    const r = mapPropertyToHousera(prop({ address: "Bd. Iuliu Maniu 7A" }), schema, { agentEmail: null });
    expect(r.listings[0].payload.street).toBe("Strada Vasile Lupu");
    expect(r.listings[0].payload.street_number).toBe("12");
    expect(r.warnings.some((w) => w.startsWith("Strada a fost preluată"))).toBe(false);
  });
});

describe("HS3: strada la locație aproximativă (API 1.4.0)", () => {
  const map = (over: Partial<HouseraMapperProperty>) => mapPropertyToHousera(prop(over), schema, { agentEmail: null });
  const exact = map({}).listings[0].payload;

  it("locație aproximativă cu stradă: street trimis, fără număr, precizie approximate, coordonate aproximative", () => {
    const r = map({ location_precise: false });
    const payload = r.listings[0].payload;
    expect(r.errors).toEqual([]);
    expect(payload.street).toBe("Strada Vasile Lupu");
    expect(payload).not.toHaveProperty("street_number");
    expect(payload).not.toHaveProperty("address");
    expect(payload.location_precision).toBe("approximate");
    expect([payload.latitude, payload.longitude]).not.toEqual([47.1752, 27.5701]);
    expect(Math.abs(Number(payload.latitude) - 47.1752)).toBeLessThan(0.02);
    expect(r.warnings.some((w) => w.startsWith("Strada a fost preluată"))).toBe(false);
  });

  it("locație aproximativă fără stradă, cu adresă scrisă liber: strada extrasă, cu avertizare, fără număr", () => {
    const r = map({ location_precise: false, street: null, street_number: null, address: "Str. Mihai Eminescu nr. 5, Sector 1" });
    const payload = r.listings[0].payload;
    expect(r.errors).not.toContain("Strada lipsește.");
    expect(payload.street).toBe("Strada Mihai Eminescu");
    expect(payload).not.toHaveProperty("street_number");
    expect(payload).not.toHaveProperty("address");
    expect(JSON.stringify(payload)).not.toContain("nr. 5");
    expect(r.warnings).toContain("Strada a fost preluată din adresă: «Strada Mihai Eminescu» nr. «—». Verifică.");
  });

  it("locație aproximativă fără stradă și fără adresă: „Strada lipsește.”; teren extravilan: fără eroare", () => {
    expect(map({ location_precise: false, street: null, street_number: null, address: "" }).errors).toContain("Strada lipsește.");
    expect(map({ location_precise: false, street: null, street_number: null, address: null }).errors).toContain("Strada lipsește.");
    const land = map({ location_precise: false, property_type: "land", category: "Construcții", land_surface: 1000, floor: null, street: null, street_number: null, address: null, flood_risk: false, land_classification: "extravilan" });
    expect(land.errors).not.toContain("Strada lipsește.");
    expect(land.listings[0].payload).not.toHaveProperty("street");
  });

  it("locație exactă: neschimbat (stradă, număr, coordonate exacte)", () => {
    expect(exact).toMatchObject({ street: "Strada Vasile Lupu", street_number: "12", location_precision: "exact", latitude: 47.1752, longitude: 27.5701 });
    expect(exact).not.toHaveProperty("address");
  });

  it.each(["FN", "fn", "F.N.", "f/n", "F N", "f.n", "F-N"])("numărul „%s” nu se trimite și nu produce avertizare", (number) => {
    const r = map({ street_number: number });
    expect(r.listings[0].payload).not.toHaveProperty("street_number");
    expect(r.listings[0].payload.street).toBe("Strada Vasile Lupu");
    expect(r.errors).toEqual([]);
    expect(r.warnings.some((w) => w.includes("Numărul străzii"))).toBe(false);
  });

  it("un număr real care doar conține litere rămâne trimis", () => {
    expect(map({ street_number: "12F" }).listings[0].payload.street_number).toBe("12F");
    expect(map({ street_number: "7A" }).listings[0].payload.street_number).toBe("7A");
  });
});

describe("HS2b: comisionul agenției (API 1.4.0)", () => {
  const cf = (type: string) => ({ type, types: ALL, transactions: ["sale", "rent"] });
  const withCommission: HouseraSchema = { ...schema, fields: { ...schema.fields, commission_percent: cf("decimal"), commission_note: cf("text"), no_commission: cf("boolean"), commission_vat: cf("boolean") } };
  const run = (over: Partial<HouseraMapperProperty>, agency: { default_commission_sale?: string | null; default_commission_rent?: string | null } | null = null, s: HouseraSchema = withCommission) =>
    mapPropertyToHousera(prop(over), s, { agentEmail: "ana@example.test", agency });
  const commissionKeys = (payload: Record<string, unknown>) => Object.keys(payload).filter((k) => k.includes("commission")).sort();

  it.each([["2%", 2], ["2,5 %", 2.5], ["3", 3], ["2% + TVA", 2], ["2.5%", 2.5]])("comision „%s” pe anunț → commission_percent %s, un singur câmp", (text, percent) => {
    const r = run({ commission: text });
    expect(r.errors).toEqual([]);
    expect(r.listings[0]!.payload["commission_percent"]).toBe(percent);
    expect(commissionKeys(r.listings[0]!.payload)).toEqual(["commission_percent"]);
  });

  it("„50% din chirie” la închiriere → 50", () => {
    const r = run({ for_sale: false, for_rent: true, commission: "50% din chirie" });
    expect(r.errors).toEqual([]);
    expect(r.listings[0]!.payload["commission_percent"]).toBe(50);
  });

  it.each(["0", "0%", "0 %"])("comision „%s” → no_commission: true, fără commission_percent", (text) => {
    const r = run({ commission: text });
    expect(r.errors).toEqual([]);
    expect(r.listings[0]!.payload["no_commission"]).toBe(true);
    expect(commissionKeys(r.listings[0]!.payload)).toEqual(["no_commission"]);
  });

  it.each(["o chirie", "Standard"])("comision „%s” → commission_note", (text) => {
    const r = run({ commission: text });
    expect(r.errors).toEqual([]);
    expect(r.listings[0]!.payload["commission_note"]).toBe(text);
    expect(commissionKeys(r.listings[0]!.payload)).toEqual(["commission_note"]);
  });

  it("anunț fără comision: implicitul agenției pe tranzacție, diferit la vânzare și la închiriere", () => {
    const r = run({ for_sale: true, for_rent: true, commission: "  " }, { default_commission_sale: "2%", default_commission_rent: "50% din chirie" });
    expect(r.errors).toEqual([]);
    expect(r.listings.map((l) => [l.transaction, l.payload["commission_percent"]])).toEqual([["sale", 2], ["rent", 50]]);
  });

  it("comisionul de pe anunț are prioritate față de implicit", () => {
    const r = run({ commission: "3%" }, { default_commission_sale: "2%" });
    expect(r.listings[0]!.payload["commission_percent"]).toBe(3);
  });

  it("fără comision și fără implicit: eroare cu mesajul de completare, doar pe tranzacția fără implicit", () => {
    const none = run({ commission: null });
    expect(none.errors).toEqual(["Comisionul lipsește: completează comisionul pe anunț sau comisionul implicit al agenției din Setări → Agenție."]);
    expect(commissionKeys(none.listings[0]!.payload)).toEqual([]);
    const half = run({ for_sale: true, for_rent: true, commission: null }, { default_commission_sale: "2%", default_commission_rent: null });
    expect(half.errors).toEqual(["Închiriere: Comisionul lipsește: completează comisionul pe anunț sau comisionul implicit al agenției din Setări → Agenție."]);
  });

  it("închiriere cu 150%: blocat cu mesaj; 100% trece", () => {
    const r = run({ for_sale: false, for_rent: true, commission: "150%" });
    expect(r.errors).toEqual(["Comisionul la închiriere nu poate depăși 100% (acum: 150%). Corectează comisionul de pe anunț."]);
    expect(commissionKeys(r.listings[0]!.payload)).toEqual([]);
    expect(run({ for_sale: false, for_rent: true, commission: "100%" }).errors).toEqual([]);
  });

  it("HS2d: vânzare cu 20% trece cu commission_percent 20", () => {
    const r = run({ commission: "20%" });
    expect(r.errors).toEqual([]);
    expect(r.listings[0]?.payload["commission_percent"]).toBe(20);
    expect(Object.keys(r.listings[0]?.payload ?? {}).filter((key) => key.includes("commission"))).toEqual(["commission_percent"]);
  });

  it.each([21, 50])("HS2d: vânzare cu %s%% de pe anunț este blocată fără câmpuri de comision", (percent) => {
    const r = run({ commission: `${percent}%` }, { default_commission_sale: "2%" });
    expect(r.errors).toHaveLength(1);
    expect(r.errors[0]).toContain(`${percent}%`);
    expect(r.errors[0]).toContain("de pe anunț");
    expect(r.listings[0]?.errors).toEqual(r.errors);
    expect(Object.keys(r.listings[0]?.payload ?? {}).filter((key) => key.includes("commission"))).toEqual([]);
  });

  it("HS2d: vânzare cu implicitul agenției peste 20% indică procentul și sursa", () => {
    const r = run({ commission: null }, { default_commission_sale: "21%" });
    expect(r.errors).toHaveLength(1);
    expect(r.errors[0]).toContain("21%");
    expect(r.errors[0]).toContain("implicit al agenției din Setări → Agenție");
    expect(Object.keys(r.listings[0]?.payload ?? {}).filter((key) => key.includes("commission"))).toEqual([]);
  });

  it("HS2d: 50% pe anunțul cu ambele tranzacții blochează doar vânzarea", () => {
    const r = run({ for_sale: true, for_rent: true, commission: "50%" });
    const sale = r.listings.find((listing) => listing.transaction === "sale");
    const rent = r.listings.find((listing) => listing.transaction === "rent");
    expect(sale).toBeDefined();
    expect(sale?.errors).toHaveLength(1);
    expect(r.errors).toHaveLength(1);
    expect(r.errors[0]).toContain("Vânzare:");
    expect(r.errors[0]).toContain("50%");
    expect(Object.keys(sale?.payload ?? {}).filter((key) => key.includes("commission"))).toEqual([]);
    expect(rent?.errors).toEqual([]);
    expect(rent?.payload["commission_percent"]).toBe(50);
  });

  it("nomenclator fără câmpurile de comision: nu se trimit și maparea nu dă eroare", () => {
    for (const commission of ["2%", "0", "o chirie", null]) {
      const r = run({ commission }, null, schema);
      expect(r.errors).toEqual([]);
      expect(commissionKeys(r.listings[0]!.payload)).toEqual([]);
    }
  });

  it("commission_vat nu se trimite la Nespecificat, iar cele patru câmpuri sunt în lista mapată", () => {
    expect(run({ commission: "2% + TVA" }).listings[0]!.payload).not.toHaveProperty("commission_vat");
    const affected = houseraAffectedCodes({ ...withCommission, withdrawn: ["commission_percent", "commission_note", "no_commission", "commission_vat"].map((code) => ({ kind: "field", code })) });
    expect(affected.withdrawn.map((w) => w.code)).toEqual(["commission_percent", "commission_note", "no_commission", "commission_vat"]);
  });

  it("„0%” urmat de alt text rămâne notă, nu procent zero", () => {
    const r = run({ commission: "0% cumpărător, 2% vânzător" });
    expect(commissionKeys(r.listings[0]!.payload)).toEqual(["commission_note"]);
  });
});

describe("HS2f: TVA la comision", () => {
  const withVat: HouseraSchema = {
    ...schema,
    fields: {
      ...schema.fields,
      commission_percent: { type: "decimal", types: ALL },
      commission_note: { type: "text", types: ALL },
      no_commission: { type: "boolean", types: ALL },
      commission_vat: { type: "boolean", types: ALL },
    },
  };
  const choices = [
    { choice: "plus_vat", expected: true },
    { choice: "no_vat", expected: false },
    { choice: null, expected: undefined },
  ];
  const run = (commission: string, choice: string | null, tx = "sale", vocabulary = withVat) =>
    mapPropertyToHousera(prop({ commission, for_sale: tx === "sale", for_rent: tx === "rent" }), vocabulary,
      { agentEmail: "agent@example.test", agency: { commission_vat: choice } });

  for (const tx of ["sale", "rent"]) {
    for (const commission of ["2%", "o chirie"]) {
      it.each(choices)(`${tx}, comision „${commission}”, alegere $choice → TVA $expected`, ({ choice, expected }) => {
        const result = run(commission, choice, tx);
        expect(result.errors).toEqual([]);
        const payload = result.listings[0]?.payload;
        expect(payload?.[commission === "2%" ? "commission_percent" : "commission_note"]).toBe(commission === "2%" ? 2 : "o chirie");
        if (expected === undefined) expect(payload).not.toHaveProperty("commission_vat");
        else expect(payload?.["commission_vat"]).toBe(expected);
      });
    }
  }

  it.each(choices)("comision 0 cu alegerea $choice: fără TVA", ({ choice }) => {
    const result = run("0", choice);
    expect(result.errors).toEqual([]);
    expect(result.listings[0]?.payload["no_commission"]).toBe(true);
    expect(result.listings[0]?.payload).not.toHaveProperty("commission_vat");
  });

  it.each(["plus_vat", "no_vat"])("nomenclator fără commission_vat, alegere %s: fără câmp și fără eroare", (choice) => {
    const { commission_vat: _vat, ...fields } = withVat.fields;
    const result = run("2%", choice, "sale", { ...withVat, fields });
    expect(result.errors).toEqual([]);
    expect(result.listings[0]?.payload["commission_percent"]).toBe(2);
    expect(result.listings[0]?.payload).not.toHaveProperty("commission_vat");
  });

  it.each([["sale", "21%"], ["rent", "101%"]])("limita la %s rămâne blocantă, fără TVA trimis", (tx, commission) => {
    const result = run(commission, "plus_vat", tx);
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]).toContain(tx === "sale" ? "20%" : "100%");
    expect(result.listings[0]?.payload).not.toHaveProperty("commission_percent");
    expect(result.listings[0]?.payload).not.toHaveProperty("commission_vat");
  });

  it("TVA nu este trimis singur când nomenclatorul nu acceptă câmpul de comision necesar", () => {
    const { commission_percent: _percent, ...fields } = withVat.fields;
    const result = run("2%", "plus_vat", "sale", { ...withVat, fields });
    expect(result.errors).toEqual([]);
    expect(result.listings[0]?.payload).not.toHaveProperty("commission_vat");
  });
});

describe("HS4b: amplasarea spațiilor comerciale (API 1.4.0)", () => {
  const commercialLocationValues = ["street", "mall", "office_building", "mixed", "block_ground", "standalone_building"];
  const commercialSchema: HouseraSchema = {
    ...schema,
    types: [
      ...schema.types,
      { code: "commercial", transactions: ["sale", "rent"], subtypes: [{ code: "offices" }, { code: "retail" }, { code: "retail_hall" }] },
      { code: "warehouse", transactions: ["sale", "rent"], subtypes: [{ code: "industrial_hall" }] },
    ],
    fields: {
      ...schema.fields,
      commercial_location: { type: "code", types: ["commercial"], values: commercialLocationValues.map((code) => ({ code })) },
    },
  };
  const run = (over: Partial<HouseraMapperProperty>, s: HouseraSchema = commercialSchema) =>
    mapPropertyToHousera(prop(over), s, { agentEmail: "a@b.ro" });
  const missingMessage = "Amplasarea lipsește: completează «Amplasare» în detaliile anunțului.";

  it.each([
    ["Clădire de birouri", "office_building"],
    ["Spațiu stradal", "street"],
    ["Mall / centru comercial", "mall"],
    ["Clădire mixtă", "mixed"],
    ["Parter de bloc", "block_ground"],
    ["Clădire independentă", "standalone_building"],
  ])("birou cu amplasarea „%s” → %s", (commercial_location, expected) => {
    const r = run({ property_type: "office", category: "Birou", commercial_location });
    expect(r.errors).toEqual([]);
    expect(r.listings[0]!.payload["commercial_location"]).toBe(expected);
  });

  it.each(["office", "commercial"])("%s fără Amplasare: eroare, fără câmp trimis și fără deducere", (property_type) => {
    const r = run({ property_type, category: property_type === "commercial" ? "Mall" : "Birou", commercial_location: null });
    expect(r.errors).toContain(missingMessage);
    expect(r.listings[0]!.payload).not.toHaveProperty("commercial_location");
  });

  it.each([
    ["apartament", { property_type: "apartment", category: null }],
    ["casă", { property_type: "house", category: "Vilă", land_surface: 300, floor: null, flood_risk: false }],
    ["teren", { property_type: "land", category: "Construcții", land_surface: 1000, floor: null, flood_risk: false, land_classification: "intravilan" }],
    ["hală", { property_type: "industrial", category: "Hală industrială" }],
  ])("%s: fără commercial_location și fără eroarea de amplasare", (_label, over) => {
    const r = run({ ...over, commercial_location: "Clădire de birouri" });
    expect(r.errors).not.toContain(missingMessage);
    expect(r.listings[0]!.payload).not.toHaveProperty("commercial_location");
  });

  it("nomenclator fără commercial_location: nu se trimite și maparea nu dă eroare", () => {
    const { commercial_location: _gone, ...fields } = commercialSchema.fields;
    const r = run({ property_type: "office", category: "Birou", commercial_location: null }, { ...commercialSchema, fields });
    expect(r.errors).toEqual([]);
    expect(r.listings[0]!.payload).not.toHaveProperty("commercial_location");
  });

  it("valoarea aleasă lipsă din nomenclator: eroare clară și câmpul nu se trimite", () => {
    const s: HouseraSchema = {
      ...commercialSchema,
      fields: { ...commercialSchema.fields, commercial_location: { type: "code", types: ["commercial"], values: [{ code: "street" }] } },
    };
    const r = run({ property_type: "office", category: "Birou", commercial_location: "Clădire de birouri" }, s);
    expect(r.errors).toEqual(["Amplasarea „Clădire de birouri” nu există în nomenclatorul Housera. Alege o altă valoare în detaliile anunțului."]);
    expect(r.listings[0]!.payload).not.toHaveProperty("commercial_location");
  });

  it.each(["Spațiu stradal", "Mall"])("categoria „%s” devine subtipul retail", (category) => {
    const r = run({ property_type: "commercial", category, commercial_location: "Spațiu stradal" });
    expect(r.errors).toEqual([]);
    expect(r.listings[0]!.payload["subtype"]).toBe("retail");
  });

  it("categoria „Clădire mixtă” primește mesajul de subtip lipsă", () => {
    const r = run({ property_type: "commercial", category: "Clădire mixtă", commercial_location: "Clădire mixtă" });
    expect(r.errors).toContain("Subtipul spațiului comercial lipsește: completează «Tip spațiu» în detaliile anunțului.");
    expect(r.listings[0]!.payload).not.toHaveProperty("subtype");
  });

  it("codurile mapate includ commercial_location, dar nu și subtipurile retrase", () => {
    const codes = houseraMappingCodes();
    expect(codes).toContainEqual({ kind: "field", code: "commercial_location" });
    for (const code of ["street_retail", "shopping_center", "mixed_building"]) {
      expect(codes).not.toContainEqual({ kind: "subtype", code });
    }
  });
});

describe("HS4d: subtipurile din Tip spațiu și Tip hală", () => {
  const vocabulary: HouseraSchema = {
    ...schema,
    types: [
      ...schema.types,
      { code: "commercial", transactions: ["sale", "rent"], subtypes: ["offices", "retail", "horeca", "practice", "retail_hall", "unassigned"].map((code) => ({ code })) },
      { code: "warehouse", transactions: ["sale", "rent"], subtypes: ["standard", "industrial_hall", "production_hall", "logistics", "cold_storage"].map((code) => ({ code })) },
    ],
    fields: {
      ...schema.fields,
      usable_area_sqm: { type: "decimal", types: ALL },
      commercial_location: { type: "code", types: ["commercial"], values: [{ code: "street" }] },
    },
  };
  const run = (property_type: string, category: string | null) => mapPropertyToHousera(
    prop({ property_type, category, commercial_location: "Spațiu stradal" }), vocabulary, { agentEmail: null },
  );

  it.each([
    ["commercial", "Birouri", "offices"],
    ["commercial", "Retail", "retail"],
    ["commercial", "HoReCa", "horeca"],
    ["commercial", "Cabinet", "practice"],
    ["commercial", "Hală comercială", "retail_hall"],
    ["commercial", "Spațiu nedestinat", "unassigned"],
    ["industrial", "Depozit", "standard"],
    ["industrial", "Hală industrială", "industrial_hall"],
    ["industrial", "Hală de producție", "production_hall"],
    ["industrial", "Spațiu logistic", "logistics"],
    ["industrial", "Hală frigorifică", "cold_storage"],
  ])("%s, categoria „%s” → %s", (property_type, category, expected) => {
    const result = run(property_type, category);
    expect(result.errors).toEqual([]);
    expect(result.listings[0]?.payload["type"]).toBe(property_type === "commercial" ? "commercial" : "warehouse");
    expect(result.listings[0]?.payload["subtype"]).toBe(expected);
  });

  it.each([
    ["commercial", "Subtipul spațiului comercial lipsește: completează «Tip spațiu» în detaliile anunțului."],
    ["industrial", "Subtipul halei lipsește: completează «Tip hală» în detaliile anunțului."],
  ])("%s fără categorie: indică locul de completare", (property_type, message) => {
    const result = run(property_type, null);
    expect(result.errors).toEqual([message]);
    expect(result.listings[0]?.payload).not.toHaveProperty("subtype");
  });

  it.each([
    ["commercial", "birou", "offices"],
    ["industrial", "depozit", "standard"],
    ["industrial", "hală producție", "production_hall"],
    ["industrial", "logistică", "logistics"],
    ["industrial", "frigorifică", "cold_storage"],
  ])("varianta veche %s, „%s” rămâne %s", (property_type, category, expected) => {
    const result = run(property_type, category);
    expect(result.errors).toEqual([]);
    expect(result.listings[0]?.payload["subtype"]).toBe(expected);
  });

  it("lista codurilor mapate conține unassigned", () => {
    expect(houseraMappingCodes()).toContainEqual({ kind: "subtype", code: "unassigned" });
  });
});

describe("HS7: stadiul construcției", () => {
  const missing = "Stadiul construcției lipsește: completează «Stadiu construcție» în fișa proprietății.";
  const run = (over: Partial<HouseraMapperProperty>, vocabulary: HouseraSchema = schema) =>
    mapPropertyToHousera(prop(over), vocabulary, { agentEmail: null, currentYear: 2026 });

  it.each([
    ["Finalizată", "finished"],
    ["În construcție", "under_construction"],
    ["La roșu", "red"],
    ["La cheie", "finished"],
    ["Semifinisată", "semi_finished"],
    ["Proiect", "project"],
  ])("stadiul „%s” → %s", (construction_stage, expected) => {
    const result = run({ construction_stage });
    expect(result.errors).toEqual([]);
    expect(result.listings[0]?.payload["construction_status"]).toBe(expected);
  });

  it("stadiu gol și anul 2010 → finished", () => {
    const result = run({ construction_stage: null, build_year: 2010 });
    expect(result.errors).toEqual([]);
    expect(result.listings[0]?.payload["construction_status"]).toBe("finished");
  });

  it.each([2027, null])("stadiu gol și build_year %s → eroare blocantă", (build_year) => {
    const result = run({ construction_stage: null, build_year });
    expect(result.errors).toEqual([missing]);
    expect(result.listings[0]?.payload).not.toHaveProperty("construction_status");
  });

  it("terenul nu primește câmpul și nu cere stadiul", () => {
    const result = run({
      property_type: "land", category: "Construcții", construction_stage: null, build_year: 2027,
      land_surface: 1000, floor: null, flood_risk: false, land_classification: "intravilan",
    });
    expect(result.errors).toEqual([]);
    expect(result.listings[0]?.payload).not.toHaveProperty("construction_status");
  });

  it("un cod absent din nomenclator nu se trimite", () => {
    const vocabulary: HouseraSchema = {
      ...schema,
      fields: {
        ...schema.fields,
        construction_status: { type: "code", types: ["apartment", "house"], values: [{ code: "finished" }] },
      },
    };
    const result = run({ construction_stage: "În construcție" }, vocabulary);
    expect(result.errors).toEqual([]);
    expect(result.listings[0]?.payload).not.toHaveProperty("construction_status");
  });

  it("câmpul și codurile produse sunt declarate în nomenclatorul mapării", () => {
    const codes = houseraMappingCodes();
    expect(codes).toContainEqual({ kind: "field", code: "construction_status" });
    for (const code of ["finished", "under_construction", "red", "semi_finished", "project"]) {
      expect(codes).toContainEqual({ kind: "value:construction_status", code });
    }
  });
});
