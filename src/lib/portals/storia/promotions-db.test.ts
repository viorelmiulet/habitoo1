// PR1 — promovările pe contul de dezvoltator: migrarea reală pe o bază de probă (PGlite), numai cu date inventate.
// Nimic nu pleacă spre Storia: aici se verifică drepturile, limitele și evenimentele, direct în baza de date.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ADMIN, ADMIN_B, AGENT, AGENT_2, AGENT_B, DELETED, ORG_A, ORG_B, SUPER, UNPUBLISHED, WITHDRAWN, advert, id, openPr1Db, seedWorld, unit, vasEvent, type Pr1Db } from "./pr1-db";

let db: Pr1Db;
type Started = { requestId: string; duplicate: boolean; total: number; skipped: { unitId: string; reason: string }[]; status: string };
let keys = 0;
const start = async (actor: string, code: string, units: number[], opts: { org?: string; key?: string; label?: string; duration?: number | null } = {}) =>
  (await db.server<{ r: Started }>("select public.storia_promo_start($1,$2,$3,$4,$5::uuid[],$6,$7) r",
    [actor, opts.org ?? ORG_A, code, opts.duration ?? null, units.map(unit), opts.key ?? `cheie-inventata-${++keys}`, opts.label ?? code]))[0]!.r;
const allow = (code: string, cap: number | null = null, org = ORG_A) =>
  db.server("insert into promotion_service_settings (organization_id, portal_key, service_key, enabled, agency_cap) values ($1,'storia_developer',$2,true,$3) on conflict (organization_id, portal_key, service_key) do update set enabled = true, agency_cap = excluded.agency_cap", [org, code, cap]);
const allot = (user: string, code: string, amount: number | null) =>
  db.server("insert into promotion_allocations (organization_id, portal_key, service_key, user_id, amount) values ($1,'storia_developer',$2,$3,$4) on conflict (organization_id, portal_key, service_key, user_id) do update set amount = excluded.amount", [ORG_A, code, user, amount]);
const used = async (user: string, code: string) =>
  (await db.server<{ used: number }>("select used from promotion_allocations where organization_id=$1 and portal_key='storia_developer' and service_key=$2 and user_id=$3", [ORG_A, code, user]))[0]?.used ?? 0;
const agentsMay = (on: boolean, org = ORG_A) =>
  db.server("insert into storia_promotion_settings (organization_id, agents_can_promote) values ($1,$2) on conflict (organization_id) do update set agents_can_promote = excluded.agents_can_promote", [org, on]);
const rows = (n: number, code: string) =>
  db.server<{ id: string; status: string; counted: boolean; vas_uuid: string | null; transaction_id: string | null; message: string | null; olx_url: string | null; expires_at: string | null; requested_by: string | null }>(
    "select id, status, counted, vas_uuid, transaction_id, message, olx_url, expires_at::text, requested_by from storia_unit_promotions where unit_id=$1 and promotion_code=$2 order by created_at, id", [unit(n), code]);
const claim = async () => (await db.server<{ id: string; unit_id: string; verify: boolean; attempts: number }>("select id, unit_id, verify, attempts from public.storia_promo_claim()"))[0] ?? null;
const result = (rowId: string, outcome: string, vas: string | null = null, tx: string | null = null, message: string | null = null) =>
  db.server("select public.storia_promo_result($1,$2,$3,$4,$5,null)", [rowId, outcome, vas, tx, message]);
const event = async (kind: "applied" | "error" | "expired" | "removed", input: { n?: number; code?: string; vas?: string | null; tx?: string | null; at?: string; expires?: string | null; olx?: string | null; message?: string }) =>
  (await db.server<{ r: string | null }>("select public.storia_promo_apply_event($1,$2,$3,$4,$5,$6::timestamptz,$6::timestamptz,$7::timestamptz,$8,$9,$10) r",
    [input.n ? advert(input.n) : null, input.code ?? null, kind, input.vas ?? null, input.tx ?? null, input.at ?? "2026-12-21T10:00:00Z", input.expires ?? null, input.olx ?? null, null, input.message ?? null]))[0]!.r;

