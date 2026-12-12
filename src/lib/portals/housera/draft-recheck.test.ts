import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { recheckHouseraDrafts, runHouseraAvailabilityCron, runHouseraEventsCron } from "./cron.server";
import { HouseraError } from "./client.server";
import type { HouseraClientLike } from "./publish";
import { parsePortalOffers, type PortalOffer } from "../imobiliare/offer-links";
import { HOUSERA_DRAFT_SENTENCE, HOUSERA_DRAFT_SENTENCES, HOUSERA_PENDING_SENTENCE, houseraDraftReason, houseraPendingView } from "./status-view";

const ORG = "org-1";
const NOW = "2026-12-12T16:00:00.000Z";

type Rec = Record<string, unknown>;
type Filter = { key: string; value: unknown; kind: string };

/** `a @> b` pe jsonb, cât folosește interogarea ciornelor. */
function jsonContains(a: unknown, b: unknown): boolean {
  if (Array.isArray(b)) return Array.isArray(a) && b.every((x) => a.some((y) => jsonContains(y, x)));
  if (b && typeof b === "object") return !!a && typeof a === "object" && Object.entries(b).every(([k, v]) => jsonContains((a as Rec)[k], v));
  return a === b;
}

/** Bază simulată: filtrele se aplică efectiv, iar citirile întorc copii, ca o bază reală. */
function fakeDb(rows: Record<string, Rec[]>) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const admin: any = {
    from(table: string) {
      const filters: Filter[] = [];
      let op: "select" | "insert" | "update" = "select";
      let payload: Rec = {};
      const q: Rec = {};
      const match = (cell: unknown, f: Filter): boolean => {
        if (f.kind === "eq" || f.kind === "is") return cell === f.value;
        if (f.kind === "in") return Array.isArray(f.value) && f.value.includes(cell);
        if (f.kind === "not:is") return cell !== f.value;
        if (f.kind === "contains") return jsonContains(cell, JSON.parse(f.value as string));
        return true;
      };
      const run = (): Rec[] => {
        const list = (rows[table] ??= []);
        if (op === "insert") { list.push(structuredClone(payload)); return []; }
        if (op === "update") {
          for (const r of list) if (filters.every((f) => match(r[f.key], f))) Object.assign(r, structuredClone(payload));
          return [];
        }
        return structuredClone(list.filter((r) => filters.every((f) => match(r[f.key], f))));
      };
      const add = (kind: string) => (key: string, value: unknown) => { filters.push({ key, value, kind }); return q; };
      Object.assign(q, {
        select: () => q, limit: () => q, order: () => q,
        eq: add("eq"), in: add("in"), is: add("is"), contains: add("contains"),
        not: (key: string, op2: string, value: unknown) => { filters.push({ key, value, kind: `not:${op2}` }); return q; },
        range: (from: number, to: number) => Promise.resolve({ data: run().slice(from, to + 1), error: null }),
        insert: (row: Rec) => { op = "insert"; payload = row; return q; },
        update: (p: Rec) => { op = "update"; payload = p; return q; },
        maybeSingle: () => Promise.resolve({ data: run()[0] ?? null, error: null }),
        single: () => Promise.resolve({ data: run()[0] ?? null, error: null }),
        then: (res: (v: unknown) => unknown) => res({ data: run(), error: null }),
      });
      return q;
    },
  };
  return admin;
}

type Reply = { status?: string; etag?: string; moderation?: unknown } | Error;

/** Client fals: înregistrează metoda și calea fiecărei cereri către Housera. */
function fakeClient(replies: Record<string, Reply | Reply[]>, list: Rec[] = []) {
  const calls: string[] = [];
  const queries: Array<Record<string, string | number> | undefined> = [];
  const client = {
    requestMeta: async (path: string, req?: { method?: string; query?: Record<string, string | number> }) => {
      calls.push(`${req?.method ?? "GET"} ${path}`);
      queries.push(req?.query);
      if (path === "events") return { status: 200, headers: new Headers(), data: { data: [], meta: {} } };
      if (path === "account/listings") return { status: 200, headers: new Headers(), data: { data: list, meta: { next_cursor: null } } };
      const code = decodeURIComponent(path.replace("account/listings/", ""));
      const entry = replies[code];
      const reply = Array.isArray(entry) ? entry.shift() : entry;
      if (reply === undefined) throw new HouseraError("temporary", `fără răspuns pentru ${path}`, 500);
      if (reply instanceof Error) throw reply;
      return { status: 200, headers: new Headers(), data: { data: reply } };
    },
  } as unknown as HouseraClientLike;
  return { calls, queries, client };
}

