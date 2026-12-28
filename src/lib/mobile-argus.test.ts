// MB2 — operațiile Argus ale aplicației de telefon. Argus simulat, date fictive, fără rețea, AI sau bază de date.
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ active: vi.fn(), call: vi.fn(), connection: vi.fn(), feature: vi.fn(), approach: vi.fn() }));
vi.mock("@/lib/org-access.server", () => ({ assertOrgActive: mocks.active }));
vi.mock("@/lib/argus/connection.server", () => ({ argusCall: mocks.call, loadArgusConnection: mocks.connection }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { admin: true } }));
vi.mock("@/lib/ai/features/features.server", () => ({ isAiFeatureEnabled: mocks.feature }));
vi.mock("@/lib/prospecting/approach-for-user.server", () => ({ ownerApproachForUser: mocks.approach }));

import { ArgusContact, ArgusListingDetail, ArgusPage, ArgusPlaces, ArgusPropertyTypes, ArgusSearchFilters, ArgusStatus, OwnerListingFilters } from "./api-schemas/mobile";
import { argusClientIpFrom } from "./argus/client-ip";
import { ARGUS_QUOTA_MESSAGE, ArgusError } from "./argus/errors";
import { mobileArgusRefusal, mobileArgusSearchInput } from "./mobile-argus";
import { mobileArgusApproach, mobileArgusContact, mobileArgusListing, mobileArgusPlaces, mobileArgusPropertyTypes, mobileArgusSearch, mobileArgusStatus } from "./mobile-argus.server";
import { mobileOwnerFilters } from "./mobile-owner-listings";

const USER = "00000000-0000-4000-8000-000000000009";
const ORG = "00000000-0000-4000-8000-0000000000aa";
const SECRET = "cheie-fictiva-ARGUS-1234";

const property = (over: Record<string, unknown> = {}) => ({
  property_id: "A-1", title: "Apartament fictiv", last_price: "82000", has_image: true, last_source_name: "sursa-test", last_site_link: "https://example.com/anunt/1",
  last_date: "2026-12-20 10:35:43", listed_by_label: "Proprietar", transaction_label: "Vânzare", property_type_label: "Apartament", phone_numbers: ["0700 000 001"],
  details: { rooms: 2, living_area: 54, year_built: 1990, floors_number_text: "3/8", phone: "0700 000 001", orientation_code: "S" },
  location: { city: "Brașov", area: "Tractorul", county: "Brașov", position: { lat: 45.6, lon: 25.6 } },
  description: "Descriere fictivă.", ...over,
});

function db(org: string | null = ORG, admin = false) {
  const from = vi.fn((table: string) => {
    const q: Record<string, unknown> = {};
    for (const op of ["select", "eq"]) q[op] = () => q;
    q["maybeSingle"] = async () => ({ data: table === "profiles" ? { organization_id: org } : null, error: null });
    return q;
  });
  const rpc = vi.fn(async () => ({ data: admin, error: null }));
  return { client: { from, rpc } as never, from, rpc };
}

const refused = (promise: Promise<unknown>) => promise.then(() => null, (problem: { status?: number; message?: string }) => ({ status: problem.status, message: problem.message }));
const request = (headers: Record<string, string> = {}) => new Request("https://example.com/x", { headers });

beforeEach(() => {
  vi.clearAllMocks();
  mocks.active.mockResolvedValue(undefined);
  mocks.feature.mockResolvedValue(true);
  mocks.connection.mockResolvedValue({ organization_id: ORG, api_key_enc: SECRET, api_key_last4: "1234", token_enc: SECRET });
});

