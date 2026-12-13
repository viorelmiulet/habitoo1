import { describe, expect, it, vi } from "vitest";

vi.mock("../republish.server", () => ({ loadRepublishCandidates: vi.fn() }));

import type { PortalOffer } from "../imobiliare/offer-links";
import { HouseraError, type HouseraRequest } from "./client.server";
import { enqueueHouseraUnitLinks } from "./complex.server";
import { mapPropertyToHousera, type HouseraMapContext, type HouseraMapperProperty } from "./mapper";
import { HOUSERA_COMPLEX_NOT_FOUND, HOUSERA_COMPLEX_NOT_LINKABLE, houseraUnitLinkError, publishHousera } from "./publish";
import type { HouseraSchema } from "./schema";
import { houseraUnitLinkedLabel } from "./status-view";
import { HOUSERA_UNIT_REF_MAX, houseraLinkableComplexCode, houseraLinkedComplex, houseraUnitRef } from "./unit-link";
import { loadRepublishCandidates } from "../republish.server";

const TYPES = ["apartment"];
const schema: HouseraSchema = {
  version: "v1", currencies: ["EUR"],
  types: [{ code: "apartment", transactions: ["sale", "rent"], subtypes: [{ code: "standard" }] }],
  fields: Object.fromEntries(["title", "description", "content_locale", "latitude", "longitude", "city", "street", "county", "country", "price", "price_currency", "rooms"].map((f) => [f, { type: "text", types: TYPES }])),
  features: [], retired: [], withdrawn: [],
};
const ID = "11111111-2222-4333-8444-555555555555";
const DEV = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
const CODE = "HEWPUTA8";
const ENV = "production" as const;

function unit(over: Partial<HouseraMapperProperty> = {}): HouseraMapperProperty {
  return {
    id: ID, property_type: "apartment", category: null, for_sale: true, for_rent: false,
    title: "Apartament fictiv cu două camere", description: "Apartament fictiv, luminos, cu două camere și balcon, aproape de parc.",
    lat: 47.17, lng: 27.57, location_precise: true, city: "Iași", county: "Iași", district: "Copou", street: "Strada Fictivă", street_number: "1",
    price: 90000, currency: "EUR", sale_price: 90000, sale_currency: "EUR", rooms: 2, build_year: 2020, construction_stage: "Finalizată",
    development_id: DEV, reference: "HB-1642", address_building: "B1", address_staircase: "2", address_apartment: "14", ...over,
  } as HouseraMapperProperty;
}
const map = (p: HouseraMapperProperty, ctx: Partial<HouseraMapContext> = {}) => mapPropertyToHousera(p, schema, { agentEmail: "agent@example.test", ...ctx });
const payloadOf = (p: HouseraMapperProperty, ctx: Partial<HouseraMapContext> = {}) => map(p, ctx).listings[0]!.payload;

describe("unit_ref", () => {
  it("clădire, scară și apartament când există", () => {
    expect(houseraUnitRef(unit())).toBe("B1-SC2-AP14");
    expect(houseraUnitRef(unit({ address_building: "Bloc B1", address_staircase: "Sc. A", address_apartment: "ap. 7" }))).toBe("B1-SCA-AP7");
    expect(houseraUnitRef(unit({ address_building: null, address_staircase: null }))).toBe("AP14");
  });

  it("fără apartament folosește referința proprietății", () => {
    expect(houseraUnitRef(unit({ address_apartment: null }))).toBe("HB-1642");
    expect(houseraUnitRef(unit({ address_building: null, address_staircase: null, address_apartment: " " }))).toBe("HB-1642");
    expect(houseraUnitRef(unit({ address_apartment: null, reference: null }))).toBe(ID.toUpperCase());
  });

  it("peste 64 de caractere se trunchiază valid, doar cu litere mari, cifre și cratimă", () => {
    const long = houseraUnitRef(unit({ address_building: "Corp Șțăîâ nord-vest / turnul al doilea, intrarea dinspre parc și grădină", address_apartment: "14" }));
    expect(long.length).toBeLessThanOrEqual(HOUSERA_UNIT_REF_MAX);
    expect(long).toMatch(/^[A-Z0-9]+(?:-[A-Z0-9]+)*$/);
    expect(long.startsWith("STAIA-NORD-VEST")).toBe(true);
    const byRef = houseraUnitRef(unit({ address_apartment: null, reference: `ref ${"x".repeat(80)}-` }));
    expect(byRef).toHaveLength(HOUSERA_UNIT_REF_MAX);
    expect(byRef).toMatch(/^[A-Z0-9]+(?:-[A-Z0-9]+)*$/);
  });
});