const draft = (code: string, extra: Partial<PortalOffer> = {}): PortalOffer =>
  ({ transaction: "sale", reference: `HB-${code}-sale`, id: code, url: "", status: "draft", etag: `"v1"`, photos_hash: "hash", ...extra });

const listing = (id: string, offers: PortalOffer[], status = "pending"): Rec =>
  ({ id, organization_id: ORG, portal: "housera", property_id: `p-${id}`, status, portal_offers: offers, last_sync_at: null });

const dbWith = (listings: Rec[]) => ({
  portal_connections: [{ id: "c1", organization_id: ORG, portal: "housera", status: "connected", portal_credentials_encrypted: "enc", settings: {} }],
  portal_listings: listings,
  portal_publications: [] as Rec[],
  properties: [] as Rec[],
  portal_operation_logs: [] as Rec[],
});

const offersOf = (rows: { portal_listings: Rec[] }, id: string) => parsePortalOffers(rows.portal_listings.find((r) => r["id"] === id)!["portal_offers"]);
const label = (offers: PortalOffer[]) => houseraPendingView("housera", "syncing", Boolean(houseraDraftReason(offers, "staging")))?.label;
const sentence = (offers: PortalOffer[]) => { const r = houseraDraftReason(offers, "staging"); return r ? HOUSERA_DRAFT_SENTENCES[r] : HOUSERA_PENDING_SENTENCE; };

const saved: Record<string, string | undefined> = {};
beforeAll(() => {
  for (const k of ["HOUSERA_CLIENT_ID", "HOUSERA_CLIENT_SECRET", "HOUSERA_ENV"]) saved[k] = process.env[k];
  process.env["HOUSERA_CLIENT_ID"] = "1";
  process.env["HOUSERA_CLIENT_SECRET"] = "secret";
  delete process.env["HOUSERA_ENV"];
});
afterAll(() => {
  for (const k of Object.keys(saved)) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
});

/** Toate cererile către Housera din testul curent; verificate după fiecare test. */
let seen: string[] = [];
const track = <T extends { calls: string[] }>(c: T): T => { seen = c.calls; return c; };
afterEach(() => {
  expect(seen.filter((c) => !c.startsWith("GET "))).toEqual([]);
  seen = [];
});