describe("accesul", () => {
  it("fără agenție activă refuză cu 403 și nu atinge Argus", async () => {
    mocks.active.mockRejectedValue(new Error("ORG_SUSPENDED: Contul agenției este suspendat."));
    for (const run of [
      () => mobileArgusStatus(db().client, USER),
      () => mobileArgusSearch(db().client, USER, {}),
      () => mobileArgusListing(db().client, USER, "A-1"),
      () => mobileArgusContact(db().client, USER, "A-1"),
      () => mobileArgusPlaces(db().client, USER, { kind: "counties" }),
      () => mobileArgusPropertyTypes(db().client, USER),
      () => mobileArgusApproach(db().client, USER, "A-1"),
    ]) {
      expect(await refused(run())).toEqual({ status: 403, message: "Contul agenției este suspendat." });
    }
    expect(mocks.call).not.toHaveBeenCalled();
    expect(mocks.connection).not.toHaveBeenCalled();
    expect(mocks.approach).not.toHaveBeenCalled();
  });

  it("fără agenție pe profil refuză", async () => {
    expect(await refused(mobileArgusSearch(db(null).client, USER, {}))).toEqual({ status: 403, message: "Agenția nu este configurată." });
    expect(mocks.call).not.toHaveBeenCalled();
  });

  it("cererile merg strict pe agenția apelantului", async () => {
    mocks.call.mockResolvedValue({ properties: [], total: 0 });
    await mobileArgusSearch(db().client, USER, {});
    expect(mocks.call.mock.calls[0]?.[0]).toEqual({ admin: true });
    expect(mocks.call.mock.calls[0]?.[1]).toBe(ORG);
  });
});

describe("starea filei", () => {
  it("agenție conectată, agent obișnuit: fără cheie sau token în răspuns", async () => {
    const out = ArgusStatus.parse(await mobileArgusStatus(db(ORG, false).client, USER));
    expect(out).toEqual({ connected: true, canConnect: false, approachEnabled: true, approachCost: expect.any(Number) });
    expect(JSON.stringify(out)).not.toContain(SECRET);
    expect(JSON.stringify(out)).not.toContain("1234");
    expect(mocks.call).not.toHaveBeenCalled();
  });

  it("agenție neconectată, administrator", async () => {
    mocks.connection.mockResolvedValue(null);
    expect(await mobileArgusStatus(db(ORG, true).client, USER)).toMatchObject({ connected: false, canConnect: true });
  });
});

describe("căutarea", () => {
  it("filtrele ajung la Argus ca pe site, implicit doar proprietari, cu IP-ul agentului", async () => {
    mocks.call.mockResolvedValue({ properties: [property()], total: 41 });
    const input = ArgusSearchFilters.parse({ transaction: "rent", rooms: [3, 2], priceMax: 500, countyId: 8, cityId: 80, areaIds: [1, 2], propertyType: 1 });
    const out = ArgusPage.parse(await mobileArgusSearch(db().client, USER, input, request({ "cf-connecting-ip": "203.0.113.7" })));
    expect(mocks.call.mock.calls[0]?.[2]).toEqual({
      path: "/properties/search",
      body: { page: 1, transaction_type: [2], property_type: [1], rooms: [2, 3], budget: [0, 500], listed_by: [1], counties: [8], cities: [80], areas: [1, 2] },
      clientIp: "203.0.113.7",
      fetchFn: undefined,
    });
    expect(out).toMatchObject({ total: 41, page: 1, hasMore: true });
    expect(out.listings[0]).toEqual({
      id: "A-1", title: "Apartament fictiv", price: 82000, currency: "EUR", rooms: 2, surface: 54, yearBuilt: 1990, floor: "3/8", place: "Tractorul, Brașov, Brașov",
      sourceName: "sursa-test", url: "https://example.com/anunt/1", date: "2026-12-20", listedByLabel: "Proprietar", transactionLabel: "Vânzare", propertyTypeLabel: "Apartament", hasImage: true,
    });
    expect(JSON.stringify(out)).not.toContain("0700");
  });

  it("„Toți” scoate filtrul de proprietar; paginile continuă cât mai sunt rezultate", async () => {
    mocks.call.mockResolvedValue({ properties: [property()], total: 41 });
    const third = await mobileArgusSearch(db().client, USER, { listedBy: "all", page: 3 });
    expect(mocks.call.mock.calls[0]?.[2].body).toEqual({ page: 3 });
    expect(third).toMatchObject({ page: 3, hasMore: false });
    expect(mobileArgusSearchInput({ rooms: [] })).toEqual({ page: 1, listedBy: "owner" });
  });

  it("fără rezultate", async () => {
    mocks.call.mockResolvedValue({ properties: [], total: 0 });
    expect(ArgusPage.parse(await mobileArgusSearch(db().client, USER, {}))).toEqual({ listings: [], total: 0, page: 1, hasMore: false });
  });

  it("un link care nu e adresă web nu ajunge pe telefon", async () => {
    mocks.call.mockResolvedValue({ properties: [property({ last_site_link: "javascript:alert(1)", title: null })], total: 1 });
    const out = await mobileArgusSearch(db().client, USER, {});
    expect(out.listings[0]).toMatchObject({ url: null, title: "Anunț fără titlu" });
  });
});

