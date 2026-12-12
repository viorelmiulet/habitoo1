import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { runHouseraEventsCron } from "./cron.server";
import { applyHouseraEvent, markHouseraQueueRoom } from "./events.server";
import { HouseraError } from "./client.server";
import type { HouseraClientLike } from "./publish";
import type { HouseraMapResult } from "./mapper";
import { parsePortalOffers, type PortalOffer } from "../imobiliare/offer-links";
import { HOUSERA_DRAFT_SENTENCES, houseraDraftReason, houseraPendingView } from "./status-view";

const ORG = "org-1";
const ORG2 = "org-2";
type Rec = Record<string, unknown>;
type Filter = { key: string; value: unknown; kind: string };

function jsonContains(a: unknown, b: unknown): boolean {
  if (Array.isArray(b)) return Array.isArray(a) && b.every((x) => a.some((y) => jsonContains(y, x)));
  if (b && typeof b === "object") return !!a && typeof a === "object" && Object.entries(b).every(([k, v]) => jsonContains((a as Rec)[k], v));
  return a === b;
}

/** Bază simulată: filtrele se aplică efectiv, iar citirile întorc copii. */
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
        upsert: (row: Rec) => { op = "insert"; payload = row; return q; },
        update: (p: Rec) => { op = "update"; payload = p; return q; },
        maybeSingle: () => Promise.resolve({ data: run()[0] ?? null, error: null }),
        then: (res: (v: unknown) => unknown) => res({ data: run(), error: null }),
      });
      return q;
    },
  };
  return admin;
}

type Reply = Rec | Error;
type Call = { line: string; body: unknown; headers: Record<string, string> | undefined };

/** Client fals: înregistrează metoda, calea, corpul și antetele fiecărei cereri. */
function fakeClient(patch: Record<string, Reply | Reply[]> = {}, read: Record<string, Rec> = {}) {
  const calls: Call[] = [];
  const client = {
    requestMeta: async (path: string, req?: { method?: string; body?: unknown; headers?: Record<string, string> }) => {
      const method = req?.method ?? "GET";
      calls.push({ line: `${method} ${path}`, body: req?.body, headers: req?.headers });
      if (path === "events") return { status: 200, headers: new Headers(), data: { data: [], meta: {} } };
      if (method === "GET") {
        const code = decodeURIComponent(path.replace("account/listings/", ""));
        return { status: 200, headers: new Headers(), data: { data: read[code] ?? { status: "draft", moderation: { waiting_for: "queue_room" } } } };
      }
      const code = decodeURIComponent(path.replace("listings/", ""));
      const entry = patch[code];
      const reply = Array.isArray(entry) ? (entry.length > 1 ? entry.shift() : entry[0]) : entry;
      if (reply === undefined) throw new Error(`cerere neașteptată: ${method} ${path}`);
      if (reply instanceof Error) throw reply;
      return { status: 200, headers: new Headers(), data: { data: reply } };
    },
  } as unknown as HouseraClientLike;
  const writes = () => calls.filter((c) => !c.line.startsWith("GET "));
  return { calls, writes, client };
}

const queued = (code: string, extra: Partial<PortalOffer> = {}): PortalOffer =>
  ({ transaction: "sale", reference: `p-${code}-sale`, id: code, url: "", status: "draft", etag: `"v1"`, photos_hash: "hash", waiting_for: "queue_room", ...extra });
const pendingOffer = (code: string): PortalOffer => ({ transaction: "sale", reference: `p-${code}-sale`, id: code, url: "", status: "pending", etag: `"v1"`, photos_hash: "hash" });

const listing = (code: string, offer: PortalOffer, org = ORG, extra: Rec = {}): Rec =>
  ({ id: `L-${code}`, organization_id: org, portal: "housera", property_id: `p-${code}`, status: "pending", portal_offers: [offer], last_error: null, last_warning: null, public_url: null, published_at: null, created_at: "2026-12-01T10:00:00.000Z", ...extra });

