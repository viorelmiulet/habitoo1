// IN1 — coada de webhook-uri: curățarea retragerilor false și livrarea paralelă cu ordinea păstrată pe anunț.
// Baza este PGlite, pornită din migrările reale; trimiterea este simulată. Doar date inventate.
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { runWebhookWorker, WEBHOOK_CONCURRENCY, type WebhookStore } from "../src/lib/partner-api/webhook.server";
import { encryptPortalCredential } from "../src/lib/portals/crypto.server";

const ORG = "33333333-3333-4333-8333-333333333333";
const W_FROM = "2027-01-01 13:24:16+00", W_TO = "2027-01-01 13:24:31+00", U_FROM = "2027-01-01 13:32:00+00", U_TO = "2027-01-01 13:44:00+00";
const INCIDENT = "2027-01-01 13:24:20+00", RESTORE = "2027-01-01 13:35:00+00", BEFORE = "2026-12-20 10:00:00+00";
let db: PGlite; let n = 0;
const uuid = () => `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`;
const rows = async <T = Record<string, any>>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows;
const call = async (fn: string, args: unknown[]) => (await db.query<any>(`select ${fn}(${args.map((_, i) => "$" + (i + 1)).join(",")}) as result`, args)).rows[0]?.result;
const event = async (portal: string, type: string, entity: string, at: string) =>
  Number((await rows<{ seq: string }>(`insert into partner_api_events(portal,type,entity_type,entity_id,organization_id,occurred_at) values($1,$2,$3,$4,$5,$6) returning seq`,
    [portal, type, type.split(".")[0], entity, ORG, at]))[0]!.seq);
/** Un anunț inventat: ultimul eveniment dinaintea incidentului, starea de acum și data ultimei modificări. */
const listing = async (portal: string, o: { visible?: boolean; touched?: string } = {}) => {
  const id = uuid();
  await db.query(`insert into properties(id, updated_at) values($1,$2)`, [id, o.touched ?? "2026-12-01 09:00:00+00"]);
  await db.query(`insert into partner_api_listing_state(portal, property_id, visible, first_visible_at) values($1,$2,$3,$4)`, [portal, id, o.visible ?? true, "2026-11-20 09:00:00+00"]);
  await event(portal, "listing.upserted", id, BEFORE);
  await db.query(`update partner_api_webhook_queue set status='delivered' where portal=$1 and entity=$2`, [portal, id]);
  return id;
};
const statusOf = async (seq: number) => (await rows<{ status: string; priority: number }>(`select status, priority from partner_api_webhook_queue where seq=$1`, [seq]))[0]!;
const cleanup = (portals = ["cauta-ro", "dealalert"], apply = true) => call("partner_webhook_incident_cleanup", [portals, W_FROM, W_TO, U_FROM, U_TO, apply]);
const markDelivered = async (seq: number) => {
  await db.query(`update partner_api_webhook_queue set status='delivered', attempt=1 where seq=$1`, [seq]);
  await db.query(`insert into partner_api_webhook_deliveries(id,portal,environment,event,seq,http_status,duration_ms,attempt) select gen_random_uuid(),portal,environment,event->>'type',seq,204,10,1 from partner_api_webhook_queue where seq=$1`, [seq]);
};