describe("codul ansamblului de care se leagă unitatea", () => {
  it("doar cu publicare în mediul activ, cu cod și neretrasă", () => {
    expect(houseraLinkableComplexCode({ external_uuid: CODE, portal_env: ENV, status: "published" }, ENV)).toBe(CODE);
    expect(houseraLinkableComplexCode({ external_uuid: CODE, portal_env: ENV, status: "pending" }, ENV)).toBe(CODE);
    expect(houseraLinkableComplexCode({ external_uuid: CODE, portal_env: ENV, status: "error" }, ENV)).toBe(CODE);
    expect(houseraLinkableComplexCode({ external_uuid: null, portal_env: ENV, status: "error" }, ENV)).toBeNull();
    expect(houseraLinkableComplexCode({ external_uuid: CODE, portal_env: "staging", status: "published" }, ENV)).toBeNull();
    expect(houseraLinkableComplexCode({ external_uuid: CODE, portal_env: ENV, status: "withdrawn" }, ENV)).toBeNull();
    expect(houseraLinkableComplexCode(null, ENV)).toBeNull();
  });
});

describe("maparea unității", () => {
  it("unitate în ansamblu publicat: complex și unit_ref din clădire/scară/apartament", () => {
    const payload = payloadOf(unit(), { complexCode: CODE });
    expect(payload["complex"]).toBe(CODE);
    expect(payload["unit_ref"]).toBe("B1-SC2-AP14");
    expect(map(unit(), { complexCode: CODE }).errors).toEqual(map(unit()).errors); // legarea nu adaugă erori
  });

  it("fără clădire/scară/apartament: unit_ref din referință", () => {
    expect(payloadOf(unit({ address_building: null, address_staircase: null, address_apartment: null }), { complexCode: CODE })["unit_ref"]).toBe("HB-1642");
  });

  it("vânzare și închiriere primesc aceeași legătură", () => {
    const both = map(unit({ for_rent: true, rent_price: 500, rent_currency: "EUR" }), { complexCode: CODE });
    expect(both.listings.map((l) => [l.transaction, l.payload["complex"], l.payload["unit_ref"]])).toEqual([["sale", CODE, "B1-SC2-AP14"], ["rent", CODE, "B1-SC2-AP14"]]);
  });

  it("proprietate fără ansamblu: fără complex și fără unit_ref, chiar dacă ar exista un cod", () => {
    for (const payload of [payloadOf(unit({ development_id: null })), payloadOf(unit({ development_id: null }), { complexCode: CODE })]) {
      expect(payload).not.toHaveProperty("complex");
      expect(payload).not.toHaveProperty("unit_ref");
    }
  });

  it("ansamblu fără cod sau în alt mediu: fără complex", () => {
    for (const row of [{ external_uuid: null, portal_env: ENV, status: "error" }, { external_uuid: CODE, portal_env: "staging", status: "published" }]) {
      const payload = payloadOf(unit(), { complexCode: houseraLinkableComplexCode(row, ENV) });
      expect(payload).not.toHaveProperty("complex");
      expect(payload).not.toHaveProperty("unit_ref");
    }
  });

  it("unitate legată anterior și scoasă din ansamblu: complex null", () => {
    const payload = payloadOf(unit({ development_id: null }), { linkedComplex: { sale: CODE } });
    expect(payload).toHaveProperty("complex", null);
    expect(payload).not.toHaveProperty("unit_ref");
  });

  it("unitate legată anterior, ansamblu retras de pe Housera: complex null", () => {
    const complexCode = houseraLinkableComplexCode({ external_uuid: CODE, portal_env: ENV, status: "withdrawn" }, ENV);
    expect(payloadOf(unit(), { complexCode, linkedComplex: { sale: CODE } })).toHaveProperty("complex", null);
  });

  it("dezlegarea se cere doar pe tranzacția trimisă legată", () => {
    const both = map(unit({ development_id: null, for_rent: true, rent_price: 500, rent_currency: "EUR" }), { linkedComplex: { rent: CODE } });
    expect(both.listings[0]!.payload).not.toHaveProperty("complex");
    expect(both.listings[1]!.payload).toHaveProperty("complex", null);
  });

  it("legătura trimisă se citește doar din ofertele mediului activ", () => {
    const offers: PortalOffer[] = [
      { transaction: "sale", reference: `${ID}-sale`, id: "S1", url: "", env: "production", complex: CODE },
      { transaction: "rent", reference: `${ID}-rent`, id: "R1", url: "", env: "staging", complex: "ALTCOD" },
    ];
    expect(houseraLinkedComplex(offers, ENV)).toEqual({ sale: CODE });
  });
});

