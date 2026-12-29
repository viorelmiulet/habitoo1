// PR1 — coada de promovări rulată pe baza de probă (migrarea reală), cu un Storia simulat: nicio cerere reală nu pleacă.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { ADMIN, AGENT, ORG_A, advert, openPr1Db, seedWorld, unit, vasEvent, type Pr1Db } from "./pr1-db";
import {
  STORIA_PROMO_FORBIDDEN, STORIA_PROMO_PAUSE_MS, STORIA_PROMO_TYPE_GONE, STORIA_PROMO_TYPES_PATH, STORIA_PROMO_UNCONFIRMED,
  checkStoriaPromotionChoice, parseStoriaPromotionTypes, storiaPromotionLabel, storiaScopeAllowsPromotion, storiaUnitPromotionState, type StoriaPromotionType,
} from "./promotions";
import { runStoriaPromotionWorker, type StoriaPromotionQueue, type StoriaPromotionRow } from "./promotions-worker";
import { loadStoriaPromotionTypes, storiaPromotionEventInput } from "./promotions.server";

let db: Pr1Db;
const TYPES: StoriaPromotionType[] = [
  { code: "olx", label: "OLX", description: "Export to OLX", durations: [] },
  { code: "top", label: "Top", description: "Top listing", durations: [7, 14] },
  { code: "bump", label: "Reactualizare", description: "Bump", durations: [] },
];
type Call = { method: string; path: string; payload: unknown };
type Reply = { status: number; body?: unknown } | "timeout";
/** Storia simulat: răspunsurile se dau pe rând, pe metodă; fără răspuns pregătit, trimiterea reușește. */
function storia() {
  const calls: Call[] = [], posts: Reply[] = [], gets: Reply[] = [];
  let n = 0;
  return {
    calls, posts, gets,
    request: async (_org: string, method: "GET" | "POST", path: string, payload?: unknown) => {
      calls.push({ method, path, payload });
      const reply = (method === "POST" ? posts : gets).shift() ?? (method === "POST" ? { status: 200, body: { transaction_id: `tx-${++n}`, data: { vas_uuid: `vas-${n}`, status: "requested" } } } : { status: 200, body: { data: [] } });
      if (reply === "timeout") throw new Error("timeout simulat");
      return { status: reply.status, body: reply.body ?? null };
    },
    count: (method: string) => calls.filter((c) => c.method === method).length,
  };
}
let world = storia();
let sleeps: number[] = [];
let scope: string | null = "read:adverts write:adverts read:leads write:vas read:vas";
let types: StoriaPromotionType[] | null = TYPES;
let clock = Date.parse("2026-12-29T08:00:00Z");
const queue = (): StoriaPromotionQueue => ({
  claim: async () => (await db.server<StoriaPromotionRow>("select id, organization_id, advert_uuid, promotion_code, duration_days, verify, attempts, created_at::text from public.storia_promo_claim()"))[0] ?? null,
  result: async (rowId, outcome, extra = {}) => { await db.server("select public.storia_promo_result($1,$2,$3,$4,$5,$6)", [rowId, outcome, extra.vasUuid ?? null, extra.transactionId ?? null, extra.message ?? null, extra.delaySeconds ?? null]); },
  applyEvent: async (e) => (await db.server<{ r: string | null }>("select public.storia_promo_apply_event($1,$2,$3,$4,$5,$6::timestamptz,$7::timestamptz,$8::timestamptz,$9,$10,$11) r",
    [e.advertUuid, e.code, e.kind, e.vasUuid, e.transactionId, e.eventAt, e.startedAt, e.expiresAt, e.olxUrl, e.olxId, e.message]))[0]!.r,
  types: async () => types,
  scope: async () => scope,
  request: world.request,
  sleep: async (ms) => { sleeps.push(ms); },
  now: () => (clock += 10),
});
const run = (batch?: number) => runStoriaPromotionWorker(queue(), batch ? { batch } : {});
/** Trece timpul de așteptare al rândurilor amânate. */
const elapse = () => db.server("update storia_unit_promotions set not_before = null where not_before is not null");

