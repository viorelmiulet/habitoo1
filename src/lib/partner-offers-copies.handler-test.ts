/**
 * CO3 — copiile din ansambluri nu sunt oferte în Colaborare. Funcțiile reale rulează peste o bază de date în
 * memorie care evaluează filtrele primite (eq, in, is, or, range, numărătoare), deci testul pică dacă filtrul lipsește.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown>;
const store = vi.hoisted(() => ({ tables: {} as Record<string, Record<string, unknown>[]> }));

vi.mock("@tanstack/react-start", () => ({ createServerFn: () => { const fn = { middleware: () => fn, inputValidator: () => fn, handler: (handler: unknown) => handler }; return fn; } }));
vi.mock("@/lib/org-access", () => ({ requireActiveOrgAuth: {} }));
vi.mock("@/integrations/supabase/client.server", () => {
  const condition = (text: string) => {
    const [column, op, ...rest] = text.split(".");
    const value = rest.join(".");
    if (op === "is" && value === "null") return (r: Row) => r[column!] === null || r[column!] === undefined;
    if (op === "eq") return (r: Row) => String(r[column!]) === value;
    if (op === "ilike") return (r: Row) => String(r[column!] ?? "").toLowerCase().includes(value.replaceAll("%", "").toLowerCase());
    throw new Error(`filtru necunoscut în test: ${text}`);
  };
  const from = (table: string) => {
    const filters: ((r: Row) => boolean)[] = [];
    let window: [number, number] | null = null;
    let single = false;
    let inserted: Row[] | null = null;
    const run = () => {
      if (inserted) return { data: single ? inserted[0] : inserted, error: null, count: inserted.length };
      const all = (store.tables[table] ?? []).filter((r) => filters.every((f) => f(r)));
      const page = window ? all.slice(window[0], window[1] + 1) : all;
      return { data: single ? (page[0] ?? null) : page, error: null, count: all.length };
    };
    const chain: Record<string, unknown> = {
      then: (resolve: (value: unknown) => unknown, reject: (e: unknown) => unknown) => Promise.resolve().then(run).then(resolve, reject),
      select: () => chain, order: () => chain,
      limit: (n: number) => { window = [0, n - 1]; return chain; },
      range: (a: number, b: number) => { window = [a, b]; return chain; },
      eq: (c: string, v: unknown) => { filters.push((r) => r[c] === v); return chain; },
      neq: (c: string, v: unknown) => { filters.push((r) => r[c] !== v); return chain; },
      in: (c: string, v: unknown[]) => { filters.push((r) => v.includes(r[c])); return chain; },
      is: (c: string, v: null) => { filters.push((r) => (r[c] ?? null) === v); return chain; },
      gte: (c: string, v: number) => { filters.push((r) => Number(r[c]) >= v); return chain; },
      lte: (c: string, v: number) => { filters.push((r) => Number(r[c]) <= v); return chain; },
      or: (text: string) => { const any = text.split(",").map(condition); filters.push((r) => any.some((f) => f(r))); return chain; },
      maybeSingle: () => { single = true; return chain; },
      single: () => { single = true; return chain; },
      insert: (value: Row | Row[]) => {
        inserted = (Array.isArray(value) ? value : [value]).map((r, i) => ({ id: `${table}-new-${(store.tables[table] ?? []).length + i}`, ...r }));
        (store.tables[table] ??= []).push(...inserted);
        return chain;
      },
    };
    return chain;
  };
  return { supabaseAdmin: { from, rpc: () => from("properties"), storage: { from: () => ({ createSignedUrls: async () => ({ data: [] }) }) } } };
});

import { createCollaborationProposal, getCollaborationFacets, getCollaborationOffer, getCollaborationProposal, listCollaborationOffers, listCollaborationProposals } from "./collaboration.functions";
import { COLLABORATION_COPY_EXCLUSION, isDevelopmentCopy } from "./partner-offers";
import { legacyPlaceChoices } from "./search-places";

const MINE = "00000000-0000-4000-8000-000000000001", OWNER = "00000000-0000-4000-8000-000000000002";
const ORIGINAL = "00000000-0000-4000-8000-000000000100", COPY = "00000000-0000-4000-8000-000000000101";
const COPY_2 = "00000000-0000-4000-8000-000000000102", CLONE = "00000000-0000-4000-8000-000000000103";
const DEVELOPMENT = "00000000-0000-4000-8000-000000000700";
const property = (id: string, over: Row = {}): Row => ({
  id, organization_id: OWNER, reference: `HB-${id.slice(-3)}`, title: "Apartament Floreasca", description: null, property_type: "apartment",
  transaction_kind: "sale", status: "active", price: 100000, currency: "EUR", for_sale: true, for_rent: false, rooms: 2, surface: 50,
  city: "București", county: "București", district: "Floreasca", features: [], utilities: [], collaboration: true, collab_commission_percent: 2,
  collab_terms: null, deleted_at: null, assigned_to: "owner-agent", development_id: null, cloned_from_property_id: null, updated_at: "2026-12-10T00:00:00Z",
  // CD1: câmpul calculat din baza de date; `false` = oferta este reprezentată de alta din grupul ei.
  collaboration_visible: true, ...over,
});

type Handler<I, O> = (input: { context: { userId: string }; data: I }) => Promise<O>;
const as = <I, O>(fn: unknown) => fn as Handler<I, O>;
const me = { userId: "me" }, owner = { userId: "owner-agent" };
const list = as<Row, { offers: { id: string }[]; total: number }>(listCollaborationOffers);
const detail = as<{ id: string }, { id: string } | null>(getCollaborationOffer);
const facets = as<undefined, { cities: string[]; types: string[]; agencies: { id: string }[]; places: unknown[] }>(getCollaborationFacets);
const propose = as<Row, { id: string }>(createCollaborationProposal);
const proposals = as<undefined, { outgoing: { id: string; propertyId: string; propertyTitle: string }[]; incoming: { id: string; propertyId: string }[] }>(listCollaborationProposals);
const thread = as<{ id: string }, { id: string; propertyId: string; propertyTitle: string }>(getCollaborationProposal);

beforeEach(() => {
  store.tables = {
    profiles: [{ id: "me", organization_id: MINE, full_name: "Eu" }, { id: "owner-agent", organization_id: OWNER, full_name: "Ana" }],
    organizations: [
      { id: MINE, name: "Agenția mea", city: null, status: "active", archived_at: null, collaboration_enabled: true, logo_path: null },
      { id: OWNER, name: "Agenția Proprietară", city: null, status: "active", archived_at: null, collaboration_enabled: true, logo_path: null },
    ],
    properties: [
      property(ORIGINAL),
      // Copii din ansamblu: păstrează bifa de colaborare a originalului; una e în alt oraș și de alt tip.
      property(COPY, { development_id: DEVELOPMENT, cloned_from_property_id: ORIGINAL }),
      property(COPY_2, { development_id: DEVELOPMENT, cloned_from_property_id: ORIGINAL, city: "Cluj-Napoca", county: "Cluj", district: "Zorilor", property_type: "house" }),
      // Clonă obișnuită, fără ansamblu: rămâne ofertă.
      property(CLONE, { cloned_from_property_id: ORIGINAL }),
    ],
    collaboration_proposals: [{ id: "proposal-on-copy", property_id: COPY, owner_organization_id: OWNER, requester_organization_id: MINE, requester_user_id: "me",
      client_label: "Client vechi", message: null, status: "sent", contact_id: null, lead_id: null, created_at: "2026-12-01T00:00:00Z", updated_at: "2026-12-01T00:00:00Z" }],
  };
});

describe("CD1: o singură ofertă din fiecare grup de duplicate", () => {
  const DUPLICATE = "00000000-0000-4000-8000-000000000150";
  beforeEach(() => {
    store.tables["properties"]!.push(property(DUPLICATE, { city: "Brașov", county: "Brașov", district: "Tractorul", property_type: "studio", collaboration_visible: false }));
    store.tables["collaboration_proposals"]!.push({ id: "proposal-on-duplicate", property_id: DUPLICATE, owner_organization_id: OWNER, requester_organization_id: MINE, requester_user_id: "me",
      contact_id: null, lead_id: null, client_label: "Client vechi", message: null, status: "accepted", created_at: "2026-12-01T00:00:00Z", updated_at: "2026-12-01T00:00:00Z" });
  });

  it("duplicatul nu apare în listă și nu este numărat, cu sau fără filtre", async () => {
    const all = await list({ context: me, data: {} });
    expect(all.offers.map((o) => o.id)).not.toContain(DUPLICATE);
    expect(all.total).toBe(2);
    expect((await list({ context: me, data: { q: "Floreasca", agencyId: OWNER } })).offers.map((o) => o.id)).not.toContain(DUPLICATE);
    expect((await list({ context: me, data: { places: legacyPlaceChoices("Brașov", "Brașov") } })).offers.map((o) => o.id)).not.toContain(DUPLICATE);
  });

  it("filtrele nu oferă orașe sau tipuri care există doar prin duplicate", async () => {
    const result = await facets({ context: me, data: undefined });
    expect(result.cities).toEqual(["București"]);
    expect(result.types).toEqual(["apartment"]);
  });

  it("linkul existent către o ofertă ascunsă se deschide în continuare", async () => {
    expect((await detail({ context: me, data: { id: DUPLICATE } }))?.id).toBe(DUPLICATE);
  });

  it("propunerea existentă pe o ofertă ascunsă rămâne vizibilă și conversația ei se deschide", async () => {
    const mine = await proposals({ context: me, data: undefined });
    expect(mine.outgoing.map((p) => p.id)).toContain("proposal-on-duplicate");
    expect((await thread({ context: me, data: { id: "proposal-on-duplicate" } })).propertyId).toBe(DUPLICATE);
  });
});

describe("CO3: copiile din ansambluri nu sunt oferte în Colaborare", () => {
  it("regula: copie = are și ansamblu, și anunț original", () => {
    expect(isDevelopmentCopy({ development_id: DEVELOPMENT, cloned_from_property_id: ORIGINAL })).toBe(true);
    expect(isDevelopmentCopy({ development_id: DEVELOPMENT, cloned_from_property_id: null })).toBe(false);
    expect(isDevelopmentCopy({ development_id: null, cloned_from_property_id: ORIGINAL })).toBe(false);
    expect(COLLABORATION_COPY_EXCLUSION).toBe("development_id.is.null,cloned_from_property_id.is.null");
  });

  it("copia cu bifa de colaborare nu apare în listă și nu e numărată; originalul apare", async () => {
    const result = await list({ context: me, data: {} });
    expect(result.offers.map((o) => o.id).sort()).toEqual([ORIGINAL, CLONE].sort());
    expect(result.total).toBe(2);
    // La fel cu filtre: căutare, agenție și locuri alese.
    expect((await list({ context: me, data: { q: "Floreasca", agencyId: OWNER } })).total).toBe(2);
    const byPlace = await list({ context: me, data: { places: legacyPlaceChoices("Cluj", "Cluj-Napoca") } });
    expect(byPlace.offers.map((o) => o.id)).not.toContain(COPY_2);
    expect(byPlace.offers.map((o) => o.id)).not.toContain(COPY);
  });

  it("filtrele nu oferă orașe, tipuri sau agenții care există doar prin copii", async () => {
    const result = await facets({ context: me, data: undefined });
    expect(result.cities).toEqual(["București"]);
    expect(result.types).toEqual(["apartment"]);
    store.tables["properties"] = store.tables["properties"]!.filter((p) => p["id"] === COPY || p["id"] === COPY_2);
    expect(await facets({ context: me, data: undefined })).toMatchObject({ cities: [], types: [], agencies: [], places: [] });
  });

  it("detaliul unei copii răspunde ca la o ofertă indisponibilă; al originalului se deschide", async () => {
    expect(await detail({ context: me, data: { id: COPY } })).toBeNull();
    expect((await detail({ context: me, data: { id: ORIGINAL } }))?.id).toBe(ORIGINAL);
  });

  it("propunerea nouă pe o copie e refuzată cu mesajul existent; pe original merge", async () => {
    await expect(propose({ context: me, data: { propertyId: COPY, clientLabel: "Client nou" } })).rejects.toThrow("Proprietatea nu este disponibilă pentru colaborare.");
    expect(store.tables["collaboration_proposals"]).toHaveLength(1);
    const created = await propose({ context: me, data: { propertyId: ORIGINAL, clientLabel: "Client nou" } });
    expect(store.tables["collaboration_proposals"]!.find((p) => p["id"] === created.id)).toMatchObject({ property_id: ORIGINAL, requester_organization_id: MINE });
  });

  it("o propunere existentă pe o copie rămâne vizibilă ambelor părți, cu firul ei", async () => {
    const mine = await proposals({ context: me, data: undefined });
    expect(mine.outgoing).toMatchObject([{ id: "proposal-on-copy", propertyId: COPY, propertyTitle: "Apartament Floreasca" }]);
    const theirs = await proposals({ context: owner, data: undefined });
    expect(theirs.incoming.map((p) => p.id)).toEqual(["proposal-on-copy"]);
    expect(await thread({ context: me, data: { id: "proposal-on-copy" } })).toMatchObject({ propertyId: COPY, propertyTitle: "Apartament Floreasca" });
    expect(await thread({ context: owner, data: { id: "proposal-on-copy" } })).toMatchObject({ propertyId: COPY });
  });
});