type Call = { path: string; method: string; body: Record<string, unknown> | undefined; headers?: Record<string, string> };
function fakeClient(reply: (c: Call) => { status?: number; data?: unknown } | Error = () => ({ data: { data: { code: "U1", status: "active", etag: 'W/"2"', url: "https://housera.ro/anunt/U1" } } })) {
  const calls: Call[] = [];
  return { calls, requestMeta: vi.fn(async (path: string, req: HouseraRequest = {}) => {
    const call: Call = { path, method: req.method ?? "GET", body: req.body as Record<string, unknown> | undefined, headers: req.headers };
    calls.push(call);
    const r = reply(call);
    if (r instanceof Error) throw r;
    return { status: r.status ?? 200, headers: new Headers(), data: (r.data ?? null) as never };
  }) };
}
const send = (ctx: Partial<HouseraMapContext>, stored: PortalOffer[], client: ReturnType<typeof fakeClient>, p = unit()) =>
  publishHousera({ drafts: map(p, ctx).listings, stored, photoUrls: [], client, env: ENV });
const storedOffer = (over: Partial<PortalOffer> = {}): PortalOffer => ({ transaction: "sale", reference: `${ID}-sale`, id: "U1", url: "https://housera.ro/anunt/U1", etag: 'W/"1"', status: "active", env: ENV, ...over });

describe("trimiterea legăturii", () => {
  it("codul trimis rămâne salvat pe ofertă", async () => {
    const client = fakeClient();
    const r = await send({ complexCode: CODE }, [storedOffer()], client);
    expect(client.calls[0]!.body).toMatchObject({ complex: CODE, unit_ref: "B1-SC2-AP14" });
    expect(r.offers[0]!.complex).toBe(CODE);
  });

  it("dezlegarea trimite complex null și șterge codul de pe ofertă", async () => {
    const client = fakeClient();
    const r = await send({ linkedComplex: { sale: CODE } }, [storedOffer({ complex: CODE })], client, unit({ development_id: null }));
    expect(client.calls[0]!.body).toHaveProperty("complex", null);
    expect(r.offers[0]).not.toHaveProperty("complex");
  });

  it("fără ansamblu și fără legătură anterioară nu se trimite complex deloc", async () => {
    const client = fakeClient();
    const r = await send({}, [storedOffer()], client, unit({ development_id: null }));
    expect(client.calls[0]!.body).not.toHaveProperty("complex");
    expect(r.offers[0]).not.toHaveProperty("complex");
  });
});