let keys = 0, next = 0;
/** Fiecare test primește unități noi și propriul cod permis, ca să nu depindă de celelalte. */
const fresh = (n: number) => Array.from({ length: n }, () => ++next);
const start = async (actor: string, code: string, units: number[], duration: number | null = null) =>
  (await db.server<{ r: { requestId: string; total: number } }>("select public.storia_promo_start($1,$2,$3,$4,$5::uuid[],$6,$7) r",
    [actor, ORG_A, code, duration, units.map(unit), `cheie-lucrator-${++keys}`, storiaPromotionLabel(code)]))[0]!.r;
const used = async (user: string, code: string) =>
  (await db.server<{ used: number }>("select used from promotion_allocations where organization_id=$1 and portal_key='storia_developer' and service_key=$2 and user_id=$3", [ORG_A, code, user]))[0]?.used ?? 0;
const row = async (n: number, code: string) =>
  (await db.server<{ status: string; counted: boolean; message: string | null; vas_uuid: string | null; transaction_id: string | null; attempts: number; olx_url: string | null }>(
    "select status, counted, message, vas_uuid, transaction_id, attempts, olx_url from storia_unit_promotions where unit_id=$1 and promotion_code=$2 order by created_at desc limit 1", [unit(n), code]))[0]!;
const request = async (requestId: string) => (await db.server<{ status: string; stop_reason: string | null }>("select status, stop_reason from storia_promotion_requests where id=$1", [requestId]))[0]!;

beforeAll(async () => {
  db = await openPr1Db(seedWorld);
  await db.server("insert into storia_promotion_settings (organization_id, agents_can_promote) values ($1,true)", [ORG_A]);
  for (const code of ["olx", "top", "bump"])
    await db.server("insert into promotion_service_settings (organization_id, portal_key, service_key, enabled) values ($1,'storia_developer',$2,true)", [ORG_A, code]);
}, 120_000);
afterAll(async () => { await db.close(); });
beforeEach(async () => {
  world = storia(); sleeps = []; types = TYPES; scope = "read:adverts write:adverts read:leads write:vas read:vas";
  // Ce a rămas în coadă de la testul dinainte nu mai pleacă.
  await db.server("update storia_unit_promotions set status = 'cancelled', counted = false where status in ('queued','sending')");
  await db.server("update storia_promotion_requests set status = 'done', finished_at = now() where status in ('queued','running')");
  await db.server("update promotion_allocations set amount = null");
});

