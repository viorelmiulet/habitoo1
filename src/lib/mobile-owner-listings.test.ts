// MB1 — operațiile „Anunțuri particulari” ale aplicației de telefon. Date fictive, fără bază de date, AI sau rețea.
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ active: vi.fn(), copy: vi.fn(), feature: vi.fn(), approach: vi.fn() }));
vi.mock("@/lib/org-access.server", () => ({ assertOrgActive: mocks.active }));
vi.mock("./private-listing-import.server", () => ({ copyListingPhotos: mocks.copy }));
vi.mock("@/lib/ai/features/features.server", () => ({ isAiFeatureEnabled: mocks.feature }));
vi.mock("@/lib/prospecting/approach-for-user.server", () => ({ ownerApproachForUser: mocks.approach }));

import { OwnerListingComment, OwnerListingDetail, OwnerListingFilters, OwnerListingPage, OwnerPlace } from "./api-schemas/mobile";
import { mobileOwnerFilters, mobileOwnerPlaces, OwnerFilterProblem, toMobileOwnerDetail, toMobileOwnerPage, toMobileOwnerSummary } from "./mobile-owner-listings";
import {
  mobileOwnerAddComment,
  mobileOwnerApproach,
  mobileOwnerComments,
  mobileOwnerImport,
  mobileOwnerListing,
  mobileOwnerListingsPage,
  mobileOwnerPlaceList,
} from "./mobile-owner-listings.server";
import type { OwnerListing } from "./owner-listings";
import { ownerPlaceToken, type OwnerPlaceTreeRow } from "./owner-places";

const LISTING = "00000000-0000-4000-8000-000000000001";
const PROPERTY = "00000000-0000-4000-8000-000000000002";
const COMMENT = "00000000-0000-4000-8000-000000000003";
const USER = "00000000-0000-4000-8000-000000000009";
const NOW = new Date("2026-12-28T10:00:00Z");

const row = (over: Record<string, unknown> = {}) => ({
  id: LISTING, source: "anuntul", title: " Apartament 2 camere Titan ", price: "95000", currency: "EUR", price_per_m2: "1900", rooms: 2, surface: "50",
  floor: "3", city: "București", zone: "Sector 3", neighborhood: "Titan", location: null, county: "București", property_type: "Apartament",
  transaction_type: "Vânzare", url: "https://example.com/anunt/1", description: "Descriere fictivă.", images: ["https://example.com/a.jpg", "javascript:alert(1)", "https://example.com/b.jpg"],
  scraped_at: "2026-12-28T07:00:00+00:00", first_seen_at: "2026-12-28T06:30:00.123456+00:00", phone: "0700 000 001", year_built: 1985, external_id: "ext-1", ...over,
});

const listing = (over: Partial<OwnerListing> = {}): OwnerListing => ({
  id: LISTING, source: "olx", title: "Garsonieră", price: 400, currency: "EUR", pricePerM2: 12, rooms: 1, surface: 32, floor: null, city: "Cluj-Napoca", zone: null, neighborhood: null,
  location: null, county: "Cluj", propertyType: "Apartament", transactionType: "Închiriere", url: "https://example.com/x", description: null, images: [], scrapedAt: null,
  firstSeenAt: "2026-12-20T09:00:00Z", phone: null, yearBuilt: null, ...over,
});

/** Un client fals: fiecare tabel răspunde cu ce i se dă; apelurile se țin minte. */
function db(tables: Record<string, unknown> = {}, rpcs: Record<string, unknown> = {}) {
  const calls: { table: string; op: string; args: unknown[] }[] = [];
  const from = vi.fn((table: string) => {
    const answer = () => ({ data: tables[table] ?? null, error: null });
    const q: Record<string, unknown> = {};
    for (const op of ["select", "eq", "order", "limit", "in", "insert", "range"]) q[op] = (...args: unknown[]) => { calls.push({ table, op, args }); return q; };
    q["maybeSingle"] = async () => answer();
    q["single"] = async () => answer();
    q["then"] = (resolve: (value: unknown) => unknown) => Promise.resolve(answer()).then(resolve);
    return q;
  });
  const rpc = vi.fn((name: string, _args?: unknown) => {
    const result = Promise.resolve({ data: rpcs[name] ?? null, error: null });
    return Object.assign(result, { abortSignal: () => result });
  });
  const remove = vi.fn(async () => ({ error: null }));
  return { client: { from, rpc, storage: { from: () => ({ remove }) } } as never, from, rpc, remove, calls };
}