describe("fișa și contactul", () => {
  it("fișa: poze, detalii cu numele de pe site, hartă; fără telefon și fără cererea de contact", async () => {
    mocks.call.mockImplementation(async (_db: unknown, _org: string, opts: { path: string }) =>
      opts.path === "/properties/images" ? { images: [{ File: "https://example.com/1.jpg", Thumb: "https://example.com/1t.jpg" }, { File: "ftp://example.com/2.jpg" }] } : property(),
    );
    const out = ArgusListingDetail.parse(await mobileArgusListing(db().client, USER, "A-1"));
    expect(mocks.call.mock.calls.map((c) => c[2].path)).toEqual(["/properties/detail", "/properties/images"]);
    expect(out.images).toEqual([{ full: "https://example.com/1.jpg", thumb: "https://example.com/1t.jpg" }]);
    expect(out.details).toEqual([
      { label: "Camere", value: "2" }, { label: "Suprafață utilă (m²)", value: "54" }, { label: "An construcție", value: "1990" }, { label: "Etaj", value: "3/8" },
      { label: "orientation code", value: "S" },
    ]);
    expect(out.mapUrl).toBe("https://www.openstreetmap.org/?mlat=45.6&mlon=25.6#map=16/45.6/25.6");
    expect(out.description).toBe("Descriere fictivă.");
    expect(JSON.stringify(out)).not.toContain("0700");
  });

  it("anunțul care nu mai există răspunde 404", async () => {
    mocks.call.mockResolvedValue({});
    expect(await refused(mobileArgusListing(db().client, USER, "A-9"))).toEqual({ status: 404, message: "Anunțul nu mai este disponibil." });
  });

  it("contactul se cere doar prin operația lui", async () => {
    mocks.call.mockResolvedValue({ phone_numbers: ["0700 000 001", " "] });
    const out = ArgusContact.parse(await mobileArgusContact(db().client, USER, "A-1"));
    expect(out).toEqual({ phones: ["0700 000 001"] });
    expect(mocks.call).toHaveBeenCalledTimes(1);
    expect(mocks.call.mock.calls[0]?.[2]).toMatchObject({ path: "/properties/contact", method: "GET", body: { property_id: "A-1" } });
  });
});

describe("locurile și tipurile", () => {
  it("județe, localitățile unui județ cu căutare, zonele unei localități", async () => {
    mocks.call.mockResolvedValue({ result: [{ id: 8, name: "Brașov" }], next_page: null });
    expect(ArgusPlaces.parse(await mobileArgusPlaces(db().client, USER, { kind: "counties" }))).toEqual({ places: [{ id: 8, name: "Brașov" }], truncated: false });
    await mobileArgusPlaces(db().client, USER, { kind: "cities", countyId: 8, q: "săc" });
    expect(mocks.call.mock.calls[1]?.[2]).toMatchObject({ path: "/tools/localisation/cities", body: { page: 1, counties: [8], query: "săc" } });
    await mobileArgusPlaces(db().client, USER, { kind: "areas", cityId: 80 });
    expect(mocks.call.mock.calls[2]?.[2]).toMatchObject({ path: "/tools/localisation/areas", body: { page: 1, cities: [80] } });
  });

  it("localitățile fără județ și zonele fără localitate sunt refuzate înainte de Argus", async () => {
    expect(await refused(mobileArgusPlaces(db().client, USER, { kind: "cities" }))).toEqual({ status: 400, message: "Alege întâi județul." });
    expect(await refused(mobileArgusPlaces(db().client, USER, { kind: "areas" }))).toEqual({ status: 400, message: "Alege întâi localitatea." });
    expect(mocks.call).not.toHaveBeenCalled();
  });

  it("tipurile de proprietate de nivel superior", async () => {
    mocks.call.mockResolvedValue([{ property_type: 1, property_sub_type: 0, label_utf: "Apartament" }, { property_type: 1, property_sub_type: 2, label_utf: "Garsonieră" }]);
    expect(ArgusPropertyTypes.parse(await mobileArgusPropertyTypes(db().client, USER))).toEqual({ types: [{ id: 1, label: "Apartament" }] });
  });
});