beforeAll(async () => {
  db = await openPr1Db(async (pg) => {
    await seedWorld(pg);
    // Evenimente primite înaintea migrării: un export OLX activ, unul expirat, unul al unui anunț de agenție și o eroare fără anunț.
    const old = [
      vasEvent("applied_success", { advert: advert(51), vas: "vas-51", at: "2026-12-01T08:00:00.000Z", olx: "300000051" }),
      vasEvent("applied_success", { advert: advert(52), vas: "vas-52", at: "2026-11-01T08:00:00.000Z", expires: "2026-12-01T08:00:00.000+02:00", olx: "300000052" }),
      vasEvent("expired", { advert: advert(52), vas: "vas-52", at: "2026-12-01T06:00:05.000Z", expires: "2026-12-01T08:00:00.000+02:00", olx: "300000052" }),
      vasEvent("applied_success", { advert: "bbbbbbbb-0000-4000-8000-000000000001", vas: "vas-agentie", olx: "300000099" }),
      vasEvent("applied_error", { vas: "vas-fara-anunt" }),
    ];
    for (const e of old) await pg.query("insert into portal_webhook_events (portal, parsed_payload, processed) values ('storia', $1, true)", [JSON.stringify(e)]);
  });
}, 120_000);
afterAll(async () => { await db.close(); });

describe("PR1: migrarea", () => {
  it("completează starea din evenimentele vechi, fără să numere nimic și fără să pornească setarea", async () => {
    const active = await rows(51, "olx"), expired = await rows(52, "olx");
    expect(active).toHaveLength(1);
    expect(active[0]).toMatchObject({ status: "active", counted: false, vas_uuid: "vas-51", olx_url: "https://www.olx.ro/300000051", requested_by: null });
    expect(expired).toHaveLength(1);
    expect(expired[0]).toMatchObject({ status: "expired", counted: false, olx_url: "https://www.olx.ro/300000052" });
    // Anunțul agenției și eroarea fără anunț nu au creat nimic.
    expect((await db.server<{ n: number }>("select count(*)::int n from storia_unit_promotions"))[0]!.n).toBe(2);
    expect((await db.server<{ n: number }>("select count(*)::int n from promotion_allocations"))[0]!.n).toBe(0);
    expect((await db.server<{ n: number }>("select count(*)::int n from storia_promotion_settings where agents_can_promote"))[0]!.n).toBe(0);
    expect((await db.server<{ n: number }>("select count(*)::int n from promotion_service_settings"))[0]!.n).toBe(0);
  });
  it("lucrătorul portalurilor rămâne pornit numai cât există promovări de trimis", async () => {
    await db.server("delete from worker_calls");
    await db.server("select public.portal_publish_tick()");
    expect((await db.server<{ what: string }>("select what from worker_calls"))[0]?.what).toBe("unschedule");
  });
});

