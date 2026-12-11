import { describe, expect, it, vi } from "vitest";
import { publicCoords } from "@/lib/geo";
import type { PropertyRow, PropertyImageRow } from "@/lib/site-feed/mapper";
import { mapPropertyToPrimulAnunt, type PrimulAnuntMapperProperty } from "../primulanunt/mapper";
import { mapPropertyToRomimo, type RomimoMapperProperty } from "../romimo/mapper";
import { mapPropertyToHousera } from "../housera/mapper";
import type { HouseraSchema } from "../housera/schema";
import { mapPropertyToImospot } from "../imospot/mapper";
import { mapPropertyToImove } from "../imove/mapper";
import { mapPropertyToHomePitch } from "../homepitch/mapper";
import { mapPropertyToZonata } from "../zonata/mapper";
import { mapPropertyToImo24 } from "../imo24/mapper";
import { mapPropertyToVrexa } from "../vrexa/mapper";
import { resolveOlxLocation } from "../adapters/olx-direct.server";
import { buildImobiliarePayload } from "../imobiliare/payload.server";
import { buildLaCheiePayload } from "../lacheie/payload.server";
import { loadPrimulAnuntMapperInput } from "../primulanunt/loadProperty.server";
import { loadRomimoMapperInput } from "../romimo/loadProperty.server";

// All transport/database dependencies are local fixtures: no portal calls or writes.
const state = vi.hoisted(() => ({ property: {} as Record<string, unknown> }));
const db = vi.hoisted(() => ({
  from: (table: string) => {
    const data = () => table === "properties" ? state.property
      : table === "profiles" ? { id: "agent", full_name: "Ana Pop", email: "ana@example.ro", phone: "+40722111222" }
      : table === "property_images" || table === "portal_agent_contacts" ? [] : { phone: "+40722111222" };
    const query = {
      select: () => query, eq: () => query, in: () => query, order: () => query,
      maybeSingle: async () => ({ data: data(), error: null }),
      then: (resolve: (value: unknown) => unknown) => Promise.resolve({ data: data(), error: null }).then(resolve),
    };
    return query;
  },
}));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: db }));
vi.mock("@/lib/property-portal-texts.server", () => ({ hydratePropertyPortalTexts: async (_db: unknown, _org: unknown, _portal: unknown, rows: unknown[]) => rows }));
vi.mock("../imobiliare/locations.server", () => ({ resolveImobiliareLocation: async () => ({ ok: true, locationId: 1, note: "" }) }));
vi.mock("../imobiliare/agents.server", () => ({ ensureImobiliareAgent: async () => ({ ok: true, agentId: 1, created: false }) }));
vi.mock("../imobiliare/categories.server", () => ({ categoryApiFor: () => 1 }));

const base = {
  id: "11111111-1111-4111-8111-111111111111", organization_id: "org", reference: "HB-1171",
  title: "Apartament luminos cu două camere Militari", description: "Apartament luminos, renovat recent, aproape de metrou, cu vedere spre parc și bucătărie separată.",
  property_type: "apartment", transaction_kind: "sale", status: "active", publish_status: "published", deleted_at: null,
  for_sale: true, for_rent: false, price: 120000, currency: "EUR", sale_price: 120000, sale_currency: "EUR", rent_price: null, rent_currency: null,
  city: "București", county: "București", district: "Militari", street: "Strada Secretă", street_number: "7319", address: "Strada Secretă 7319",
  lat: 44.435, lng: 26.02, location_precise: true, assigned_to: "agent", postal_code: "060001",
  usable_surface: 55, surface: 55, built_surface: 65, land_surface: null, rooms: 2, bedrooms: 1, bathrooms: 1, floor: 3, floor_label: "Etaj 3", building_floors: 10,
  layout: "Decomandat", comfort: "1", building_type: "Bloc", build_year: 2018, finish_state: "Renovat", furnishing: "Complet", commission: "2%", collaboration: true,
  negotiable: false, vat_included: false, features: [], heating: null, heating_systems: ["Centrală proprie"], cooling_systems: ["Aer condiționat"],
  utilities: [], views: [], building_amenities: [], appliances: [], misc_features: [], additional_spaces: [],
  created_at: "2026-01-01T00:00:00Z", updated_at: "2026-01-01T00:00:00Z",
} as unknown as PropertyRow;
const image = { id: "image-1", property_id: base.id, organization_id: "org", include_in_publish: true, is_confidential: false, is_primary: true, position: 0 } as unknown as PropertyImageRow;
const options = { baseUrl: "https://crm.habitoo.ro", publicSiteUrl: "https://habitoo.ro", images: [image], agent: { full_name: "Ana Pop", email: "ana@example.ro", phone: "+40722111222" }, organizationPhone: null };
const contact = { agent: { fullName: "Ana Pop", email: "ana@example.ro", phone: "+40722111222" }, organization: null, publicBaseUrl: options.baseUrl };
const schema: HouseraSchema = {
  currencies: ["EUR"], types: [{ code: "apartment", transactions: ["sale"], subtypes: [{ code: "standard" }] }], features: [],
  fields: { ...Object.fromEntries(["county", "area", "country", "postal_code", "usable_area_sqm", "rooms", "bedrooms", "bathrooms", "floor", "total_floors"].map(key => [key, { type: "text" }])), partitioning: { type: "code", values: [{ code: "detached" }] } },
};