const status = (promise: Promise<unknown>) => promise.then(() => null, (problem: { status?: number; message?: string }) => ({ status: problem.status, message: problem.message }));

beforeEach(() => {
  vi.clearAllMocks();
  mocks.active.mockResolvedValue(undefined);
  mocks.feature.mockResolvedValue(true);
  mocks.copy.mockResolvedValue({ paths: ["org/p1"], skipped: 1 });
});

describe("acces: fără agenție activă nu se citește și nu se scrie nimic", () => {
  it("fiecare operație răspunde 403 cu mesajul agenției, fără nicio citire", async () => {
    mocks.active.mockRejectedValue(new Error("ORG_ACCESS_BLOCKED:suspended: Contul agenției este suspendat."));
    const fake = db({ listings: row() }, { owner_listings_page: { items: [row()], total: 1, newToday: 1 } });
    const ops = [
      () => mobileOwnerListingsPage(fake.client, USER, {}),
      () => mobileOwnerPlaceList(fake.client, USER, {}),
      () => mobileOwnerListing(fake.client, USER, LISTING),
      () => mobileOwnerComments(fake.client, USER, LISTING),
      () => mobileOwnerAddComment(fake.client, USER, LISTING, "text"),
      () => mobileOwnerApproach(fake.client, USER, LISTING),
      () => mobileOwnerImport(fake.client, USER, LISTING, true),
    ];
    for (const op of ops) expect(await status(op())).toEqual({ status: 403, message: "Contul agenției este suspendat." });
    expect(fake.from).not.toHaveBeenCalled();
    expect(fake.rpc).not.toHaveBeenCalled();
    expect(mocks.approach).not.toHaveBeenCalled();
    expect(mocks.copy).not.toHaveBeenCalled();
  });
});

describe("filtre", () => {
  const titan = ownerPlaceToken({ kind: "neighborhood", county: "bucuresti", city: "bucuresti", zone: "sector 3", neighborhood: "titan" });

  it("filtrele telefonului devin filtrele paginii web, cu aceleași validări", () => {
    const input = OwnerListingFilters.parse({ q: "centrală parcare", transaction: "rent_day", category: "apartamente", places: [titan], rooms: [2, 3], priceMin: 50000, priceMax: 120000,
      surfaceMin: 40, surfaceMax: 80, floorMin: 0, floorMax: 4, yearMin: 1980, yearMax: 2020, yearUnknown: false, source: "anuntul", days: 3, sort: "price_asc", page: 2 });
    const filters = mobileOwnerFilters(input);
    expect(filters).toMatchObject({ q: "centrală parcare", transaction: "rent_day", category: "apartamente", rooms: [2, 3], priceMin: 50000, priceMax: 120000, surfaceMin: 40, surfaceMax: 80,
      floorMin: 0, floorMax: 4, yearMin: 1980, yearMax: 2020, yearUnknown: false, source: "anuntul", days: 3, sort: "price_asc", page: 2 });
    expect(filters.places).toEqual([{ kind: "neighborhood", county: "bucuresti", city: "bucuresti", zone: "sector 3", neighborhood: "titan" }]);
    expect(filters.pageSize).toBeUndefined();
  });

  it("fără filtre nu se trimite niciun câmp", () => {
    expect(mobileOwnerFilters({})).toEqual({});
  });

  it("un cod de loc stricat sau o sursă necunoscută sunt refuzate cu mesaj, nu ignorate", async () => {
    expect(() => mobileOwnerFilters({ places: ["nu e json"] })).toThrow(OwnerFilterProblem);
    expect(() => mobileOwnerFilters({ places: ['{"kind":"planeta","county":"x","city":"","zone":""}'] })).toThrow(OwnerFilterProblem);
    expect(() => mobileOwnerFilters({ source: "facebook" })).toThrow(OwnerFilterProblem);
    const fake = db();
    expect(await status(mobileOwnerListingsPage(fake.client, USER, { source: "facebook" }))).toEqual({ status: 400, message: "Sursa aleasă nu mai este disponibilă." });
    expect(fake.rpc).not.toHaveBeenCalled();
  });

  it("schema refuză valori în afara limitelor site-ului", () => {
    expect(OwnerListingFilters.safeParse({ rooms: [6] }).success).toBe(false);
    expect(OwnerListingFilters.safeParse({ days: 30 }).success).toBe(false);
    expect(OwnerListingFilters.safeParse({ sort: "random" }).success).toBe(false);
    expect(OwnerListingFilters.safeParse({ transaction: "barter" }).success).toBe(false);
    expect(OwnerListingFilters.safeParse({}).success).toBe(true);
  });

  it("lista cheamă citirea paginii web, cu filtrele și sortarea cerute", async () => {
    const fake = db({}, { owner_listings_page: { items: [row()], total: 40, newToday: 3 } });
    await mobileOwnerListingsPage(fake.client, USER, { q: "centrală", transaction: "sale", places: [titan], sort: "surface_desc", page: 1 });
    expect(fake.rpc).toHaveBeenCalledTimes(1);
    const [name, args] = fake.rpc.mock.calls[0] as [string, { _filters: Record<string, unknown>; _offset: number; _limit: number; _sort: string }];
    expect(name).toBe("owner_listings_page");
    expect(args).toMatchObject({ _offset: 15, _limit: 15, _sort: "surface_desc" });
    expect(args._filters).toMatchObject({ transaction: "sale", terms: ["centrală"], places: [{ kind: "neighborhood", neighborhood: "titan" }] });
  });
});