describe("PR1: drepturi", () => {
  it("un tip nepermis nu poate fi trimis de nimeni, nici de administrator sau superadmin", async () => {
    for (const actor of [ADMIN, SUPER, AGENT])
      expect(await db.refusal(() => start(actor, "nepermis", [1]))).toMatch(actor === AGENT ? /nu este pornită pentru agenți/ : /nu este permis în agenție/);
  });
  it("numai administratorul agenției schimbă setarea, tipurile și numerele", async () => {
    // Agentul și administratorul altei agenții sunt refuzați de baza de date.
    for (const who of [AGENT, ADMIN_B]) {
      expect(await db.refusal(() => db.as(who, "insert into storia_promotion_settings (organization_id, agents_can_promote) values ($1,true)", [ORG_A]))).toMatch(/row-level security/);
      expect(await db.refusal(() => db.as(who, "insert into promotion_service_settings (organization_id, portal_key, service_key, enabled) values ($1,'storia_developer','olx',true)", [ORG_A]))).toMatch(/row-level security/);
      expect(await db.refusal(() => db.as(who, "insert into promotion_allocations (organization_id, portal_key, service_key, user_id, amount) values ($1,'storia_developer','olx',$2,99)", [ORG_A, AGENT]))).toMatch(/row-level security/);
    }
    await db.as(ADMIN, "insert into storia_promotion_settings (organization_id, agents_can_promote) values ($1,false)", [ORG_A]);
    await db.as(ADMIN, "insert into promotion_service_settings (organization_id, portal_key, service_key, enabled) values ($1,'storia_developer','olx',true)", [ORG_A]);
    expect(await db.as(AGENT, "update storia_promotion_settings set agents_can_promote = true where organization_id = $1 returning 1", [ORG_A])).toHaveLength(0);
    expect(await db.as(AGENT, "select agents_can_promote from storia_promotion_settings")).toEqual([{ agents_can_promote: false }]);
    expect(await db.as(AGENT_B, "select 1 from storia_promotion_settings")).toHaveLength(0);
  });
  it("administratorul promovează cu setarea pentru agenți oprită; agentul nu", async () => {
    const sent = await start(ADMIN, "olx", [1]);
    expect(sent).toMatchObject({ total: 1, duplicate: false, status: "queued" });
    expect(await db.refusal(() => start(AGENT, "olx", [2]))).toMatch(/nu este pornită pentru agenți/);
    // Consumul se numără la cel care a apăsat, nu la agentul responsabil al unității.
    expect(await used(ADMIN, "olx")).toBe(1);
    expect(await used(AGENT, "olx")).toBe(0);
  });
  it("cu setarea pornită, agentul promovează numai unitățile lui; restul sunt sărite cu motiv", async () => {
    await agentsMay(true);
    const sent = await start(AGENT, "olx", [2, 61, 81, UNPUBLISHED, WITHDRAWN, DELETED, 1, 51, 2]);
    expect(sent.total).toBe(1);
    const reason = (n: number) => sent.skipped.find((s) => s.unitId === unit(n))?.reason;
    expect(reason(61)).toBe("Poți promova numai unitățile la care ești agentul responsabil.");
    expect(reason(81)).toBe("Unitatea nu a fost găsită.");
    expect(reason(UNPUBLISHED)).toBe("Unitatea nu este publicată pe Storia.");
    expect(reason(WITHDRAWN)).toBe("Unitatea nu este publicată pe Storia.");
    expect(reason(DELETED)).toBe("Unitatea a fost ștearsă.");
    // Unitatea 1 este deja în așteptare, 51 are exportul OLX activ: nu se trimit și nu se numără din nou.
    expect(reason(1)).toBe("Promovarea este deja activă sau în așteptare pe această unitate.");
    expect(reason(51)).toBe("Promovarea este deja activă sau în așteptare pe această unitate.");
    expect(sent.skipped).toHaveLength(7);
    expect(await used(AGENT, "olx")).toBe(1);
    await agentsMay(false);
  });
  it("un cont din altă agenție sau fără agenție nu poate porni nimic aici", async () => {
    expect(await db.refusal(() => start(AGENT_B, "olx", [3]))).toMatch(/Acces refuzat/);
    expect(await db.refusal(() => start(ADMIN_B, "olx", [3]))).toMatch(/Acces refuzat/);
    // Administratorul altei agenții, în agenția lui, nu atinge unitățile acesteia.
    await allow("olx", null, ORG_B);
    const other = await start(ADMIN_B, "olx", [3, 81], { org: ORG_B });
    expect(other.total).toBe(1);
    expect(other.skipped).toEqual([{ unitId: unit(3), reason: "Unitatea nu a fost găsită." }]);
  });
  it("cererile directe către baza de date sunt refuzate", async () => {
    for (const who of [AGENT, ADMIN]) {
      expect(await db.refusal(() => db.as(who, "select public.storia_promo_start($1,$2,'olx',null,$3::uuid[],'cheie-directa-1','OLX')", [who, ORG_A, [unit(4)]]))).toMatch(/permission denied/);
      expect(await db.refusal(() => db.as(who, "select public.storia_promo_reset_usage($1,$2,$3,null)", [who, ORG_A, AGENT]))).toMatch(/permission denied/);
      expect(await db.refusal(() => db.as(who, "select public.promotion_usage_add($1,'storia_developer','olx',$2,-5)", [ORG_A, who]))).toMatch(/permission denied/);
      expect(await db.refusal(() => db.as(who, "insert into storia_unit_promotions (organization_id, unit_id, property_id, advert_uuid, promotion_code, status) values ($1,$2,$3,'x','olx','active')", [ORG_A, unit(4), id(2004)]))).toMatch(/permission denied/);
      expect(await db.refusal(() => db.as(who, "update storia_unit_promotions set status = 'active'"))).toMatch(/permission denied/);
      expect(await db.refusal(() => db.as(who, "update storia_promotion_requests set status = 'done'"))).toMatch(/permission denied/);
    }
    // Contorul nu se poate scrie din afară, nici de administrator.
    await db.as(ADMIN, "update promotion_allocations set used = 0 where organization_id = $1 and portal_key = 'storia_developer'", [ORG_A]);
    expect(await used(ADMIN, "olx")).toBe(1);
  });
  it("fiecare vede numai ce are voie", async () => {
    const seen = async (who: string) => (await db.as<{ unit_id: string }>(who, "select unit_id from storia_unit_promotions")).map((r) => r.unit_id);
    // Agentul altei agenții vede numai unitatea lui, nimic din agenția aceasta.
    expect(await seen(AGENT_B)).toEqual([unit(81)]);
    expect((await seen(ADMIN_B)).sort()).toEqual([unit(81)]);
    expect(await seen(AGENT_2)).toEqual([]);
    expect((await seen(AGENT)).length).toBeGreaterThan(0);
    expect((await seen(ADMIN)).length).toBe((await db.server("select 1 from storia_unit_promotions where organization_id = $1", [ORG_A])).length);
    // Agentul își vede cererile lui, nu și pe ale administratorului.
    expect((await db.as<{ requested_by: string }>(AGENT, "select requested_by from storia_promotion_requests")).every((r) => r.requested_by === AGENT)).toBe(true);
    expect(await db.as(AGENT_B, "select 1 from storia_promotion_requests where organization_id = $1", [ORG_A])).toHaveLength(0);
  });
});