describe("PR1: trimiterea", () => {
  it("trimite fiecare unitate o dată, cu durata numai unde se cere și cu pauză între cereri", async () => {
    const units = fresh(3);
    const sent = await start(AGENT, "top", units, 7);
    const out = await run();
    expect(out).toMatchObject({ handled: 3, calls: 3, limited: false });
    expect(world.calls.map((c) => c.path)).toEqual(units.map((n) => `/vas/v1/advert/${advert(n)}`));
    expect(world.calls.every((c) => c.method === "POST")).toBe(true);
    expect(world.calls[0]!.payload).toEqual({ promotion_code: "top", duration_days: 7 });
    expect(sleeps).toEqual([STORIA_PROMO_PAUSE_MS, STORIA_PROMO_PAUSE_MS]);
    expect(await row(units[0]!, "top")).toMatchObject({ status: "requested", counted: true });
    expect((await row(units[0]!, "top")).vas_uuid).toMatch(/^vas-/);
    expect((await request(sent.requestId)).status).toBe("done");
    // Exportul pe OLX nu are durată.
    const [olx] = fresh(1);
    await start(AGENT, "olx", [olx!]);
    await run();
    expect(world.calls.at(-1)!.payload).toEqual({ promotion_code: "olx" });
    // Jurnalul spune cine, ce și cât, fără nimic din cererile către Storia.
    const log = await db.server<{ actor_id: string; new_values: Record<string, unknown> }>("select actor_id, new_values from audit_logs where entity_id = $1 and action = 'storia_promotion.finished'", [sent.requestId]);
    expect(log[0]).toMatchObject({ actor_id: AGENT, new_values: { promotion_code: "top", units: 3, result: { requested: 3 } } });
    expect(JSON.stringify(await db.server("select * from audit_logs"))).not.toMatch(/bearer|token|authorization/i);
  });
  it("lucrează în loturi mici și continuă la rularea următoare", async () => {
    const units = fresh(5);
    await start(AGENT, "olx", units);
    expect((await run(3)).handled).toBe(3);
    expect(world.count("POST")).toBe(3);
    expect((await run(3)).handled).toBe(2);
    expect(world.count("POST")).toBe(5);
    expect((await run(3)).handled).toBe(0);
  });
  it("oprirea la jumătate: restul nu mai pleacă și își dă consumul înapoi", async () => {
    const units = fresh(4);
    const sent = await start(AGENT, "olx", units);
    const before = await used(AGENT, "olx");
    await run(2);
    await db.server("select public.storia_promo_stop($1,$2)", [AGENT, sent.requestId]);
    await run();
    expect(world.count("POST")).toBe(2);
    expect(await used(AGENT, "olx")).toBe(before - 2);
    expect(await row(units[3]!, "olx")).toMatchObject({ status: "cancelled", counted: false });
    expect((await request(sent.requestId)).status).toBe("stopped");
  });
  it("unitatea retrasă între timp nu se trimite", async () => {
    const units = fresh(2);
    await start(AGENT, "olx", units);
    await db.server("update storia_development_units set status = 'withdrawn' where id = $1", [unit(units[0]!)]);
    await run();
    expect(world.calls.map((c) => c.path)).toEqual([`/vas/v1/advert/${advert(units[1]!)}`]);
    expect((await row(units[0]!, "olx")).message).toBe("Unitatea nu mai este publicată pe Storia.");
  });
  it("refuzul Storia: eroare cu textul Storia, consumul dat înapoi, fără reîncercare", async () => {
    const [n] = fresh(1);
    await start(AGENT, "olx", [n!]);
    const before = await used(AGENT, "olx");
    world.posts.push({ status: 422, body: { message: "Text de refuz inventat" } });
    await run(); await elapse(); await run();
    expect(world.count("POST")).toBe(1);
    expect(await row(n!, "olx")).toMatchObject({ status: "error", counted: false, message: "Storia a refuzat promovarea (HTTP 422): Text de refuz inventat" });
    expect(await used(AGENT, "olx")).toBe(before - 1);
  });
});

describe("PR1: 403 și 429", () => {
  it("403: coada se oprește, consumul se dă înapoi, cu mesajul de reconectare", async () => {
    const units = fresh(3), others = fresh(2);
    const before = await used(AGENT, "olx"), adminBefore = await used(ADMIN, "top");
    const sent = await start(AGENT, "olx", units), other = await start(ADMIN, "top", others, 7);
    world.posts.push({ status: 403, body: { message: "Forbidden" } });
    await run(); await run();
    expect(world.count("POST")).toBe(1);
    expect(STORIA_PROMO_FORBIDDEN).toBe("Contul de dezvoltator Storia nu are dreptul de promovare. Reconectează-l din Integrări.");
    expect(await request(sent.requestId)).toEqual({ status: "stopped", stop_reason: STORIA_PROMO_FORBIDDEN });
    // Fără drept nu pleacă nimic din agenție: și cealaltă cerere deschisă se oprește.
    expect((await request(other.requestId)).status).toBe("stopped");
    for (const n of units) expect(await row(n, "olx")).toMatchObject({ status: "cancelled", counted: false, message: STORIA_PROMO_FORBIDDEN });
    expect(await used(AGENT, "olx")).toBe(before);
    expect(await used(ADMIN, "top")).toBe(adminBefore);
  });
  it("contul conectat fără dreptul de promovare nu trimite nimic", async () => {
    const units = fresh(2);
    const sent = await start(AGENT, "olx", units);
    scope = "read:adverts write:adverts read:leads";
    await run();
    expect(world.calls).toHaveLength(0);
    expect(await request(sent.requestId)).toEqual({ status: "stopped", stop_reason: STORIA_PROMO_FORBIDDEN });
    expect(storiaScopeAllowsPromotion("read:adverts write:adverts read:leads write:vas read:vas")).toBe(true);
    expect(storiaScopeAllowsPromotion(null)).toBe(true);
  });
  it("429: rularea se oprește, unitatea așteaptă și pleacă mai târziu, fără să piardă consumul", async () => {
    const units = fresh(3);
    await start(AGENT, "olx", units);
    const counted = await used(AGENT, "olx");
    world.posts.push({ status: 200, body: { transaction_id: "tx-a", data: { vas_uuid: "vas-a" } } }, { status: 429 });
    expect(await run()).toMatchObject({ handled: 2, limited: true });
    expect(world.count("POST")).toBe(2);
    expect(await row(units[1]!, "olx")).toMatchObject({ status: "queued", counted: true });
    // La rularea următoare pleacă unitatea rămasă; cea amânată nu se retrimite cât nu a trecut așteptarea.
    await run();
    expect(world.count("POST")).toBe(3);
    expect(await row(units[1]!, "olx")).toMatchObject({ status: "queued", counted: true });
    await elapse();
    await run();
    expect(world.count("POST")).toBe(4);
    expect(world.count("GET")).toBe(0);
    expect(await row(units[1]!, "olx")).toMatchObject({ status: "requested" });
    expect(await used(AGENT, "olx")).toBe(counted);
  });
});