const dns = () => Response.json({ Status: 0, Answer: [{ type: 1, data: "93.184.216.34" }] });
/** Magazin peste baza de test, cu aceleași funcții SQL ca în producție. */
const store = (): WebhookStore => ({
  claim: async (owner, portal, environment) => (await call("partner_webhook_claim_batch", [owner, WEBHOOK_CONCURRENCY, portal ?? null, environment ?? null])) ?? [],
  finish: async (row, owner, delivery, r) => { await call("partner_webhook_finish", [row.id, owner, delivery, r.ok, r.http_status, r.duration_ms, r.error]); },
  wake: vi.fn(async () => {}),
} as unknown as WebhookStore);
/** Destinatar simulat: ține minte ordinea sosirii și câte cereri sunt deschise în același timp pe portal. */
const receiver = (answer: (body: any) => number = () => 204, delayMs = 5) => {
  const seen: { host: string; type: string; entity: string; seq: number }[] = []; const open = new Map<string, number>(); let peak = 0;
  const send = vi.fn(async (input: any, init: any) => {
    if (String(input).includes("dns-query")) return dns();
    const host = new URL(String(input)).hostname, body = JSON.parse(init.body);
    open.set(host, (open.get(host) ?? 0) + 1); peak = Math.max(peak, open.get(host)!);
    await new Promise((r) => setTimeout(r, delayMs));
    open.set(host, open.get(host)! - 1);
    seen.push({ host, type: body.type, entity: body.data.listing_id ?? body.data.agency_id, seq: body.seq });
    return new Response(null, { status: answer(body) });
  }) as unknown as typeof fetch;
  return { send, seen, peak: () => peak };
};

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`CREATE ROLE anon;CREATE ROLE authenticated;CREATE ROLE service_role;CREATE SCHEMA net;
    CREATE FUNCTION net.http_post(url text,headers jsonb,body jsonb) RETURNS bigint LANGUAGE SQL AS 'select 1::bigint';
    CREATE FUNCTION cron_nonce_issue(text) RETURNS text LANGUAGE SQL AS 'select ''fixture''';
    CREATE FUNCTION is_superadmin() RETURNS boolean LANGUAGE SQL AS 'select false';
    CREATE FUNCTION partner_api_cleanup() RETURNS void LANGUAGE plpgsql AS 'BEGIN END';
    CREATE TABLE dynamic_feed_portals(slug text primary key,active boolean default true,integration_mode text default 'api');
    INSERT INTO dynamic_feed_portals(slug) VALUES('cauta-ro'),('dealalert'),('vand-ro');
    CREATE TABLE user_roles(user_id uuid,role text);
    CREATE TABLE notifications(user_id uuid,type text,title text,body text,link text);
    CREATE TABLE partner_api_events(seq bigserial PRIMARY KEY,portal text,type text,entity_type text,entity_id uuid,organization_id uuid,occurred_at timestamptz default now());
    CREATE TABLE partner_api_listing_state(portal text,property_id uuid,visible boolean,first_visible_at timestamptz,PRIMARY KEY(portal,property_id));
    CREATE TABLE partner_api_development_state(portal text,development_id uuid,visible boolean,PRIMARY KEY(portal,development_id));
    CREATE TABLE properties(id uuid PRIMARY KEY,updated_at timestamptz NOT NULL);
    CREATE TABLE property_images(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),property_id uuid,created_at timestamptz NOT NULL,updated_at timestamptz NOT NULL);`);
  for (const file of ["0255_partner_api_webhooks.sql", "0256_partner_webhook_ordering.sql", "0257_partner_webhook_preserve_pending.sql", "0493_in1_partner_webhook_delivery.sql"])
    await db.exec(readFileSync("drizzle/migrations/" + file, "utf8"));
}, 30000);
afterAll(async () => { await db.close(); });
beforeEach(async () => {
  vi.stubEnv("PORTAL_CREDENTIALS_KEY", "fixture-encryption-only");
  await db.exec("delete from partner_api_webhook_queue;delete from partner_api_webhooks;delete from partner_api_webhook_deliveries;delete from partner_api_events;delete from partner_api_listing_state;delete from properties;delete from property_images;");
  for (const portal of ["cauta-ro", "dealalert", "vand-ro"]) await call("partner_webhook_put", [portal, "live", `https://${portal}.example.org/hook`, [], encryptPortalCredential("01".repeat(32))]);
});
afterEach(() => { vi.unstubAllEnvs(); });