describe("paginare", () => {
  it("prima pagină din 40: mai sunt; a treia: gata; o pagină goală oprește derularea", async () => {
    const items = Array.from({ length: 15 }, (_, i) => row({ id: `00000000-0000-4000-8000-0000000001${String(i).padStart(2, "0")}` }));
    const first = await mobileOwnerListingsPage(db({}, { owner_listings_page: { items, total: 40, newToday: 3 } }).client, USER, {});
    expect(first).toMatchObject({ total: 40, newToday: 3, hasMore: true });
    expect(first.listings).toHaveLength(15);
    expect(OwnerListingPage.parse(first).sources.map((s) => s.label)).toEqual(["Storia", "Imobiliare.ro", "OLX", "Romimo", "Imoradar24", "Anuntul.ro", "Homezz.ro"]);
    const last = await mobileOwnerListingsPage(db({}, { owner_listings_page: { items: items.slice(0, 10), total: 40, newToday: 3 } }).client, USER, { page: 2 });
    expect(last.hasMore).toBe(false);
    expect(toMobileOwnerPage({ items: [], total: 40, newToday: 0 }, 0).hasMore).toBe(false);
    expect(toMobileOwnerPage({ items: [], total: 0, newToday: 0 }, 0)).toMatchObject({ listings: [], total: 0, hasMore: false });
  });
});