describe("PR1: răspuns neclar", () => {
  const applied = (code: string) => ({ status: 200, body: { data: [{ promotion_code: code, status: "applied", uuid: "vas-gasit", created_at: new Date().toISOString(), expires_at: "2099-01-01T00:00:00.000+02:00", custom_fields: { olx_id: "300000777", olx_url: "https://www.olx.ro/300000777" } }] } });
  it("timeout cu promovarea aplicată: se citește starea și nu se retrimite", async () => {
    const [n] = fresh(1);
    await start(AGENT, "olx", [n!]);
    const counted = await used(AGENT, "olx");
    world.posts.push("timeout");
    await run();
    expect(await row(n!, "olx")).toMatchObject({ status: "queued", attempts: 1 });
    await run();
    expect(world.calls).toHaveLength(1);
    await elapse();
    world.gets.push(applied("olx"));
    await run();
    expect(world.calls.map((c) => c.method)).toEqual(["POST", "GET"]);
    expect(await row(n!, "olx")).toMatchObject({ status: "active", counted: true, vas_uuid: "vas-gasit", olx_url: "https://www.olx.ro/300000777" });
    expect(await used(AGENT, "olx")).toBe(counted);
  });
  it("timeout cu promovarea neaplicată: după citire se mai încearcă o singură dată", async () => {
    const [n] = fresh(1);
    await start(AGENT, "olx", [n!]);
    world.posts.push({ status: 502 });
    await run(); await elapse(); await run();
    expect(world.calls.map((c) => c.method)).toEqual(["POST", "GET", "POST"]);
    expect(await row(n!, "olx")).toMatchObject({ status: "requested", attempts: 1 });
  });
  it("neclar de două ori și tot neaplicată: eroare, consumul dat înapoi, niciodată a treia trimitere", async () => {
    const [n] = fresh(1);
    await start(AGENT, "olx", [n!]);
    const counted = await used(AGENT, "olx");
    world.posts.push("timeout", "timeout");
    await run(); await elapse(); await run(); await elapse(); await run(); await elapse(); await run();
    expect(world.calls.map((c) => c.method)).toEqual(["POST", "GET", "POST", "GET"]);
    expect(await row(n!, "olx")).toMatchObject({ status: "error", counted: false, message: STORIA_PROMO_UNCONFIRMED });
    expect(await used(AGENT, "olx")).toBe(counted - 1);
  });
  it("dacă nici citirea nu reușește, nu se retrimite nimic până la o citire reușită", async () => {
    const [n] = fresh(1);
    await start(AGENT, "olx", [n!]);
    world.posts.push("timeout");
    world.gets.push({ status: 500 }, "timeout");
    await run(); await elapse(); await run(); await elapse(); await run();
    expect(world.calls.map((c) => c.method)).toEqual(["POST", "GET", "GET"]);
    expect(await row(n!, "olx")).toMatchObject({ status: "queued", counted: true });
    await elapse();
    world.gets.push(applied("olx"));
    await run();
    expect(world.count("POST")).toBe(1);
    expect((await row(n!, "olx")).status).toBe("active");
  });
  it("o trimitere întreruptă (lucrător oprit) se tratează tot ca răspuns neclar", async () => {
    const [n] = fresh(1);
    await start(AGENT, "olx", [n!]);
    await db.server("select public.storia_promo_claim()");
    await db.server("update storia_unit_promotions set lease_until = now() - interval '1 minute' where unit_id = $1", [unit(n!)]);
    world.gets.push(applied("olx"));
    await run();
    expect(world.calls.map((c) => c.method)).toEqual(["GET"]);
    expect((await row(n!, "olx")).status).toBe("active");
  });
  it("o reactualizare veche nu trece drept cea de acum", async () => {
    const [n] = fresh(1);
    await start(AGENT, "bump", [n!]);
    world.posts.push("timeout");
    await run(); await elapse();
    world.gets.push({ status: 200, body: { data: [{ promotion_code: "bump", status: "applied", created_at: "2026-01-01T00:00:00.000Z" }] } });
    await run();
    expect(world.calls.map((c) => c.method)).toEqual(["POST", "GET", "POST"]);
  });
});