function camel(p: PropertyRow): PrimulAnuntMapperProperty {
  return { id: p.id, reference: p.reference, propertyType: p.property_type, transactionKind: p.transaction_kind,
    title: p.title, description: p.description, price: p.price, currency: p.currency, salePrice: p.sale_price, saleCurrency: p.sale_currency,
    rooms: p.rooms, bathrooms: p.bathrooms, usableSurface: p.usable_surface, county: p.county, city: p.city, district: p.district,
    features: p.features, lat: p.lat, lng: p.lng, location_precise: p.location_precise, postalCode: p.postal_code, floor: p.floor, buildingFloors: p.building_floors, assignedTo: p.assigned_to };
}

function verifyLocation(location: unknown, p: PropertyRow, latKey: string, lngKey: string) {
  const row = location as Record<string, unknown>;
  const coords = publicCoords(p);
  expect(coords).not.toBeNull();
  expect(Number(row[latKey])).toBe(coords?.lat);
  expect(Number(row[lngKey])).toBe(coords?.lng);
  if (p.location_precise !== true) {
    expect(Number(row[latKey])).not.toBe(base.lat);
    expect(Number(row[lngKey])).not.toBe(base.lng);
    expect(JSON.stringify(location)).not.toContain("Secretă");
    expect(JSON.stringify(location)).not.toContain("7319");
  }
}