describe("ce arată un anunț", () => {
  it("rezumatul are textele site-ului: loc, tranzacție, sufixul prețului, sursa și „nou azi” după ziua României", () => {
    const summary = toMobileOwnerSummary(listing({ transactionType: "Închiriere", neighborhood: "Mărăști", firstSeenAt: "2026-12-28T06:30:00.123456+00:00", images: ["https://example.com/1.jpg"] }), NOW);
    expect(summary).toMatchObject({ title: "Garsonieră", priceSuffix: " / lună", transactionLabel: "Închiriere", place: "Mărăști, Cluj-Napoca, Cluj", sourceLabel: "OLX", isNewToday: true,
      photoUrl: "https://example.com/1.jpg", photoCount: 1, hasPhone: false, firstSeenAt: "2026-12-28T06:30:00.123Z" });
    // 27 decembrie 23:30 la București e încă ieri.
    expect(toMobileOwnerSummary(listing({ firstSeenAt: "2026-12-27T21:30:00Z" }), NOW).isNewToday).toBe(false);
    expect(toMobileOwnerSummary(listing({ firstSeenAt: "2026-12-27T22:30:00Z" }), NOW).isNewToday).toBe(true);
    expect(toMobileOwnerSummary(listing({ title: "  ", firstSeenAt: null, source: "sursa-noua" }), NOW)).toMatchObject({ title: "Anunț fără titlu", isNewToday: false, firstSeenAt: null, sourceLabel: "sursa-noua" });
  });

  it("telefon lipsă: fișa spune că nu există; prețul pe mp doar la vânzare; adresele care nu sunt web se scot", () => {
    const extra = { importedPropertyId: null, approachEnabled: true, approachCost: 1 };
    const rent = toMobileOwnerDetail(listing({ phone: "  ", url: "javascript:alert(1)" }), extra, NOW);
    expect(rent).toMatchObject({ phone: null, hasPhone: false, pricePerM2: null, originalUrl: null });
    const sale = toMobileOwnerDetail(listing({ transactionType: "Vânzare", phone: " 0700 000 001 ", pricePerM2: 1900, images: ["https://example.com/a.jpg", "file:///etc/passwd"] }), extra, NOW);
    expect(sale).toMatchObject({ phone: "0700 000 001", hasPhone: true, pricePerM2: 1900, images: ["https://example.com/a.jpg"], photoCount: 1 });
    expect(() => OwnerListingDetail.parse(sale)).not.toThrow();
  });

  it("fișa: anunțul, ciorna deja importată și starea mesajului de abordare", async () => {
    const fake = db({ listings: row(), private_listing_imports: { property_id: PROPERTY }, profiles: { organization_id: "org" }, ai_credit_costs: { action: "text_fast", credits: 2 } });
    const detail = OwnerListingDetail.parse(await mobileOwnerListing(fake.client, USER, LISTING));
    expect(detail).toMatchObject({ id: LISTING, title: "Apartament 2 camere Titan", price: 95000, phone: "0700 000 001", importedPropertyId: PROPERTY, approachEnabled: true, approachCost: 2,
      images: ["https://example.com/a.jpg", "https://example.com/b.jpg"], originalUrl: "https://example.com/anunt/1", place: "Titan, Sector 3, București", yearBuilt: 1985 });
    expect(mocks.feature).toHaveBeenCalledWith("org", "ai_crm");
  });

  it("anunț dispărut: 404; AI oprit pentru agenție: butonul nu se oferă, costul implicit rămâne", async () => {
    expect(await status(mobileOwnerListing(db({ profiles: { organization_id: "org" } }).client, USER, LISTING))).toEqual({ status: 404, message: "Anunțul nu mai există." });
    mocks.feature.mockResolvedValue(false);
    const detail = await mobileOwnerListing(db({ listings: row({ phone: null }), profiles: { organization_id: "org" } }).client, USER, LISTING);
    expect(detail).toMatchObject({ approachEnabled: false, approachCost: 1, importedPropertyId: null, phone: null });
  });
});