describe("PR1: limite", () => {
  beforeAll(async () => { await agentsMay(true); });
  it("fără număr alocat, agentul are nelimitat", async () => {
    await allow("top");
    expect((await start(AGENT, "top", [10, 11, 12, 13, 14, 15])).total).toBe(6);
    expect(await used(AGENT, "top")).toBe(6);
  });
  it("0 înseamnă că agentul nu poate folosi acel tip", async () => {
    await allow("megabump");
    await allot(AGENT, "megabump", 0);
    expect(await db.refusal(() => start(AGENT, "megabump", [10], { label: "Reactualizare multiplă" }))).toMatch(/Nu ai promovări Reactualizare multiplă alocate/);
    // Administratorul nu este legat de numărul agentului.
    expect((await start(ADMIN, "megabump", [10])).total).toBe(1);
  });
  it("exact cât trebuie trece; prea puțin refuză toată cererea, cu numărul rămas", async () => {
    await allow("homepage");
    await allot(AGENT, "homepage", 3);
    expect((await start(AGENT, "homepage", [20, 21])).total).toBe(2);
    const refused = await db.refusal(() => start(AGENT, "homepage", [22, 23], { label: "Prima pagină Storia" }));
    expect(refused).toMatch(/Mai ai 1 promovări Prima pagină Storia disponibile, iar cererea are 2 unități\. Nu s-a trimis nimic\./);
    expect(await used(AGENT, "homepage")).toBe(2);
    expect(await rows(22, "homepage")).toHaveLength(0);
    expect((await start(AGENT, "homepage", [22])).total).toBe(1);
    expect(await db.refusal(() => start(AGENT, "homepage", [23]))).toMatch(/Mai ai 0 promovări/);
    // Unitățile sărite nu se numără la limită: una deja în așteptare plus una nouă cere un singur loc.
    await allot(AGENT, "homepage", 4);
    expect((await start(AGENT, "homepage", [20, 23])).total).toBe(1);
    expect(await used(AGENT, "homepage")).toBe(4);
  });
  it("două cereri pornite împreună nu depășesc numărul", async () => {
    await allow("simultan");
    await allot(AGENT, "simultan", 3);
    const outcomes = await Promise.all([[30, 31], [32, 33]].map((units) => start(AGENT, "simultan", units).then(() => "ok", (e: Error) => e.message)));
    expect(outcomes.filter((o) => o === "ok")).toHaveLength(1);
    expect(outcomes.find((o) => o !== "ok")).toMatch(/Mai ai 1 promovări/);
    expect(await used(AGENT, "simultan")).toBe(2);
  });
  it("totalul agenției îi leagă pe toți, și pe administrator", async () => {
    await allow("total", 3);
    expect((await start(AGENT, "total", [34, 35])).total).toBe(2);
    expect(await db.refusal(() => start(ADMIN, "total", [36, 37], { label: "Top" }))).toMatch(/Agenția mai are 1 promovări Top disponibile, iar cererea are 2 unități/);
    expect((await start(ADMIN, "total", [36])).total).toBe(1);
    expect(await db.refusal(() => start(AGENT_2, "total", [61]))).toMatch(/Agenția mai are 0 promovări/);
  });
  it("administratorul resetează consumul unui agent; agentul nu poate", async () => {
    expect(await db.refusal(() => db.server("select public.storia_promo_reset_usage($1,$2,$3,'total')", [AGENT, ORG_A, AGENT]))).toMatch(/Numai administratorul/);
    expect(await db.refusal(() => db.server("select public.storia_promo_reset_usage($1,$2,$3,'total')", [ADMIN_B, ORG_A, AGENT]))).toMatch(/Numai administratorul/);
    await db.server("select public.storia_promo_reset_usage($1,$2,$3,'total')", [ADMIN, ORG_A, AGENT]);
    expect(await used(AGENT, "total")).toBe(0);
    expect(await used(AGENT, "top")).toBe(6);
    // Consumul resetat eliberează și totalul agenției.
    expect((await start(AGENT_2, "total", [61])).total).toBe(1);
    const log = await db.server<{ new_values: Record<string, unknown> }>("select new_values from audit_logs where action = 'storia_promotion.usage_reset'");
    expect(log).toHaveLength(1);
  });
  it("cel mult 500 de unități și cel puțin una", async () => {
    await allow("mare");
    const many = Array.from({ length: 501 }, (_, i) => 5000 + i);
    expect(await db.refusal(() => start(ADMIN, "mare", many))).toMatch(/cel mult 500/);
    expect(await db.refusal(() => start(ADMIN, "mare", []))).toMatch(/cel puțin o unitate/);
  });
});