describe("refuzurile legării", () => {
  const refusal = (code: string) => new HouseraError("validation", `Housera a refuzat anunțul.\nAnunț: ${code}`, 422, "validation", [code], ["complex"]);

  it.each([
    ["unit_ref_taken", "Această unitate (B1-SC2-AP14) e deja publicată în ansamblu pe Housera."],
    ["complex_not_linkable", "Ansamblul de pe Housera aparține altei firme; unitatea nu poate fi legată."],
    ["complex_not_found", "Ansamblul nu mai este vizibil pe Housera; republică ansamblul."],
  ])("%s", async (code, message) => {
    const error = await send({ complexCode: CODE }, [storedOffer()], fakeClient(() => refusal(code))).catch((e) => e);
    expect(error).toBeInstanceOf(HouseraError);
    expect(error.message).toBe(message);
    expect(error.status).toBe(422);
    expect(error.codes).toEqual([code]);
  });

  it("recunoaște codul și când vine ca eroare principală", () => {
    expect(houseraUnitLinkError(new HouseraError("refused", "x", 409, "complex_not_found"), null)?.message).toBe(HOUSERA_COMPLEX_NOT_FOUND);
    expect(houseraUnitLinkError(new HouseraError("refused", "x", 403, "complex_not_linkable"), null)?.message).toBe(HOUSERA_COMPLEX_NOT_LINKABLE);
  });

  it("complex_link_from_import și celelalte erori păstrează mesajul existent", async () => {
    const original = refusal("complex_link_from_import");
    expect(await send({ complexCode: CODE }, [storedOffer()], fakeClient(() => original)).catch((e) => e)).toBe(original);
    expect(houseraUnitLinkError(new Error("altceva"), "B1")).toBeNull();
  });

  it("eticheta de pe card numește ansamblul", () => {
    expect(houseraUnitLinkedLabel("Renew Residence fictiv")).toBe("Legat de ansamblul Renew Residence fictiv pe Housera");
  });
});

describe("coada de actualizare a unităților", () => {
  it("intră doar unitățile ansamblului deja publicate pe Housera în mediul activ", async () => {
    const tables: Record<string, Record<string, unknown>[]> = {
      properties: [{ id: "u-live" }, { id: "u-staging" }, { id: "u-none" }, { id: "u-not-candidate" }],
      portal_listings: [
        { property_id: "u-live", portal_offers: [{ transaction: "sale", reference: "u-live-sale", id: "A1", url: "", env: "production" }] },
        { property_id: "u-staging", portal_offers: [{ transaction: "sale", reference: "u-staging-sale", id: "A2", url: "", env: "staging" }] },
        { property_id: "u-not-candidate", portal_offers: [{ transaction: "sale", reference: "u-x-sale", id: "A3", url: "", env: "production" }] },
      ],
    };
    const rpc = vi.fn(async () => ({ error: null }));
    const from = (table: string) => {
      const api: Record<string, unknown> = {};
      for (const m of ["select", "eq", "is", "in", "order"]) api[m] = () => api;
      api["range"] = async (start: number) => ({ data: start === 0 ? tables[table] : [], error: null });
      api["then"] = (ok: (v: unknown) => unknown) => Promise.resolve({ data: tables[table], error: null }).then(ok);
      return api;
    };
    vi.mocked(loadRepublishCandidates).mockResolvedValue({
      queued: [{ propertyId: "u-live", portalId: "housera" }, { propertyId: "u-live", portalId: "homezz" }, { propertyId: "other", portalId: "housera" }],
      autoPull: [], retry: [],
    } as never);
    const queued = await enqueueHouseraUnitLinks({ from, rpc }, { HOUSERA_ENV: "production" }, { organizationId: "org-1", developmentId: DEV, actorId: "agent-1" });
    expect(queued).toBe(1);
    expect(loadRepublishCandidates).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ organizationId: "org-1", portalFilter: ["housera"], scope: "all" }));
    expect(rpc).toHaveBeenCalledTimes(1);
    const [name, args] = rpc.mock.calls[0] as unknown as [string, { _org: string; _actor: string; _superadmin: boolean; _pairs: { property_id: string; portal_key: string }[] }];
    expect(name).toBe("start_portal_contact_updates");
    expect(args).toMatchObject({ _org: "org-1", _actor: "agent-1", _superadmin: false });
    expect(args._pairs.map((p) => [p.property_id, p.portal_key])).toEqual([["u-live", "housera"]]);
  });
});