describe("comentarii", () => {
  const stored = { id: COMMENT, author_name: "Ana Exemplu", org_name: "Agenția Exemplu", body: "Proprietarul răspunde după 18.", created_at: "2026-12-28T08:00:00+00:00" };

  it("citirea întoarce comentariile de la cel mai vechi, cu autorul și agenția", async () => {
    const fake = db({ listing_comments: [stored] });
    const { comments } = await mobileOwnerComments(fake.client, USER, LISTING);
    expect(comments).toEqual([{ id: COMMENT, authorName: "Ana Exemplu", agencyName: "Agenția Exemplu", body: "Proprietarul răspunde după 18.", createdAt: "2026-12-28T08:00:00.000Z" }]);
    expect(() => OwnerListingComment.parse(comments[0])).not.toThrow();
    expect(fake.calls).toContainEqual({ table: "listing_comments", op: "order", args: ["created_at", { ascending: true }] });
    expect(fake.calls).toContainEqual({ table: "listing_comments", op: "eq", args: ["listing_id", LISTING] });
  });

  it("adăugarea ia numele și agenția din profil, nu de la telefon", async () => {
    const fake = db({ profiles: { full_name: " Ana Exemplu ", organization_id: "org" }, organizations: { name: "Agenția Exemplu" }, listing_comments: stored });
    const added = await mobileOwnerAddComment(fake.client, USER, LISTING, "  Proprietarul răspunde după 18.  ");
    expect(added.authorName).toBe("Ana Exemplu");
    const insert = fake.calls.find((call) => call.table === "listing_comments" && call.op === "insert");
    expect(insert?.args[0]).toEqual({ listing_id: LISTING, author_id: USER, author_name: "Ana Exemplu", org_name: "Agenția Exemplu", body: "Proprietarul răspunde după 18." });
  });

  it("un comentariu care nu se salvează dă un mesaj simplu", async () => {
    const fake = db({ profiles: { full_name: "Ana", organization_id: null } });
    expect(await status(mobileOwnerAddComment(fake.client, USER, LISTING, "text"))).toEqual({ status: 400, message: "Comentariul nu a putut fi salvat. Reîncearcă." });
  });
});

describe("mesaj de abordare", () => {
  it("vine de la funcția site-ului; refuzul ei (AI oprit, credite terminate) ajunge ca mesaj", async () => {
    mocks.approach.mockResolvedValue({ ok: true, text: "Bună ziua, am văzut anunțul dumneavoastră." });
    const fake = db();
    expect(await mobileOwnerApproach(fake.client, USER, LISTING)).toEqual({ text: "Bună ziua, am văzut anunțul dumneavoastră." });
    expect(mocks.approach).toHaveBeenCalledWith(fake.client, USER, LISTING, "map");
    mocks.approach.mockResolvedValue({ ok: false, message: "Funcția AI este dezactivată." });
    expect(await status(mobileOwnerApproach(fake.client, USER, LISTING))).toEqual({ status: 400, message: "Funcția AI este dezactivată." });
  });
});

describe("import în portofoliu", () => {
  const tables = { profiles: { organization_id: "org", is_active: true }, listings: row() };

  it("fără acord: refuz înainte de orice citire, copiere sau scriere", async () => {
    const fake = db(tables, { import_private_listing: { propertyId: PROPERTY, created: true } });
    expect(await status(mobileOwnerImport(fake.client, USER, LISTING, false))).toEqual({ status: 400, message: "Acordul proprietarului este obligatoriu." });
    expect(mocks.active).not.toHaveBeenCalled();
    expect(fake.from).not.toHaveBeenCalled();
    expect(fake.rpc).not.toHaveBeenCalled();
    expect(mocks.copy).not.toHaveBeenCalled();
  });

  it("cu acord: pozele copiate și un singur RPC de import, cu acordul trimis", async () => {
    const fake = db(tables, { import_private_listing: { propertyId: PROPERTY, created: true } });
    expect(await mobileOwnerImport(fake.client, USER, LISTING, true)).toEqual({ propertyId: PROPERTY, created: true, skippedPhotos: 1 });
    expect(mocks.copy).toHaveBeenCalledWith(fake.client, row().images, "org", expect.any(String));
    expect(fake.rpc).toHaveBeenCalledTimes(1);
    expect(fake.rpc).toHaveBeenCalledWith("import_private_listing", expect.objectContaining({ _listing_id: LISTING, _consent: true, _images: [{ path: "org/p1" }] }));
  });

  it("dublură: anunțul deja importat de agenție întoarce ciorna existentă, fără copiere și fără scriere", async () => {
    const fake = db({ ...tables, private_listing_imports: { property_id: PROPERTY } });
    expect(await mobileOwnerImport(fake.client, USER, LISTING, true)).toEqual({ propertyId: PROPERTY, created: false, skippedPhotos: 0 });
    expect(mocks.copy).not.toHaveBeenCalled();
    expect(fake.rpc).not.toHaveBeenCalled();
  });

  it("două importuri în același timp: cel care pierde își șterge doar pozele lui", async () => {
    const fake = db(tables, { import_private_listing: { propertyId: PROPERTY, created: false } });
    expect(await mobileOwnerImport(fake.client, USER, LISTING, true)).toEqual({ propertyId: PROPERTY, created: false, skippedPhotos: 0 });
    expect(fake.remove).toHaveBeenCalledWith(["org/p1"]);
  });

  it("anunț dispărut: 404; cont inactiv: mesajul importului; o eroare necunoscută nu ajunge la agent", async () => {
    expect(await status(mobileOwnerImport(db({ profiles: tables.profiles }).client, USER, LISTING, true))).toEqual({ status: 404, message: "Anunțul nu mai există." });
    expect(await status(mobileOwnerImport(db({ profiles: { organization_id: "org", is_active: false } }).client, USER, LISTING, true))).toEqual({ status: 400, message: "Nu ai acces la o agenție activă." });
    mocks.copy.mockRejectedValue(new Error("storage: bucket 42 exploded"));
    expect(await status(mobileOwnerImport(db(tables).client, USER, LISTING, true))).toEqual({ status: 400, message: "Importul nu a putut fi finalizat. Reîncearcă." });
  });
});