describe("PR1: cererea și coada, în baza de date", () => {
  it("apăsarea dublă nu creează a doua cerere și nu numără de două ori", async () => {
    await allow("dublu");
    const [a, b] = await Promise.all([start(ADMIN, "dublu", [40, 41], { key: "aceeasi-cheie-1" }), start(ADMIN, "dublu", [40, 41], { key: "aceeasi-cheie-1" })]);
    expect(a.requestId).toBe(b.requestId);
    expect([a.duplicate, b.duplicate].sort()).toEqual([false, true]);
    expect(await used(ADMIN, "dublu")).toBe(2);
    expect((await db.server("select 1 from storia_promotion_requests where promotion_code = 'dublu'"))).toHaveLength(1);
    // Aceeași cheie de la alt om este altă cerere.
    expect((await start(AGENT, "dublu", [42], { key: "aceeasi-cheie-1" })).duplicate).toBe(false);
  });
  it("oprirea dă înapoi consumul rândurilor netrimise; cine nu are voie nu poate opri", async () => {
    await db.server("update storia_unit_promotions set status = 'cancelled', counted = false where status in ('queued','sending')");
    await allow("oprire");
    const sent = await start(AGENT, "oprire", [43, 44, 45]);
    const first = await claim();
    expect(first?.unit_id).toBe(unit(43));
    await result(first!.id, "requested", "vas-43", "tx-43");
    expect(await db.refusal(() => db.server("select public.storia_promo_stop($1,$2)", [AGENT_2, sent.requestId]))).toMatch(/nu a fost găsită/);
    expect(await db.refusal(() => db.server("select public.storia_promo_stop($1,$2)", [ADMIN_B, sent.requestId]))).toMatch(/nu a fost găsită/);
    const stopped = (await db.server<{ r: { cancelled: number; status: string } }>("select public.storia_promo_stop($1,$2) r", [ADMIN, sent.requestId]))[0]!.r;
    expect(stopped).toMatchObject({ cancelled: 2, status: "stopped" });
    expect(await used(AGENT, "oprire")).toBe(1);
    expect(await claim()).toBeNull();
    const request = (await db.server<{ status: string; finished_at: string | null }>("select status, finished_at::text from storia_promotion_requests where id = $1", [sent.requestId]))[0]!;
    expect(request.status).toBe("stopped");
    expect(request.finished_at).not.toBeNull();
    // Jurnalul: cine a cerut, ce tip, câte unități, rezultatul.
    const log = await db.server<{ action: string; actor_id: string | null; new_values: Record<string, unknown> }>("select action, actor_id, new_values from audit_logs where entity_id = $1 order by created_at, action", [sent.requestId]);
    expect(log.map((l) => l.action).sort()).toEqual(["storia_promotion.finished", "storia_promotion.requested", "storia_promotion.stopped"]);
    expect(log.find((l) => l.action === "storia_promotion.requested")).toMatchObject({ actor_id: AGENT, new_values: { promotion_code: "oprire", units: 3 } });
    expect(log.find((l) => l.action === "storia_promotion.finished")?.new_values).toMatchObject({ result: { requested: 1, cancelled: 2 }, stopped: true });
  });
  it("unitatea retrasă între timp este sărită la preluare și își dă consumul înapoi", async () => {
    await allow("retrasa");
    const sent = await start(AGENT, "retrasa", [46, 47]);
    await db.server("update storia_development_units set status = 'withdrawn' where id = $1", [unit(46)]);
    const next = await claim();
    expect(next?.unit_id).toBe(unit(47));
    expect((await rows(46, "retrasa"))[0]).toMatchObject({ status: "cancelled", counted: false, message: "Unitatea nu mai este publicată pe Storia." });
    expect(await used(AGENT, "retrasa")).toBe(1);
    await result(next!.id, "refused", null, null, "Storia a refuzat promovarea: text inventat");
    expect((await rows(47, "retrasa"))[0]).toMatchObject({ status: "error", counted: false, message: "Storia a refuzat promovarea: text inventat" });
    expect(await used(AGENT, "retrasa")).toBe(0);
    expect((await db.server<{ status: string }>("select status from storia_promotion_requests where id = $1", [sent.requestId]))[0]!.status).toBe("done");
    await db.server("update storia_development_units set status = 'published' where id = $1", [unit(46)]);
  });
  it("un tip scos din cele permise nu mai pleacă nici din coadă", async () => {
    await allow("scos");
    await start(ADMIN, "scos", [48]);
    await db.server("update promotion_service_settings set enabled = false where service_key = 'scos'");
    expect(await claim()).toBeNull();
    expect((await rows(48, "scos"))[0]).toMatchObject({ status: "cancelled", message: "Tipul de promovare nu mai este permis în agenție." });
    expect(await used(ADMIN, "scos")).toBe(0);
  });
});