describe("erorile Argus", () => {
  it("agenție neconectată: 409 cu mesajul în română", async () => {
    mocks.call.mockRejectedValue(new ArgusError("config", "Agenția nu are o cheie API Argus salvată. Adaug-o în Setări → Integrări → Argus."));
    expect(await refused(mobileArgusSearch(db().client, USER, {}))).toEqual({ status: 409, message: "Agenția nu are o cheie API Argus salvată. Adaug-o în Setări → Integrări → Argus." });
  });

  it("limită depășită: 429, pentru cota lunară și pentru limita de cereri", async () => {
    mocks.call.mockRejectedValue(new ArgusError("quota", `${ARGUS_QUOTA_MESSAGE}.`, 403));
    expect(await refused(mobileArgusSearch(db().client, USER, {}))).toEqual({ status: 429, message: "Cota lunară Argus a fost depășită." });
    mocks.call.mockRejectedValue(new ArgusError("rate_limit", "Argus a limitat temporar cererile. Încearcă din nou.", 429));
    expect(await refused(mobileArgusContact(db().client, USER, "A-1"))).toEqual({ status: 429, message: "Argus a limitat temporar cererile. Încearcă din nou." });
  });

  it("refuzul Argus nu poartă codul HTTP, iar o eroare necunoscută nu devine mesaj", async () => {
    expect(mobileArgusRefusal(new ArgusError("rejected", "Argus a respins cererea (HTTP 500).", 500))).toEqual({ status: 424, message: "Argus a respins cererea. Încearcă din nou." });
    expect(mobileArgusRefusal(new ArgusError("network", "Argus nu a putut fi contactat. Încearcă din nou."))).toEqual({ status: 424, message: "Argus nu a putut fi contactat. Încearcă din nou." });
    expect(mobileArgusRefusal(new Error(`token ${SECRET}`))).toBeNull();
    mocks.call.mockRejectedValue(new Error(`token ${SECRET}`));
    const problem = await mobileArgusSearch(db().client, USER, {}).catch((e: unknown) => e);
    // Fără stare: ruta răspunde „Internal error”, iar textul nu ajunge la telefon.
    expect((problem as { status?: number }).status).toBeUndefined();
  });
});

describe("mesajul de abordare", () => {
  it("cheamă funcția site-ului pentru Argus și întoarce doar textul", async () => {
    mocks.approach.mockResolvedValue({ ok: true, text: "Bună ziua!" });
    const client = db().client;
    expect(await mobileArgusApproach(client, USER, "A-1")).toEqual({ text: "Bună ziua!" });
    expect(mocks.approach).toHaveBeenCalledWith(client, USER, "A-1", "argus");
  });

  it("refuzul (AI oprit, credite) ajunge la agent cu mesajul lui", async () => {
    mocks.approach.mockResolvedValue({ ok: false, message: "Funcția AI este dezactivată." });
    expect(await refused(mobileArgusApproach(db().client, USER, "A-1"))).toEqual({ status: 400, message: "Funcția AI este dezactivată." });
  });
});

describe("IP-ul agentului", () => {
  it("doar IPv4 valid, din antetele cererii", () => {
    const from = (headers: Record<string, string>) => argusClientIpFrom((name) => headers[name]);
    expect(from({ "x-forwarded-for": "198.51.100.4, 10.0.0.1" })).toBe("198.51.100.4");
    expect(from({ "cf-connecting-ip": "2001:db8::1" })).toBeNull();
    expect(from({})).toBeNull();
  });
});

describe("căutarea după ID în MAP Habitoo", () => {
  it("ID-ul trece prin validarea paginii web", () => {
    expect(mobileOwnerFilters(OwnerListingFilters.parse({ externalId: " 12345 " }))).toMatchObject({ externalId: " 12345 " });
    expect(OwnerListingFilters.safeParse({ externalId: "x".repeat(201) }).success).toBe(false);
  });
});