describe("IN1 — curățarea incidentului", () => {
  it("perechea nelivrată este oprită cu o stare distinctă, fără ștergere și fără schimbări în lista de modificări", async () => {
    const a = await listing("cauta-ro"); const w = await event("cauta-ro", "listing.withdrawn", a, INCIDENT), u = await event("cauta-ro", "listing.upserted", a, RESTORE);
    const eventsBefore = await rows(`select * from partner_api_events order by seq`);
    const dry = await cleanup(undefined, false);
    expect(dry["cauta-ro"]).toMatchObject({ retrageri_oprite: 1, repuneri_oprite: 1 });
    expect((await statusOf(w)).status).toBe("queued");
    const result = await cleanup();
    expect(result["cauta-ro"]).toMatchObject({ retrageri_oprite: 1, repuneri_oprite: 1, repuneri_cu_prioritate: 0 });
    expect((await statusOf(w)).status).toBe("suppressed"); expect((await statusOf(u)).status).toBe("suppressed");
    expect(await rows(`select * from partner_api_events order by seq`)).toEqual(eventsBefore);
    expect(await rows(`select count(*)::int n from partner_api_webhook_queue`)).toEqual([{ n: 3 }]);
    const r = receiver(); expect(await runWebhookWorker(store(), r.send)).toMatchObject({ processed: 0 }); expect(r.seen).toEqual([]);
  });

  it("retragerea deja livrată: repunerea pleacă, înaintea restului", async () => {
    const other = await listing("cauta-ro"); const real = await event("cauta-ro", "listing.upserted", other, "2027-01-01 12:00:00+00");
    const a = await listing("cauta-ro"); const w = await event("cauta-ro", "listing.withdrawn", a, INCIDENT), u = await event("cauta-ro", "listing.upserted", a, RESTORE);
    await markDelivered(w);
    expect((await cleanup())["cauta-ro"]).toMatchObject({ retrageri_deja_livrate: 1, retrageri_oprite: 0, repuneri_oprite: 0, repuneri_cu_prioritate: 1 });
    expect(await statusOf(u)).toEqual({ status: "queued", priority: 10 });
    const batch = await call("partner_webhook_claim_batch", [uuid(), 5, "cauta-ro", "live"]);
    expect(batch.map((x: any) => x.seq)).toEqual([u, real]);
  });

  it("retragerea încercată, dar neconfirmată: nu mai pleacă, iar repunerea rămâne și are prioritate", async () => {
    const a = await listing("dealalert"); const w = await event("dealalert", "listing.withdrawn", a, INCIDENT), u = await event("dealalert", "listing.upserted", a, RESTORE);
    await db.query(`update partner_api_webhook_queue set attempt=1, leased_until=now()-interval '5 minutes' where seq=$1`, [w]);
    await cleanup();
    expect((await statusOf(w)).status).toBe("suppressed"); expect(await statusOf(u)).toEqual({ status: "queued", priority: 10 });
  });

  it("retragerea reală de după incident și evenimentele dinainte rămân în coadă, în ordinea lor", async () => {
    const a = await listing("cauta-ro", { visible: false });
    const early = await event("cauta-ro", "listing.upserted", a, "2027-01-01 13:00:00+00"), late = await event("cauta-ro", "listing.withdrawn", a, "2027-01-01 14:05:00+00");
    expect((await cleanup())["cauta-ro"]).toBeUndefined();
    expect((await statusOf(early)).status).toBe("queued"); expect((await statusOf(late)).status).toBe("queued");
    const r = receiver(); await runWebhookWorker(store(), r.send);
    expect(r.seen.map((x) => x.seq)).toEqual([early, late]);
  });

  it("anunțul invizibil acum: retragerea din interval se păstrează și pleacă", async () => {
    const a = await listing("cauta-ro", { visible: false }); const w = await event("cauta-ro", "listing.withdrawn", a, INCIDENT);
    expect((await cleanup())["cauta-ro"]).toMatchObject({ retrageri_oprite: 0, retrageri_pastrate: 1 });
    expect((await statusOf(w)).status).toBe("queued");
    const r = receiver(); await runWebhookWorker(store(), r.send); expect(r.seen.map((x) => x.type)).toEqual(["listing.withdrawn"]);
  });

  it("conținut schimbat între timp (anunț sau fotografie): retragerea falsă se oprește, repunerea pleacă", async () => {
    const edited = await listing("cauta-ro", { touched: "2026-12-28 08:00:00+00" }), photo = await listing("cauta-ro");
    await db.query(`insert into property_images(property_id, created_at, updated_at) values($1,$2,$2)`, [photo, "2026-12-29 08:00:00+00"]);
    const w1 = await event("cauta-ro", "listing.withdrawn", edited, INCIDENT), w2 = await event("cauta-ro", "listing.withdrawn", photo, INCIDENT);
    const u1 = await event("cauta-ro", "listing.upserted", edited, RESTORE), u2 = await event("cauta-ro", "listing.upserted", photo, RESTORE);
    expect((await cleanup())["cauta-ro"]).toMatchObject({ retrageri_oprite: 2, repuneri_oprite: 0, repuneri_pastrate_normal: 2 });
    for (const seq of [w1, w2]) expect((await statusOf(seq)).status).toBe("suppressed");
    for (const seq of [u1, u2]) expect(await statusOf(seq)).toEqual({ status: "queued", priority: 0 });
  });

  it("un eveniment real apărut între retragere și repunere ține repunerea în coadă", async () => {
    const a = await listing("cauta-ro"); const w = await event("cauta-ro", "listing.withdrawn", a, INCIDENT);
    await event("cauta-ro", "listing.upserted", a, "2027-01-01 13:30:00+00"); const u = await event("cauta-ro", "listing.upserted", a, RESTORE);
    await cleanup();
    expect((await statusOf(w)).status).toBe("suppressed"); expect((await statusOf(u)).status).toBe("queued");
  });

  it("atinge numai portalurile cerute și numai intervalul incidentului", async () => {
    const a = await listing("vand-ro"); const w = await event("vand-ro", "listing.withdrawn", a, INCIDENT);
    const b = await listing("cauta-ro"); const outside = await event("cauta-ro", "listing.withdrawn", b, "2027-01-01 13:24:40+00");
    await cleanup();
    expect((await statusOf(w)).status).toBe("queued"); expect((await statusOf(outside)).status).toBe("queued");
  });

  it("funcțiile noi sunt numai pentru server", async () => {
    const r = await rows<{ proname: string; anon: boolean; auth: boolean; pub: boolean; svc: boolean }>(
      `select p.proname, has_function_privilege('anon', p.oid, 'EXECUTE') anon, has_function_privilege('authenticated', p.oid, 'EXECUTE') auth, has_function_privilege('public', p.oid, 'EXECUTE') pub, has_function_privilege('service_role', p.oid, 'EXECUTE') svc
       from pg_proc p where p.proname in ('partner_webhook_claim_batch','partner_webhook_claim','partner_webhook_incident_cleanup') order by 1`);
    expect(r).toHaveLength(3);
    for (const f of r) expect(f).toMatchObject({ anon: false, auth: false, pub: false, svc: true });
  });
});