describe("HS5c: recitirea ciornelor Housera", () => {
  it("ciornă cu poze trimise, Housera răspunde pending: starea devine pending, fără waiting_for", async () => {
    const rows = dbWith([listing("L1", [draft("A1")])]);
    const { calls, client } = track(fakeClient({ A1: { status: "pending", etag: `"v2"`, moderation: { waiting_for: null } } }));
    const r = await runHouseraEventsCron({ admin: fakeDb(rows), clientFor: async () => client });
    expect(r).toMatchObject({ ok: true });
    expect(calls).toContain("GET account/listings/A1");
    const [o] = offersOf(rows, "L1");
    expect(o).toMatchObject({ status: "pending", etag: `"v2"`, photos_hash: "hash" });
    expect(o).not.toHaveProperty("waiting_for");
    expect(rows.portal_listings[0]!["status"]).toBe("pending");
    expect(label([o!])).toBe("În moderare Housera");
    expect(sentence([o!])).toBe(HOUSERA_PENDING_SENTENCE);
  });

  it("Housera răspunde draft cu queue_room, apoi cu text: „Ciornă pe Housera” și propoziția potrivită", async () => {
    const rows = dbWith([listing("L1", [draft("A1")])]);
    const { client } = track(fakeClient({ A1: [{ status: "draft", moderation: { waiting_for: "queue_room" } }, { status: "draft", moderation: { waiting_for: "text" } }] }));
    const admin = fakeDb(rows);

    await runHouseraEventsCron({ admin, clientFor: async () => client });
    let offers = offersOf(rows, "L1");
    expect(offers[0]).toMatchObject({ status: "draft", waiting_for: "queue_room", photos_hash: "hash" });
    expect(label(offers)).toBe("Ciornă pe Housera");
    expect(sentence(offers)).toBe("Coada de moderare a contului Housera era plină când au ajuns pozele. Anunțul intră în moderare după ce se eliberează un loc.");

    await runHouseraEventsCron({ admin, clientFor: async () => client });
    offers = offersOf(rows, "L1");
    expect(offers[0]).toMatchObject({ status: "draft", waiting_for: "text", photos_hash: "hash" });
    expect(label(offers)).toBe("Ciornă pe Housera");
    expect(sentence(offers)).toBe("Housera așteaptă confirmarea titlului și a descrierii, fiindcă tipul anunțului s-a schimbat. Salvează din nou anunțul.");
    expect(rows.portal_listings[0]!["status"]).toBe("pending");
  });

  it("Housera răspunde draft cu photos la o ofertă cu photos_hash: hash-ul e șters și apare propoziția din HS5b", async () => {
    const rows = dbWith([listing("L1", [draft("A1")])]);
    const { client } = track(fakeClient({ A1: { status: "draft", moderation: { waiting_for: "photos" } } }));
    await runHouseraEventsCron({ admin: fakeDb(rows), clientFor: async () => client });
    const offers = offersOf(rows, "L1");
    expect(offers[0]).toMatchObject({ status: "draft", waiting_for: "photos" });
    expect(offers[0]).not.toHaveProperty("photos_hash");
    expect(label(offers)).toBe("Ciornă pe Housera");
    expect(sentence(offers)).toBe(HOUSERA_DRAFT_SENTENCE);
    expect(sentence(offers)).toBe("Housera trimite anunțul la moderare abia după prima poză. Adaugă cel puțin o poză publicabilă și salvează anunțul.");
  });

  it("ciornă cu poze trimise și fără waiting_for rămâne „În moderare Housera”", async () => {
    const rows = dbWith([listing("L1", [draft("A1")])]);
    const { client } = track(fakeClient({ A1: { status: "draft", moderation: { waiting_for: null } } }));
    await runHouseraEventsCron({ admin: fakeDb(rows), clientFor: async () => client });
    const offers = offersOf(rows, "L1");
    expect(offers[0]).not.toHaveProperty("waiting_for");
    expect(offers[0]!.draft_checked_at).toBeTruthy();
    expect(label(offers)).toBe("În moderare Housera");
  });

  it("mai mult de 50 de ciorne: se recitesc 50, cele verificate cel mai demult", async () => {
    // 60 de ciorne; cele cu numărul mai mare au fost verificate mai demult, iar 5 niciodată.
    const listings = Array.from({ length: 60 }, (_, i) => {
      const checked = i >= 55 ? {} : { draft_checked_at: new Date(Date.parse("2026-12-12T12:00:00Z") - i * 60_000).toISOString() };
      return listing(`L${i}`, [draft(`C${i}`, checked)]);
    });
    const rows = dbWith(listings);
    const replies = Object.fromEntries(listings.map((_, i) => [`C${i}`, { status: "draft", moderation: { waiting_for: "queue_room" } }]));
    const { calls, client } = track(fakeClient(replies));
    const r = await recheckHouseraDrafts(fakeDb(rows), ORG, client, "staging", NOW);
    expect(r).toEqual({ read: 50, changed: 50, failed: 0 });
    expect(calls).toHaveLength(50);
    const expected = Array.from({ length: 50 }, (_, k) => `GET account/listings/C${k + 10}`).sort();
    expect([...calls].sort()).toEqual(expected);
    // Niciodată verificate întâi, apoi de la cea mai veche verificare spre cea mai nouă.
    expect(calls.slice(0, 6)).toEqual(["C55", "C56", "C57", "C58", "C59", "C54"].map((c) => `GET account/listings/${c}`));
    expect(offersOf(rows, "L9")[0]).not.toHaveProperty("waiting_for");
    expect(offersOf(rows, "L10")[0]).toMatchObject({ waiting_for: "queue_room", draft_checked_at: NOW });
  });

  it("o eroare la o ofertă nu le oprește pe celelalte, iar ofertele din celălalt mediu nu sunt recitite", async () => {
    const rows = dbWith([
      listing("L1", [draft("BAD")]),
      listing("L2", [draft("GOOD"), draft("PROD", { env: "production", reference: "HB-PROD-rent" })]),
      listing("L3", [{ transaction: "sale", reference: "HB-NOPHOTO-sale", id: "NOPHOTO", url: "", status: "draft" }]),
      listing("L4", [draft("ACTIVE", { status: "active" })], "published"),
    ]);
    const { calls, client } = track(fakeClient({ BAD: new HouseraError("temporary", "Housera nu răspunde", 503), GOOD: { status: "active", etag: `"v9"` } }));
    const r = await runHouseraEventsCron({ admin: fakeDb(rows), clientFor: async () => client });

    expect(calls.filter((c) => c.startsWith("GET account/listings/"))).toEqual(["GET account/listings/BAD", "GET account/listings/GOOD"]);
    expect(calls).toContain("GET events");
    expect((r as { agencies: Array<Rec> }).agencies[0]).toMatchObject({ organizationId: ORG, drafts: { read: 1, changed: 1, failed: 1 } });
    expect((r as { agencies: Array<Rec> }).agencies[0]).not.toHaveProperty("error");

    // Oferta cu eroare rămâne ciornă, dar este marcată ca verificată, ca să nu țină coada pe loc.
    expect(offersOf(rows, "L1")[0]).toMatchObject({ status: "draft", photos_hash: "hash", draft_checked_at: expect.any(String) });
    const [good, prod] = offersOf(rows, "L2");
    expect(good).toMatchObject({ status: "active", etag: `"v9"` });
    expect(good).not.toHaveProperty("draft_checked_at");
    expect(prod).toEqual(draft("PROD", { env: "production", reference: "HB-PROD-rent" }));
    expect(rows.portal_listings[1]!["status"]).toBe("published");
    expect(rows.portal_listings[3]!["portal_offers"]).toEqual([draft("ACTIVE", { status: "active" })]);

    // O singură linie de jurnal pe rulare, cu numărul ofertelor recitite și schimbate.
    const logs = rows.portal_operation_logs.filter((l) => l["operation"] === "sync_drafts");
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({ organization_id: ORG, portal: "housera", success: true, portal_response: { note: "ciorne recitite: 1, schimbate: 1, erori: 1" } });
    expect(rows.portal_operation_logs.filter((l) => l["operation"] === "sync_events")).toHaveLength(1);
  });

  it("cu mediul activ producție se recitesc doar ofertele de producție", async () => {
    const rows = dbWith([listing("L1", [draft("STG"), draft("PROD", { env: "production", reference: "HB-PROD-rent" })])]);
    const { calls, client } = track(fakeClient({ PROD: { status: "draft", moderation: { waiting_for: "text" } } }));
    await recheckHouseraDrafts(fakeDb(rows), ORG, client, "production", NOW);
    expect(calls).toEqual(["GET account/listings/PROD"]);
    const [stg, prod] = offersOf(rows, "L1");
    expect(stg).toEqual(draft("STG"));
    expect(prod).toMatchObject({ waiting_for: "text" });
  });

  it("rularea zilnică cere și moderation și salvează waiting_for pentru toate ciornele", async () => {
    const noPhotos: PortalOffer = { transaction: "rent", reference: "HB-D2-rent", id: "D2", url: "", status: "draft", etag: `"v1"` };
    const rows = dbWith([listing("L1", [draft("D1")]), listing("L2", [noPhotos]), listing("L3", [draft("D3", { waiting_for: "queue_room" })])]);
    const { calls, queries, client } = track(fakeClient({}, [
      { code: "D1", status: "draft", etag: `"v1"`, external_ref: "HB-D1-sale", moderation: { waiting_for: "text" } },
      { code: "D2", status: "draft", etag: `"v1"`, external_ref: "HB-D2-rent", moderation: { waiting_for: "photos" } },
      { code: "D3", status: "pending", etag: `"v2"`, external_ref: "HB-D3-sale", moderation: { waiting_for: null } },
    ]));
    await runHouseraAvailabilityCron(Date.parse(NOW), { admin: fakeDb(rows), clientFor: async () => client });
    expect(calls).toEqual(["GET account/listings"]);
    expect(String(queries[0]?.["fields"]).split(",")).toContain("moderation");
    expect(offersOf(rows, "L1")[0]).toMatchObject({ status: "draft", waiting_for: "text", photos_hash: "hash" });
    expect(offersOf(rows, "L2")[0]).toMatchObject({ status: "draft", waiting_for: "photos" });
    const d3 = offersOf(rows, "L3")[0]!;
    expect(d3).toMatchObject({ status: "pending", etag: `"v2"` });
    expect(d3).not.toHaveProperty("waiting_for");
    expect(rows.portal_listings.map((r) => r["status"])).toEqual(["pending", "pending", "pending"]);
  });
});