describe("localități și zone", () => {
  const rows: OwnerPlaceTreeRow[] = [
    ["bucuresti", "sector 3", "titan", "București", "Sector 3", "Titan", 12],
    ["bucuresti", "sector 3", "", "București", "Sector 3", null, 5],
    ["bucuresti", "", "", "București", null, null, 4],
    ["cluj", "cluj-napoca", "marasti", "Cluj", "Cluj-Napoca", "Mărăști", 7],
  ];

  it("fără nimic: județele, București primul, cu numărul de anunțuri", () => {
    const counties = mobileOwnerPlaces(rows, {});
    expect(counties.map((p) => [p.label, p.count, p.level, p.hasChildren])).toEqual([["București", 21, 1, true], ["Cluj", 7, 1, true]]);
    for (const place of counties) expect(() => OwnerPlace.parse(place)).not.toThrow();
  });

  it("sub un loc: sectorul, apoi cartierul, cu calea întreagă; codul lor filtrează lista", () => {
    const [bucharest] = mobileOwnerPlaces(rows, {});
    const sectors = mobileOwnerPlaces(rows, { parent: bucharest!.token });
    expect(sectors.map((p) => [p.label, p.count])).toEqual([["Sector 3", 17]]);
    const hoods = mobileOwnerPlaces(rows, { parent: sectors[0]!.token });
    expect(hoods).toMatchObject([{ label: "Titan", path: "Titan — Sector 3 — București", count: 12, level: 3, hasChildren: false }]);
    expect(mobileOwnerFilters({ places: [hoods[0]!.token] }).places).toEqual([{ kind: "neighborhood", county: "bucuresti", city: "bucuresti", zone: "sector 3", neighborhood: "titan" }]);
    expect(mobileOwnerPlaces(rows, { parent: hoods[0]!.token })).toEqual([]);
  });

  it("căutarea ignoră diacriticele și majusculele; sub două litere arată județele", () => {
    expect(mobileOwnerPlaces(rows, { q: "MARA" }).map((p) => p.path)).toEqual(["Mărăști — Cluj-Napoca — Cluj"]);
    expect(mobileOwnerPlaces(rows, { q: "m" }).map((p) => p.label)).toEqual(["București", "Cluj"]);
    expect(() => mobileOwnerPlaces(rows, { parent: "stricat" })).toThrow(OwnerFilterProblem);
  });

  it("operația citește arborele site-ului o singură dată", async () => {
    const fake = db({}, { owner_listings_place_tree: rows });
    const { places } = await mobileOwnerPlaceList(fake.client, USER, { q: "titan" });
    expect(places.map((p) => p.label)).toEqual(["Titan"]);
    expect(fake.rpc).toHaveBeenCalledTimes(1);
    expect(fake.rpc.mock.calls[0]?.[0]).toBe("owner_listings_place_tree");
  });
});