describe("IN1 — livrarea paralelă", () => {
  it("cel mult 5 livrări simultane pe portal și ordinea păstrată pentru același anunț", async () => {
    const ids: string[] = []; for (let i = 0; i < 12; i++) ids.push(await listing("cauta-ro"));
    const expected = new Map<string, number[]>();
    for (let round = 0; round < 3; round++) for (const id of ids) {
      const seq = await event("cauta-ro", round === 1 ? "listing.withdrawn" : "listing.upserted", id, `2027-01-01 15:0${round}:00+00`);
      expected.set(id, [...(expected.get(id) ?? []), seq]);
    }
    const first = await call("partner_webhook_claim_batch", [uuid(), 50, "cauta-ro", "live"]);
    expect(first).toHaveLength(5); expect(new Set(first.map((x: any) => x.event.data.listing_id)).size).toBe(5);
    expect(await call("partner_webhook_claim_batch", [uuid(), 5, "cauta-ro", "live"])).toEqual([]);
    expect(await call("partner_webhook_claim", [uuid(), "cauta-ro", "live"])).toBeNull();
    await db.exec(`update partner_api_webhook_queue set owner=NULL, leased_until=NULL, attempt=0 where status='queued'`);
    const r = receiver(() => 204, 8);
    const [one, two] = await Promise.all([runWebhookWorker(store(), r.send), runWebhookWorker(store(), r.send)]);
    expect(one.processed + two.processed).toBe(36); expect(r.seen).toHaveLength(36);
    expect(r.peak()).toBeGreaterThan(1); expect(r.peak()).toBeLessThanOrEqual(5);
    for (const id of ids) expect(r.seen.filter((x) => x.entity === id).map((x) => x.seq)).toEqual(expected.get(id));
    expect(await rows(`select count(*)::int n from partner_api_webhook_queue where status='queued'`)).toEqual([{ n: 0 }]);
  });

  it("reîncercare la eroare: anunțul cu eroare așteaptă intervalul lui, cu ordinea păstrată, iar celelalte pleacă", async () => {
    const bad = await listing("cauta-ro"), good = await listing("cauta-ro");
    const b1 = await event("cauta-ro", "listing.upserted", bad, "2027-01-01 15:00:00+00"), g1 = await event("cauta-ro", "listing.upserted", good, "2027-01-01 15:00:01+00");
    const b2 = await event("cauta-ro", "listing.withdrawn", bad, "2027-01-01 15:00:02+00");
    let failing = true; const r = receiver((body) => (failing && body.data.listing_id === bad ? 500 : 204));
    expect(await runWebhookWorker(store(), r.send)).toMatchObject({ processed: 2, delivered: 1 });
    expect(r.seen.map((x) => x.seq).sort()).toEqual([b1, g1].sort());
    const row = (await rows<{ status: string; attempt: number; wait: number }>(`select status, attempt, extract(epoch from available_at-now())::int wait from partner_api_webhook_queue where seq=$1`, [b1]))[0]!;
    expect(row.status).toBe("queued"); expect(row.attempt).toBe(1); expect(row.wait).toBeGreaterThan(50); expect(row.wait).toBeLessThanOrEqual(60);
    expect(await rows(`select http_status, error from partner_api_webhook_deliveries where seq=$1`, [b1])).toEqual([{ http_status: 500, error: "Răspuns HTTP 500." }]);
    // Cât timp prima așteaptă, a doua a aceluiași anunț nu pleacă.
    expect(await runWebhookWorker(store(), r.send)).toMatchObject({ processed: 0 }); expect((await statusOf(b2)).status).toBe("queued");
    failing = false; await db.query(`update partner_api_webhook_queue set available_at=now() where seq=$1`, [b1]);
    expect(await runWebhookWorker(store(), r.send)).toMatchObject({ processed: 2, delivered: 2 });
    expect(r.seen.filter((x) => x.entity === bad).map((x) => x.seq)).toEqual([b1, b1, b2]);
    expect((await rows<{ attempt: number }>(`select attempt from partner_api_webhook_deliveries where seq=$1 order by attempt`, [b1])).map((x) => x.attempt)).toEqual([1, 2]);
  });

  it("o adresă căzută primește câte o singură cerere, nu cinci deodată", async () => {
    for (let i = 0; i < 8; i++) await event("cauta-ro", "listing.upserted", await listing("cauta-ro"), "2027-01-01 15:00:00+00");
    await db.exec(`update partner_api_webhooks set consecutive_failures=5 where portal='cauta-ro'`);
    const r = receiver(() => 503); expect(await runWebhookWorker(store(), r.send)).toMatchObject({ processed: 1, delivered: 0 });
    expect(r.peak()).toBe(1);
  });

  it("evenimentul de agenție pleacă singur, în ordinea lui, iar cele de după el îl așteaptă", async () => {
    const a = await listing("dealalert"), b = await listing("dealalert");
    const s1 = await event("dealalert", "listing.upserted", a, "2027-01-01 15:00:00+00");
    const agency = Number((await rows<{ seq: string }>(`insert into partner_api_events(portal,type,entity_type,entity_id,organization_id) values('dealalert','agency.deactivated','agency',$1,$1) returning seq`, [ORG]))[0]!.seq);
    const s2 = await event("dealalert", "listing.withdrawn", b, "2027-01-01 15:00:05+00");
    const r = receiver(); await runWebhookWorker(store(), r.send);
    expect(r.seen.map((x) => x.seq)).toEqual([s1, agency, s2]);
  });

  it("când timpul rulării se termină și mai este de lucru, pornește rularea următoare", async () => {
    for (let i = 0; i < 12; i++) await event("cauta-ro", "listing.upserted", await listing("cauta-ro"), "2027-01-01 15:00:00+00");
    const s = store(); let t = 0; const r = receiver();
    const out = await runWebhookWorker(s, r.send, undefined, undefined, { budgetMs: 10, now: () => (t += 6) });
    expect(out).toMatchObject({ processed: 5, delivered: 5, more: true }); expect(s.wake).toHaveBeenCalledTimes(1);
    const rest = await runWebhookWorker(s, r.send); expect(rest).toMatchObject({ processed: 7, more: false }); expect(s.wake).toHaveBeenCalledTimes(1);
  });
});