function world(listings: Rec[], opts: { off?: string[]; props?: Record<string, Rec> } = {}) {
  return {
    portal_connections: [
      { id: "c1", organization_id: ORG, portal: "housera", status: "connected", portal_credentials_encrypted: "enc", settings: {} as Rec },
      { id: "c2", organization_id: ORG2, portal: "housera", status: "connected", portal_credentials_encrypted: "enc", settings: {} as Rec },
    ],
    portal_listings: listings,
    portal_publications: listings.map((l) => ({ id: `pub-${l["id"]}`, organization_id: l["organization_id"], portal_key: "housera", property_id: l["property_id"], enabled: !(opts.off ?? []).includes(l["property_id"] as string) })) as Rec[],
    properties: listings.map((l) => ({ id: l["property_id"], organization_id: l["organization_id"], status: "active", publish_status: "published", deleted_at: null, title: "Anunț", assigned_to: "agent-1", ...(opts.props?.[l["property_id"] as string] ?? {}) })) as Rec[],
    portal_operation_logs: [] as Rec[],
    notifications: [] as Rec[],
    portal_webhook_events: [] as Rec[],
  };
}
type World = ReturnType<typeof world>;

const mapping = (bad: string[] = []) => async (_org: string, propertyId: string): Promise<HouseraMapResult> => ({
  errors: bad.includes(propertyId) ? ["Strada lipsește."] : [], warnings: [],
  listings: [{ transaction: "sale", externalRef: `${propertyId}-sale`, errors: [], warnings: [], payload: { title: `Titlu ${propertyId}`, description: `Descriere ${propertyId}`, price: 100000, type: "apartment" } as never }],
});

const offerOf = (w: World, code: string) => parsePortalOffers(w.portal_listings.find((r) => r["id"] === `L-${code}`)!["portal_offers"])[0]!;
const rowOf = (w: World, code: string) => w.portal_listings.find((r) => r["id"] === `L-${code}`)!;
const settings = (w: World, id: string) => w.portal_connections.find((c) => c.id === id)!.settings;
const event = (type: string, code: string, data: Rec = {}) => ({ id: `evt-${type}-${code}`, type, data: { code, ...data } });
const run = (w: World, client: HouseraClientLike, bad: string[] = []) => runHouseraEventsCron({ admin: fakeDb(w), clientFor: async () => client, mapping: mapping(bad) });
const limitReached = () => new HouseraError("validation", "Housera a refuzat anunțul.\nAnunț: Coada de moderare a contului Housera este plină.", 422, "validation", ["pending_limit_reached"], ["listing"]);
const refusal = () => new HouseraError("validation", "Housera a refuzat anunțul.\nTitlu: Titlul conține date de contact.", 422, "validation", ["contact_in_text"], ["title"]);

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