describe("PR1: evenimentele Storia pe unitățile din ansambluri", () => {
  beforeAll(async () => { await allow("ev"); await allow("bump"); });
  it("aplicat: promovarea cerută devine activă, cu expirarea și linkul OLX", async () => {
    await start(AGENT, "ev", [53]);
    const row = await claim();
    await result(row!.id, "requested", "vas-53", "tx-53");
    expect((await rows(53, "ev"))[0]).toMatchObject({ status: "requested", vas_uuid: "vas-53", transaction_id: "tx-53" });
    expect(await event("applied", { n: 53, code: "ev", vas: "vas-53", expires: "2099-02-01T00:00:00Z", olx: "https://www.olx.ro/300000053" })).toMatch(/active/);
    const after = await rows(53, "ev");
    expect(after).toHaveLength(1);
    expect(after[0]).toMatchObject({ status: "active", counted: true, olx_url: "https://www.olx.ro/300000053", requested_by: AGENT });
    expect(after[0]!.expires_at).toMatch(/^2099-02-01/);
    expect(await used(AGENT, "ev")).toBe(1);
  });
  it("primit de două ori nu schimbă nimic; un eveniment mai vechi este ignorat", async () => {
    expect(await event("applied", { n: 53, code: "ev", vas: "vas-53", expires: "2099-02-01T00:00:00Z" })).toMatch(/deja aplicat/);
    expect(await event("expired", { n: 53, code: "ev", vas: "vas-53", at: "2026-12-01T00:00:00Z" })).toMatch(/vechi ignorat/);
    expect(await rows(53, "ev")).toHaveLength(1);
    expect((await rows(53, "ev"))[0]!.status).toBe("active");
  });
  it("activă nu se mai trimite; după expirare sau scoatere se poate cere din nou, fără să dea consumul înapoi", async () => {
    expect((await start(AGENT, "ev", [53])).skipped[0]?.reason).toMatch(/deja activă/);
    expect(await event("expired", { n: 53, code: "ev", vas: "vas-53", at: "2026-12-22T10:00:00Z" })).toMatch(/expired/);
    expect((await rows(53, "ev"))[0]).toMatchObject({ status: "expired", counted: true });
    expect(await used(AGENT, "ev")).toBe(1);
    expect((await start(AGENT, "ev", [53])).total).toBe(1);
    const again = await claim();
    await result(again!.id, "requested", "vas-53b", "tx-53b");
    await event("applied", { n: 53, code: "ev", vas: "vas-53b", at: "2026-12-23T10:00:00Z" });
    expect(await event("removed", { n: 53, code: "ev", vas: "vas-53b", at: "2026-12-24T10:00:00Z" })).toMatch(/removed/);
    expect((await rows(53, "ev")).map((r) => r.status)).toEqual(["expired", "removed"]);
    expect(await used(AGENT, "ev")).toBe(2);
  });
  it("eroare fără identificatorul anunțului: se leagă după cerere sau după promovare și dă consumul înapoi", async () => {
    await start(AGENT, "ev", [54, 55]);
    const a = await claim(), b = await claim();
    await result(a!.id, "requested", "vas-54", "tx-54");
    await result(b!.id, "requested", "vas-55", "tx-55");
    const before = await used(AGENT, "ev");
    expect(await event("error", { tx: "tx-54", vas: "altceva", message: "Eroare inventată" })).toMatch(/eroare raportată/);
    expect(await event("error", { vas: "vas-55", tx: "alt-tx", message: "Eroare inventată" })).toMatch(/eroare raportată/);
    expect((await rows(54, "ev")).at(-1)).toMatchObject({ status: "error", counted: false, message: "Eroare inventată" });
    expect((await rows(55, "ev")).at(-1)).toMatchObject({ status: "error", counted: false });
    expect(await used(AGENT, "ev")).toBe(before - 2);
    // Aceeași eroare primită din nou nu mai dă nimic înapoi; o eroare fără legătură rămâne pe regula veche.
    await event("error", { tx: "tx-54", message: "Eroare inventată", at: "2026-12-21T10:00:01Z" });
    expect(await used(AGENT, "ev")).toBe(before - 2);
    expect(await event("error", { vas: "necunoscut", tx: "necunoscut" })).toBeNull();
  });
  it("eroarea sosită înaintea răspunsului la trimitere se leagă când răspunsul este scris", async () => {
    await start(AGENT, "ev", [56]);
    const row = await claim();
    const before = await used(AGENT, "ev");
    expect(await event("error", { vas: "vas-56", tx: "tx-ev-56" })).toBeNull();
    await db.server("insert into portal_webhook_events (portal, parsed_payload, processed) values ('storia', $1, true)", [JSON.stringify(vasEvent("applied_error", { vas: "vas-56", error: "Refuz inventat" }))]);
    await result(row!.id, "requested", "vas-56", "tx-56");
    expect((await rows(56, "ev"))[0]).toMatchObject({ status: "error", counted: false, message: "Refuz inventat" });
    expect(await used(AGENT, "ev")).toBe(before - 1);
  });
  it("aplicat sosit înaintea răspunsului la trimitere: rămâne activă, cu identificatorii completați", async () => {
    await start(AGENT, "ev", [57]);
    const row = await claim();
    expect(await event("applied", { n: 57, code: "ev", vas: "vas-57" })).toMatch(/active/);
    await result(row!.id, "requested", "vas-57", "tx-57");
    const after = await rows(57, "ev");
    expect(after).toHaveLength(1);
    expect(after[0]).toMatchObject({ status: "active", vas_uuid: "vas-57", transaction_id: "tx-57", counted: true });
  });
  it("promovarea pornită în afara Habitoo se arată, dar nu se numără", async () => {
    const before = await used(AGENT, "ev");
    expect(await event("applied", { n: 58, code: "ev", vas: "vas-extern" })).toMatch(/neînregistrată/);
    expect((await rows(58, "ev"))[0]).toMatchObject({ status: "active", counted: false, requested_by: null });
    expect(await used(AGENT, "ev")).toBe(before);
  });
  it("reactualizarea se poate cere din nou după ce cea anterioară s-a încheiat", async () => {
    await start(AGENT, "bump", [59]);
    expect((await start(AGENT, "bump", [59])).skipped[0]?.reason).toMatch(/în așteptare/);
    const row = await claim();
    await result(row!.id, "requested", "vas-59", "tx-59");
    expect((await start(AGENT, "bump", [59])).total).toBe(0);
    await event("applied", { n: 59, code: "bump", vas: "vas-59" });
    expect((await start(AGENT, "bump", [59])).total).toBe(1);
    expect(await used(AGENT, "bump")).toBe(2);
  });
  it("anunțurile agenției nu sunt atinse: evenimentul lor nu este al unei unități", async () => {
    expect(await event("applied", { code: "olx", vas: "vas-x" })).toBeNull();
    expect((await db.server<{ r: string | null }>("select public.storia_promo_apply_event('bbbbbbbb-0000-4000-8000-000000000001','olx','applied','v',null,now(),now(),null,null,null,null) r"))[0]!.r).toBeNull();
  });
});