describe("PR1: lista tipurilor de la Storia", () => {
  const body = { data: [
    { promotion_code: "olx", promotion_description: "Export to OLX", duration_days: null, account_type: "developer" },
    { promotion_code: "top", promotion_description: "Top listing", duration_days: 7, account_type: "developer" },
    { promotion_code: "top", promotion_description: "Top listing", duration_days: 14, account_type: "developer" },
    { promotion_code: "homepage", promotion_description: "Homepage", duration_days: 7, account_type: "agency" },
    { promotion_code: "vitrina", promotion_description: "Showcase on results", duration_days: 30, account_type: ["agency", "developer"] },
  ] };
  it("numai tipurile contului de dezvoltator, cu numele în română; codul necunoscut apare cu descrierea Storia", () => {
    const parsed = parseStoriaPromotionTypes(body);
    expect(parsed.map((t) => [t.code, t.label, t.durations])).toEqual([["olx", "OLX", []], ["top", "Top", [7, 14]], ["vitrina", "Showcase on results", [30]]]);
    expect(["bump", "megabump", "homepage"].map((c) => storiaPromotionLabel(c))).toEqual(["Reactualizare", "Reactualizare multiplă", "Prima pagină Storia"]);
  });
  it("un cod care nu mai este în listă nu se poate trimite; durata numai unde se cere", () => {
    const parsed = parseStoriaPromotionTypes(body);
    expect(checkStoriaPromotionChoice(parsed, "homepage")).toEqual({ ok: false, message: STORIA_PROMO_TYPE_GONE });
    expect(checkStoriaPromotionChoice(parsed, "olx", 7)).toMatchObject({ ok: true, durationDays: null });
    expect(checkStoriaPromotionChoice(parsed, "top")).toMatchObject({ ok: false });
    expect(checkStoriaPromotionChoice(parsed, "top", 10)).toMatchObject({ ok: false });
    expect(checkStoriaPromotionChoice(parsed, "top", 14)).toMatchObject({ ok: true, durationDays: 14 });
    expect(checkStoriaPromotionChoice(parsed, "vitrina")).toMatchObject({ ok: true, durationDays: 30 });
  });
  it("un tip scos din lista Storia între timp nu mai pleacă din coadă", async () => {
    const [n] = fresh(1);
    await start(AGENT, "bump", [n!]);
    const counted = await used(AGENT, "bump");
    types = TYPES.filter((t) => t.code !== "bump");
    await run();
    expect(world.calls).toHaveLength(0);
    expect(await row(n!, "bump")).toMatchObject({ status: "error", counted: false, message: STORIA_PROMO_TYPE_GONE });
    expect(await used(AGENT, "bump")).toBe(counted - 1);
  });
  it("fără lista Storia la zi, unitatea așteaptă și nu pleacă nimic", async () => {
    const [n] = fresh(1);
    await start(AGENT, "olx", [n!]);
    types = null;
    await run();
    expect(world.calls).toHaveLength(0);
    expect(await row(n!, "olx")).toMatchObject({ status: "queued", counted: true });
  });
  it("lista se păstrează cel mult 24 de ore", async () => {
    let saved: unknown = null, fetched = 0;
    const store = { read: async () => saved, write: async (v: unknown) => { saved = v; } };
    const fetchTypes = async (path: string) => { fetched++; expect(path).toBe(STORIA_PROMO_TYPES_PATH); return { status: 200, body }; };
    const t0 = Date.parse("2026-12-29T08:00:00Z"), hour = 3_600_000;
    expect((await loadStoriaPromotionTypes(store, fetchTypes, t0)).types).toHaveLength(3);
    expect((await loadStoriaPromotionTypes(store, fetchTypes, t0 + 23 * hour)).stale).toBe(false);
    expect(fetched).toBe(1);
    await loadStoriaPromotionTypes(store, fetchTypes, t0 + 24 * hour);
    expect(fetched).toBe(2);
    // Citirea eșuată după 24 de ore: lista veche rămâne numai de afișat, marcată ca veche.
    const failed = await loadStoriaPromotionTypes(store, async () => ({ status: 500, body: null }), t0 + 49 * hour);
    expect(failed).toMatchObject({ stale: true });
    expect(failed.types).toHaveLength(3);
    expect((await loadStoriaPromotionTypes(store, null, t0 + 49 * hour)).stale).toBe(true);
  });
});