describe("HS5e: retrimiterea la moderare a ciornelor rămase din cauza cozii pline", () => {
  it("listing.published pe un anunț pending, apoi cronul: un singur PATCH cu title și description; pending șterge waiting_for", async () => {
    const w = world([listing("PEND", pendingOffer("PEND")), listing("Q1", queued("Q1"))]);
    const admin = fakeDb(w);
    await applyHouseraEvent(admin, ORG, event("listing.published", "PEND", { status: "active" }));
    expect(settings(w, "c1")["housera_queue_room"]).toEqual(expect.any(String));

    const { writes, client } = fakeClient({ Q1: { status: "pending", etag: `"v2"` } });
    const r = await runHouseraEventsCron({ admin, clientFor: async () => client, mapping: mapping() });
    expect(writes()).toEqual([{ line: "PATCH listings/Q1", body: { title: "Titlu p-Q1", description: "Descriere p-Q1" }, headers: { "If-Match": `"v1"` } }]);
    const o = offerOf(w, "Q1");
    expect(o).toMatchObject({ status: "pending", etag: `"v2"`, photos_hash: "hash" });
    expect(o).not.toHaveProperty("waiting_for");
    expect(rowOf(w, "Q1")["status"]).toBe("pending");
    expect(houseraPendingView("housera", "syncing", Boolean(houseraDraftReason([o], "staging")))?.label).toBe("În moderare Housera");
    // Marcajul se șterge după rulare; a doua rulare nu mai trimite nimic.
    expect(settings(w, "c1")).not.toHaveProperty("housera_queue_room");
    expect((r as { agencies: Rec[] }).agencies[0]).toMatchObject({ resubmit: { sent: 1, moved: 1, refused: 0, queueFull: false } });
    await runHouseraEventsCron({ admin, clientFor: async () => client, mapping: mapping() });
    expect(writes()).toHaveLength(1);
  });

  it("listing.rejected și listing.withdrawn pe un anunț pending marchează agenția; alte evenimente sau alte stări nu", async () => {
    for (const [type, state, marked] of [["listing.withdrawn", "pending", true], ["listing.withdrawn", "active", false], ["listing.paused", "pending", false], ["listing.published", "paused", false]] as const) {
      const w = world([listing("X", { ...pendingOffer("X"), status: state })]);
      await applyHouseraEvent(fakeDb(w), ORG, event(type, "X"));
      expect("housera_queue_room" in settings(w, "c1"), `${type} pe ${state}`).toBe(marked);
    }
    const { houseraFreesQueueRoom } = await import("./events");
    expect(houseraFreesQueueRoom("listing.rejected", [pendingOffer("X")], "X", null, "staging")).toBe(true);
    expect(houseraFreesQueueRoom("listing.rejected", [queued("X")], "X", null, "staging")).toBe(false);
    expect(houseraFreesQueueRoom("listing.rejected", [{ ...pendingOffer("X"), env: "production" }], "X", null, "staging")).toBe(false);
  });

  it("fără loc eliberat: niciun PATCH", async () => {
    const w = world([listing("Q1", queued("Q1"))]);
    const { writes, client } = fakeClient({ Q1: { status: "pending" } });
    await run(w, client);
    expect(writes()).toEqual([]);
    expect(offerOf(w, "Q1")).toMatchObject({ status: "draft", waiting_for: "queue_room" });
    expect(w.portal_operation_logs.filter((l) => l["operation"] === "resubmit_moderation")).toEqual([]);
  });

  it("422 pending_limit_reached: nicio eroare afișată, nicio notificare, oprire pentru agenție în rularea curentă", async () => {
    const w = world([
      listing("Q1", queued("Q1"), ORG, { created_at: "2026-12-01T10:00:00.000Z" }),
      listing("Q2", queued("Q2"), ORG, { created_at: "2026-12-02T10:00:00.000Z" }),
    ]);
    const admin = fakeDb(w);
    await markHouseraQueueRoom(admin, ORG, "2026-12-12T16:00:00.000Z");
    const { writes, client } = fakeClient({ Q1: limitReached(), Q2: { status: "pending" } });
    const r = await runHouseraEventsCron({ admin, clientFor: async () => client, mapping: mapping() });
    expect(writes().map((c) => c.line)).toEqual(["PATCH listings/Q1"]);
    for (const code of ["Q1", "Q2"]) {
      expect(offerOf(w, code)).toMatchObject({ status: "draft", waiting_for: "queue_room" });
      expect(offerOf(w, code)).not.toHaveProperty("resubmit_refusals");
      expect(rowOf(w, code)).toMatchObject({ last_error: null, last_warning: null, status: "pending" });
      expect(houseraDraftReason([offerOf(w, code)], "staging")).toBe("queue_room");
    }
    expect(w.notifications).toEqual([]);
    const logs = w.portal_operation_logs.filter((l) => l["operation"] === "resubmit_moderation");
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({ success: true, error_message: null });
    expect((r as { agencies: Rec[] }).agencies[0]).toMatchObject({ resubmit: { queueFull: true, refused: 0 } });
    // Așteaptă următorul loc eliberat: marcajul e șters și rularea următoare nu trimite nimic.
    expect(settings(w, "c1")).not.toHaveProperty("housera_queue_room");
    await runHouseraEventsCron({ admin, clientFor: async () => client, mapping: mapping() });
    expect(writes()).toHaveLength(1);
  });

  it("alt refuz de 3 ori la rând: avertismentul cu explicația Housera și nicio a patra încercare", async () => {
    const w = world([listing("Q1", queued("Q1"))]);
    const admin = fakeDb(w);
    const { writes, client } = fakeClient({ Q1: refusal() });
    for (let i = 1; i <= 4; i++) {
      await markHouseraQueueRoom(admin, ORG, `2026-12-12T1${i}:00:00.000Z`);
      await runHouseraEventsCron({ admin, clientFor: async () => client, mapping: mapping() });
      if (i < 3) {
        expect(offerOf(w, "Q1").resubmit_refusals).toBe(i);
        expect(rowOf(w, "Q1")["last_warning"]).toBeNull();
        expect(houseraDraftReason([offerOf(w, "Q1")], "staging")).toBe("queue_room");
      }
    }
    expect(writes().map((c) => c.line)).toEqual(["PATCH listings/Q1", "PATCH listings/Q1", "PATCH listings/Q1"]);
    expect(offerOf(w, "Q1")).toMatchObject({ status: "draft", resubmit_refusals: 3 });
    expect(rowOf(w, "Q1")["last_warning"]).toBe("Housera nu a primit anunțul la moderare: Titlu: Titlul conține date de contact. Salvează din nou anunțul.");
    expect(houseraDraftReason([offerOf(w, "Q1")], "staging")).toBe("refused");
    expect(HOUSERA_DRAFT_SENTENCES.refused).toBe("Housera nu a primit anunțul la moderare. Salvează din nou anunțul.");
    // Fiecare refuz e scris în jurnal, cu anunțul și proprietatea.
    const refused = w.portal_operation_logs.filter((l) => l["operation"] === "resubmit_moderation" && l["external_id"] === "Q1");
    expect(refused).toHaveLength(3);
    expect(refused[0]).toMatchObject({ success: false, http_status: 422, property_id: "p-Q1" });
    expect(w.notifications).toEqual([]);
  });

  it("un răspuns reușit între refuzuri repornește numărătoarea", async () => {
    const w = world([listing("Q1", queued("Q1"))]);
    const admin = fakeDb(w);
    const { client } = fakeClient({ Q1: [refusal(), refusal(), { status: "draft", etag: `"v3"` }, refusal()] });
    for (let i = 1; i <= 4; i++) {
      await markHouseraQueueRoom(admin, ORG, `2026-12-12T1${i}:00:00.000Z`);
      await runHouseraEventsCron({ admin, clientFor: async () => client, mapping: mapping() });
    }
    expect(offerOf(w, "Q1")).toMatchObject({ status: "draft", etag: `"v3"`, resubmit_refusals: 1 });
    expect(rowOf(w, "Q1")["last_warning"]).toBeNull();
  });

  it("anunț șters, arhivat, retras, debifat sau cu erori de mapare: niciun PATCH", async () => {
    const w = world([
      listing("DEL", queued("DEL")), listing("ARCH", queued("ARCH")), listing("UNPUB", queued("UNPUB")),
      listing("WD", queued("WD"), ORG, { status: "withdrawn" }), listing("OFF", queued("OFF")), listing("BADMAP", queued("BADMAP")),
      listing("PROD", queued("PROD", { env: "production" })), listing("OK", queued("OK")),
    ], { off: ["p-OFF"], props: { "p-DEL": { deleted_at: "2026-12-10T00:00:00Z" }, "p-ARCH": { status: "archived" }, "p-UNPUB": { publish_status: "draft" } } });
    const admin = fakeDb(w);
    await markHouseraQueueRoom(admin, ORG, "2026-12-12T16:00:00.000Z");
    const { writes, client } = fakeClient({ OK: { status: "pending" } });
    await runHouseraEventsCron({ admin, clientFor: async () => client, mapping: mapping(["p-BADMAP"]) });
    expect(writes().map((c) => c.line)).toEqual(["PATCH listings/OK"]);
    expect(offerOf(w, "PROD")).toEqual(queued("PROD", { env: "production" }));
  });

  it("mai mult de 20 de ciorne: 20 pe rulare, cele mai vechi întâi", async () => {
    // Anunțurile cu numărul mai mare sunt mai vechi.
    const listings = Array.from({ length: 25 }, (_, i) => listing(`N${i}`, queued(`N${i}`), ORG, { created_at: new Date(Date.parse("2026-12-10T00:00:00Z") - i * 3_600_000).toISOString() }));
    const w = world(listings);
    const admin = fakeDb(w);
    await markHouseraQueueRoom(admin, ORG, "2026-12-12T16:00:00.000Z");
    const { writes, client } = fakeClient(Object.fromEntries(listings.map((_, i) => [`N${i}`, { status: "pending" }])));
    await runHouseraEventsCron({ admin, clientFor: async () => client, mapping: mapping() });
    expect(writes().map((c) => c.line)).toEqual(Array.from({ length: 20 }, (_, k) => `PATCH listings/N${24 - k}`));
    expect(offerOf(w, "N4")).toMatchObject({ status: "draft", waiting_for: "queue_room" });
    // Au rămas ciorne neîncercate și coada nu era plină: marcajul rămâne, restul pleacă la rularea următoare.
    expect(settings(w, "c1")).toHaveProperty("housera_queue_room");
    await runHouseraEventsCron({ admin, clientFor: async () => client, mapping: mapping() });
    expect(writes().slice(20).map((c) => c.line)).toEqual(["N4", "N3", "N2", "N1", "N0"].map((c) => `PATCH listings/${c}`));
    expect(settings(w, "c1")).not.toHaveProperty("housera_queue_room");
  });

  it("două agenții: locul eliberat la una nu declanșează retrimiteri la cealaltă", async () => {
    const w = world([listing("PEND", pendingOffer("PEND")), listing("A1", queued("A1")), listing("B1", queued("B1"), ORG2)]);
    const admin = fakeDb(w);
    await applyHouseraEvent(admin, ORG, event("listing.published", "PEND", { status: "active" }));
    expect(settings(w, "c2")).not.toHaveProperty("housera_queue_room");
    const { writes, client } = fakeClient({ A1: { status: "pending" }, B1: { status: "pending" } });
    await runHouseraEventsCron({ admin, clientFor: async () => client, mapping: mapping() });
    expect(writes().map((c) => c.line)).toEqual(["PATCH listings/A1"]);
    expect(offerOf(w, "B1")).toMatchObject({ status: "draft", waiting_for: "queue_room" });
  });

  it("singurele scrieri către Housera sunt PATCH cu exact title și description; niciun PUT", async () => {
    const w = world([listing("Q1", queued("Q1")), listing("Q2", queued("Q2", { etag: undefined as never }))]);
    const admin = fakeDb(w);
    await markHouseraQueueRoom(admin, ORG, "2026-12-12T16:00:00.000Z");
    const { writes, client } = fakeClient({ Q1: { status: "pending" }, Q2: { status: "pending" } });
    await runHouseraEventsCron({ admin, clientFor: async () => client, mapping: mapping() });
    expect(writes()).toHaveLength(2);
    for (const c of writes()) {
      expect(c.line.startsWith("PATCH listings/")).toBe(true);
      expect(Object.keys(c.body as Rec).sort()).toEqual(["description", "title"]);
    }
  });
});