describe.each([false, true])("portal privacy location_precise=%s", precise => {
  const p = { ...base, location_precise: precise };
  it("PrimulAnunț: public coordinates and precision", async () => {
    const r = await mapPropertyToPrimulAnunt(camel(p), contact);
    if (!r.ok) throw new Error(r.reasons.join("; "));
    verifyLocation(r.dto, p, "lat", "lng");
    expect(r.dto.location_precision).toBe(precise ? "exact" : "approximate");
  });
  it("Romimo: public coordinates, no address fields", async () => {
    const row: RomimoMapperProperty = { ...camel(p), city: "București Sectorul 6", builtSurface: 65, landSurface: null, surface: 55, layout: p.layout, buildYear: 2018, heatingSystems: [], images: [] };
    const r = await mapPropertyToRomimo(row, contact);
    if (!r.ok) throw new Error(r.reasons.join("; "));
    verifyLocation(r.dto.location, p, "latitude", "longitude");
  });
  it("Housera: public coordinates and documented precision; street always (required by Housera), number only when exact", () => {
    const r = mapPropertyToHousera(p, schema, { agentEmail: "ana@example.ro" });
    expect(r.errors).toEqual([]);
    const listing = r.listings[0];
    if (!listing) throw new Error("missing listing");
    // Housera cere strada la orice anunț și nu o publică la „approximate”: regula comună se aplică fără verificarea străzii.
    if (precise) verifyLocation(listing.payload, p, "latitude", "longitude");
    else {
      expect(Number(listing.payload["latitude"])).toBe(publicCoords(p)?.lat);
      expect(Number(listing.payload["longitude"])).toBe(publicCoords(p)?.lng);
      expect(Number(listing.payload["latitude"])).not.toBe(base.lat);
      expect(Number(listing.payload["longitude"])).not.toBe(base.lng);
      expect(JSON.stringify(listing.payload)).not.toContain("7319");
    }
    expect(listing.payload["location_precision"]).toBe(precise ? "exact" : "approximate");
    expect(listing.payload["street"]).toBe(base.street);
    expect(listing.payload["address"]).toBeUndefined();
    expect(listing.payload["street_number"]).toBe(precise ? "7319" : undefined);
  });
  it("Imospot: no street for approximate locations", () => {
    const r = mapPropertyToImospot(p, options);
    if (!r.ok) throw new Error(r.reasons.join("; "));
    const listing = r.listings[0];
    if (!listing) throw new Error("missing listing");
    verifyLocation(listing.location, p, "lat", "lng");
    expect(listing.location.street).toBe(precise ? base.address : undefined);
  });
  it("iMove: public address only (does not send coordinates)", () => {
    const r = mapPropertyToImove(p, options);
    if (!r.ok) throw new Error(r.reasons.join("; "));
    expect(r.listing.addressPublic).toBe(precise ? base.address : "Militari");
  });
  it("HomePitch: public coordinates, no street", () => {
    const r = mapPropertyToHomePitch(p, options);
    if (!r.ok) throw new Error(r.reasons.join("; "));
    verifyLocation(r.property, p, "lat", "lng");
    expect(r.property.street).toBe(precise ? base.street : null);
  });
  it("ZonaTa: public coordinates and zone/city/county address", () => {
    const r = mapPropertyToZonata(p, { images: [{ url: "https://crm.habitoo.ro/a.jpg", path: "a.jpg" }], nomenclature: [{ category_slug: "imobiliare", category_label: "Imobiliare", subcategory_slug: "apartamente-de-vanzare", subcategory_label: "Apartamente de vânzare", fields: [] }] });
    if (!r.ok) throw new Error(r.reasons.join("; "));
    const body = r.bodies[0];
    if (!body) throw new Error("missing listing");
    verifyLocation(body, p, "lat", "lng");
    expect(body.address).toBe(precise ? "Strada Secretă, Militari, București" : "Militari, București");
  });
  it("imo24: public coordinates, no street", () => {
    const r = mapPropertyToImo24(p, { currentYear: 2026 });
    if (!r.ok) throw new Error(r.reasons.join("; "));
    const body = r.bodies[0];
    if (!body) throw new Error("missing listing");
    verifyLocation(body.locatie, p, "lat", "lng");
    expect(body.locatie.strada).toBe(precise ? base.street : undefined);
  });
  it("Vrexa: no street or number in estimated address", () => {
    const r = mapPropertyToVrexa(p, { agent: { name: "Ana Pop", email: "ana@example.ro", phone: "+40722111222" } });
    if (!r.ok) throw new Error(r.reasons.join("; "));
    const listing = r.listings[0];
    if (!listing) throw new Error("missing listing");
    verifyLocation(listing.body.location, p, "latitude", "longitude");
    expect((listing.body.location as { address: string }).address).toBe(precise ? "Strada Secretă 7319, Militari, București, București" : "Militari, București, București");
  });
  it("OLX: location lookup never uses private coordinates", async () => {
    const request = vi.fn(async () => ({ status: 200, body: { data: [{ city: { id: 1 } }] } }));
    expect(await resolveOlxLocation(request, "org", p)).toEqual({ city_id: 1 });
    const coords = publicCoords(p);
    expect(request).toHaveBeenCalledWith("org", "GET", `/locations?latitude=${coords?.lat}&longitude=${coords?.lng}`);
  });
  it("Imobiliare: real payload builder protects the address", async () => {
    state.property = { ...p };
    const r = await buildImobiliarePayload({ admin: db as unknown as Parameters<typeof buildImobiliarePayload>[0]["admin"], session: {} as Parameters<typeof buildImobiliarePayload>[0]["session"], organizationId: "org", propertyId: p.id, catalog: { categories: [], fetchedAt: null, error: null }, imageCount: 1 });
    if (!r.ok) throw new Error(r.reasons.join("; "));
    const plan = r.plans[0];
    if (!plan) throw new Error("missing listing");
    verifyLocation(plan.listing, p, "latitude", "longitude");
    expect(plan.listing["address"]).toBe(precise ? base.address : "Militari, București, București");
  });
  it("La Cheie: real payload builder omits street and number", async () => {
    state.property = { ...p };
    const r = await buildLaCheiePayload({ organizationId: "org", propertyId: p.id, catalog: { fetchedAt: "", options: { property_type: [{ id: "1", name: "Apartament" }] }, counties: [{ id: "2", name: "București" }], cities: { "2": [{ id: "3", name: "București", countyId: "2" }] } } });
    if (!r.ok) throw new Error(r.reasons.join("; "));
    const listing = r.offers[0];
    if (!listing) throw new Error("missing listing");
    verifyLocation(listing.offer, p, "latitude", "longitude");
    expect(listing.offer["street_name"]).toBe(precise ? base.street : undefined);
    expect(listing.offer["number"]).toBe(precise ? "7319" : undefined);
  });
  it("PrimulAnunț/Romimo loaders preserve the precision flag", async () => {
    state.property = { ...p };
    for (const loader of [loadPrimulAnuntMapperInput, loadRomimoMapperInput]) {
      const r = await loader(p.id, { organizationId: "org" });
      if (!r.ok) throw new Error(r.reasons.join("; "));
      expect(r.property.location_precise).toBe(precise);
      const coords = publicCoords(r.property);
      expect(coords?.precise).toBe(precise);
    }
  });
});

it.each([null, undefined])("missing precision (%s) is approximate, never exact", async precision => {
  const p = { ...camel(base), location_precise: precision ?? null };
  const r = await mapPropertyToPrimulAnunt(p, contact);
  if (!r.ok) throw new Error(r.reasons.join("; "));
  expect(r.dto.location_precision).toBe("approximate");
  expect(r.dto.lat).not.toBe(base.lat);
});

it("Housera rejects zero coordinates before jitter; an approximate listing gets only the street name from a free-text address", () => {
  const r = mapPropertyToHousera({ ...base, lat: 0, lng: 0, location_precise: false, street: null }, schema, { agentEmail: null });
  expect(r.errors).toContain("Coordonatele (latitudine/longitudine) lipsesc.");
  expect(r.listings[0]?.payload["street"]).toBe("Strada Secretă");
  expect(JSON.stringify(r.listings)).not.toContain("7319");
});