describe("PR1: notificările Storia, cum sosesc", () => {
  it("aplicat, expirat și eroare ajung la starea unității", async () => {
    const [n, m] = fresh(2);
    await start(AGENT, "olx", [n!, m!]);
    world.posts.push({ status: 200, body: { transaction_id: "tx-n", data: { vas_uuid: "vas-n" } } }, { status: 200, body: { transaction_id: "tx-m", data: { vas_uuid: "vas-m" } } });
    await run();
    const q = queue();
    const ok = storiaPromotionEventInput(vasEvent("applied_success", { advert: advert(n!), vas: "vas-n", at: "2026-12-29T09:00:00.000Z", olx: "300000123", expires: "2099-01-28T00:00:00.000+02:00" }))!;
    expect(ok).toMatchObject({ kind: "applied", code: "olx", vasUuid: "vas-n", olxUrl: "https://www.olx.ro/300000123", eventAt: "2026-12-29T09:00:00.000Z" });
    await q.applyEvent(ok);
    expect(await row(n!, "olx")).toMatchObject({ status: "active", olx_url: "https://www.olx.ro/300000123" });
    const failed = storiaPromotionEventInput(vasEvent("applied_error", { vas: "vas-m", error: "Eroare inventată de export" }))!;
    expect(failed).toMatchObject({ kind: "error", advertUuid: null, vasUuid: "vas-m", message: "Eroare inventată de export" });
    await q.applyEvent(failed);
    expect(await row(m!, "olx")).toMatchObject({ status: "error", counted: false, message: "Eroare inventată de export" });
    await q.applyEvent(storiaPromotionEventInput(vasEvent("expired", { advert: advert(n!), vas: "vas-n", at: "2026-12-30T09:00:00.000Z" }))!);
    expect((await row(n!, "olx")).status).toBe("expired");
    expect(storiaPromotionEventInput({ flow: "vas_lifecycle", event_type: "altceva", data: {} })).toBeNull();
  });
  it("starea arătată: activă cu termenul trecut este expirată; rândurile oprite nu se arată", () => {
    const now = Date.parse("2026-12-29T08:00:00Z");
    expect(storiaUnitPromotionState({ status: "active", expires_at: "2026-12-01T00:00:00Z" }, now)).toBe("expired");
    expect(storiaUnitPromotionState({ status: "active", expires_at: null }, now)).toBe("active");
    expect(storiaUnitPromotionState({ status: "sending", expires_at: null }, now)).toBe("requested");
    expect(storiaUnitPromotionState({ status: "cancelled", expires_at: null }, now)).toBeNull();
  });
});
