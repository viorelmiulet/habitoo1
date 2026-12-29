// PR2 — operațiile de server folosite de ecranele de promovare, peste migrările reale, pe o bază de probă (PGlite).
// Numai date inventate; Storia este înlocuită cu un răspuns fix pentru lista tipurilor și nu primește nicio promovare.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ADMIN, ADMIN_B, AGENT, AGENT_2, AGENT_B, ORG_A, ORG_B, UNPUBLISHED, WITHDRAWN, advert, id, openPr1Db, property, seedWorld, unit, type Pr1Db } from "./pr1-db";

type Row = Record<string, unknown>;
const state = vi.hoisted(() => ({ db: null as unknown, storiaCalls: [] as { method: string; path: string }[], scope: "" }));
let db: Pr1Db;
const DEV = id(30);

/** Clientul bazei de date, cât folosesc operațiile: citiri filtrate, scrieri cu „on conflict” și funcții; `uid` = cu drepturile utilizatorului. */
function client(uid: string | null) {
  // Datele ajung ca text, ca prin API-ul real.
  const run = async <T = Row>(text: string, params: unknown[]) => JSON.parse(JSON.stringify(await (uid ? db.as<T>(uid, text, params) : db.server<T>(text, params)))) as T[];
  const wrap = async <T>(work: () => Promise<T>) => {
    try { return { data: await work(), error: null }; } catch (e) { return { data: null, error: { message: e instanceof Error ? e.message : String(e) } }; }
  };
  return {
    rpc: (name: string, args: Row = {}) => wrap(async () => {
      const keys = Object.keys(args);
      const rows = await run<{ r: unknown }>(`select public.${name}(${keys.map((k, i) => `${k} => $${i + 1}`).join(", ")}) as r`, keys.map((k) => args[k]));
      return rows[0]?.r ?? null;
    }),
    from: (table: string) => {
      const where: string[] = [], params: unknown[] = [];
      let cols = "*", tail = "", write: { rows: Row[]; conflict: string | null } | null = null;
      const cond = (sql: string, value: unknown) => { params.push(value); where.push(sql.replace("?", `$${params.length}`)); };
      const exec = () => wrap(async () => {
        if (write) {
          const keys = Object.keys(write.rows[0] ?? {}), values: unknown[] = [];
          const tuples = write.rows.map((r) => `(${keys.map((k) => { const v = r[k]; const json = v !== null && typeof v === "object"; values.push(json ? JSON.stringify(v) : v); return `$${values.length}${json ? "::jsonb" : ""}`; }).join(", ")})`);
          const conflict = write.conflict ? ` on conflict (${write.conflict}) do update set ${keys.map((k) => `${k} = excluded.${k}`).join(", ")}` : "";
          return run(`insert into public.${table} (${keys.join(", ")}) values ${tuples.join(", ")}${conflict}`, values);
        }
        return run(`select ${cols} from public.${table}${where.length ? ` where ${where.join(" and ")}` : ""}${tail}`, params);
      });
      const q = {
        select: (c = "*") => { cols = c; return q; },
        eq: (k: string, v: unknown) => { cond(`${k}::text = ?::text`, String(v)); return q; },
        neq: (k: string, v: unknown) => { cond(`${k}::text <> ?::text`, String(v)); return q; },
        in: (k: string, v: unknown[]) => { cond(`${k}::text = any(?::text[])`, v.map(String)); return q; },
        is: (k: string, v: null) => { where.push(`${k} is ${v === null ? "null" : "not null"}`); return q; },
        order: (k: string, o?: { ascending?: boolean }) => { tail += `${tail.includes("order by") ? "," : " order by"} ${k} ${o?.ascending === false ? "desc" : "asc"}`; return q; },
        limit: (n: number) => { tail += ` limit ${n}`; return q; },
        range: (a: number, b: number) => { tail += ` limit ${b - a + 1} offset ${a}`; return q; },
        upsert: (rows: Row | Row[], o: { onConflict: string }) => { write = { rows: Array.isArray(rows) ? rows : [rows], conflict: o.onConflict }; return q; },
        insert: (rows: Row | Row[]) => { write = { rows: Array.isArray(rows) ? rows : [rows], conflict: null }; return q; },
        maybeSingle: async () => { const r = await exec(); return { data: (r.data as Row[] | null)?.[0] ?? null, error: r.error }; },
        then: (resolve: (r: unknown) => unknown, reject?: (e: unknown) => unknown) => exec().then(resolve, reject),
      };
      return q;
    },
  };
}

vi.mock("@/integrations/supabase/client.server", () => ({ get supabaseAdmin() { return client(null); } }));
vi.mock("@/lib/portals.functions", () => ({
  // Aceeași regulă ca în aplicație: superadminul alege agenția; ceilalți lucrează numai în agenția lor.
  resolvePublishingOrg: async (context: { userId: string }, requested?: string) => {
    const roles = await db.server<{ role: string; organization_id: string | null }>("select role::text, organization_id from user_roles where user_id = $1", [context.userId]);
    if (roles.some((r) => r.role === "superadmin")) { if (!requested) throw new Error("Alege agenția."); return { organizationId: requested, superadmin: true, agentOnly: false }; }
    const org = (await db.server<{ organization_id: string | null }>("select organization_id from profiles where id = $1", [context.userId]))[0]?.organization_id;
    if (!org) throw new Error("Contul nu este asociat unei agenții.");
    return { organizationId: org, superadmin: false, agentOnly: !roles.some((r) => r.role === "agency_admin" && r.organization_id === org) };
  },
}));
vi.mock("./oauth.server", () => ({
  olxAuthorizedRequest: async (_org: string, method: string, path: string) => {
    state.storiaCalls.push({ method, path });
    return { status: 200, body: { data: [
      { promotion_code: "olx", account_type: ["developer"], promotion_description: "Export pe OLX" },
      { promotion_code: "bump", account_type: ["developer", "agency"] },
      { promotion_code: "top", account_type: "developer", duration_days: [7, 14] },
      { promotion_code: "homepage", account_type: ["agency"] },
    ] } };
  },
}));

import {
  getStoriaPromotionRequestCore, getStoriaPromotionSettingsCore, listStoriaPromotionUnitsCore, previewStoriaPromotionCore, resetStoriaPromotionUsageCore,
  saveStoriaPromotionSettingsCore, startStoriaPromotionCore, stopStoriaPromotionCore, type PromotionContext,
} from "./promotions.server";
import { STORIA_PROMO_FORBIDDEN } from "./promotions";
import { STORIA_PROMO_NOT_RESPONSIBLE, progressSummary, startButtonLabel } from "./promotions-view";

const as = (uid: string) => ({ supabase: client(uid), userId: uid }) as unknown as PromotionContext;
const refusal = async (work: () => Promise<unknown>) => { try { await work(); } catch (e) { return e instanceof Error ? e.message : String(e); } return ""; };
let keys = 0;
const key = () => `cheie-ecran-${++keys}`;
let next = 1;
/** Unități publicate ale agentului, nefolosite încă de alt test. */
const fresh = (n: number) => Array.from({ length: n }, () => unit(next++));
const RENT_UNIT = id(1500);
const allow = (code: string, cap: number | null = null) =>
  db.server("insert into promotion_service_settings (organization_id, portal_key, service_key, enabled, agency_cap) values ($1,'storia_developer',$2,true,$3) on conflict (organization_id, portal_key, service_key) do update set enabled = true, agency_cap = excluded.agency_cap", [ORG_A, code, cap]);
const allot = (user: string, code: string, amount: number | null) =>
  db.server("insert into promotion_allocations (organization_id, portal_key, service_key, user_id, amount) values ($1,'storia_developer',$2,$3,$4) on conflict (organization_id, portal_key, service_key, user_id) do update set amount = excluded.amount", [ORG_A, code, user, amount]);
const agentsMay = (on: boolean) =>
  db.server("insert into storia_promotion_settings (organization_id, agents_can_promote) values ($1,$2) on conflict (organization_id) do update set agents_can_promote = excluded.agents_can_promote", [ORG_A, on]);
const used = async (user: string, code: string) =>
  (await db.server<{ used: number }>("select used from promotion_allocations where organization_id=$1 and portal_key='storia_developer' and service_key=$2 and user_id=$3", [ORG_A, code, user]))[0]?.used ?? 0;
const requestRows = async (requestId: string) => (await db.server<{ n: number }>("select count(*)::int n from storia_unit_promotions where request_id = $1", [requestId]))[0]!.n;
const requests = async () => (await db.server<{ n: number }>("select count(*)::int n from storia_promotion_requests"))[0]!.n;
const claim = async () => (await db.server<{ id: string; unit_id: string }>("select id, unit_id from public.storia_promo_claim()"))[0]!;
const result = (rowId: string, outcome: string, message: string | null = null) => db.server("select public.storia_promo_result($1,$2,$3,null,$4,null)", [rowId, outcome, outcome === "requested" ? `vas-${rowId.slice(0, 8)}` : null, message]);
const scope = (value: string | null, status = "connected") =>
  db.server("update portal_connections set status = $2, settings = $3::jsonb where organization_id = $1 and portal = 'storia_developer'", [ORG_A, status, JSON.stringify(value === null ? {} : { oauth: { scope: value } })]);

beforeAll(async () => {
  db = await openPr1Db(seedWorld);
  state.db = db;
  await db.pg.exec(`
    create table public.developments (id uuid primary key, organization_id uuid not null);
    grant select on public.developments, public.storia_development_units, public.profiles to authenticated;
    insert into developments (id, organization_id) values ('${DEV}','${ORG_A}');
    alter table public.properties add column reference text, add column title text;
    update properties set reference = 'HB-' || right(id::text, 4), title = 'Apartament inventat ' || right(id::text, 2);
    insert into storia_development_units (id, development_id, property_id, organization_id, transaction_kind, external_uuid, status)
      values ('${RENT_UNIT}','${DEV}','${property(1)}','${ORG_A}','rent','cccccccc-0000-4000-8000-000000000001','published');
    update storia_development_units set status = 'error', last_error = 'Eroare inventată la publicare' where id = '${unit(60)}';
  `);
}, 120_000);
afterAll(async () => { await db.close(); });
beforeEach(async () => {
  state.storiaCalls.length = 0;
  await db.server("update storia_unit_promotions set status = 'cancelled', counted = false where status in ('queued','sending')");
  await db.server("update storia_promotion_requests set status = 'done', finished_at = now() where status in ('queued','running')");
  await db.server("delete from promotion_allocations");
  await db.server("delete from promotion_service_settings");
  await db.server("delete from platform_settings");
  await agentsMay(false);
  await scope("read:adverts write:adverts write:vas read:vas");
});

describe("PR2: setările, cum le vede fiecare", () => {
  it("administratorul vede tipurile Storia, totalul agenției și numerele fiecărui agent; nimic nu este pornit implicit", async () => {
    const view = await getStoriaPromotionSettingsCore(as(ADMIN), {});
    expect(view).toMatchObject({ canManage: true, connected: true, hasPromotionRight: true, agentsCanPromote: false });
    // Numai tipurile contului de dezvoltator, cu numele din Habitoo.
    expect(view.types.map((t) => [t.code, t.label, t.enabled])).toEqual([["olx", "OLX", false], ["bump", "Reactualizare", false], ["top", "Top", false]]);
    expect(view.agents.map((a) => a.name)).toEqual(["Administrator Inventat", "Agent Inventat", "Coleg Inventat"]);
    expect(view.agents.find((a) => a.userId === AGENT)!.cells["olx"]).toEqual({ amount: null, used: 0 });
    expect(state.storiaCalls.every((c) => c.method === "GET")).toBe(true);
  });
  it("agentul vede numai tipurile permise și alocate lui, fără numerele colegilor, și știe cui să se adreseze", async () => {
    await allow("olx"); await allow("bump"); await allot(AGENT, "bump", 0); await allot(AGENT_2, "olx", 9);
    const view = await getStoriaPromotionSettingsCore(as(AGENT), {});
    expect(view).toMatchObject({ canManage: false, agentsCanPromote: false, agents: [], contacts: ["Administrator Inventat"] });
    expect(view.types.map((t) => t.code)).toEqual(["olx"]);
    expect(view.types[0]).not.toHaveProperty("agencyTotal");
    expect(JSON.stringify(view)).not.toContain("Coleg Inventat");
  });
  it("altă agenție își vede numai propriile setări", async () => {
    await allow("olx", 40); await agentsMay(true);
    const view = await getStoriaPromotionSettingsCore(as(ADMIN_B), { organizationId: ORG_A });
    expect(view.organizationId).toBe(ORG_B);
    expect(view.agentsCanPromote).toBe(false);
    expect(view.types.every((t) => !t.enabled)).toBe(true);
    expect(view.agents.map((a) => a.name)).toEqual(["Administrator B", "Agent B"]);
  });
  it("fără cont de dezvoltator sau fără dreptul de promovare, ecranul află ce lipsește", async () => {
    await scope("read:adverts write:adverts");
    expect(await getStoriaPromotionSettingsCore(as(ADMIN), {})).toMatchObject({ connected: true, hasPromotionRight: false });
    await scope(null, "disconnected");
    state.storiaCalls.length = 0;
    expect(await getStoriaPromotionSettingsCore(as(ADMIN), {})).toMatchObject({ connected: false });
    // Fără cont nu se întreabă Storia.
    expect(state.storiaCalls).toHaveLength(0);
  });
});

describe("PR2: salvarea și resetarea", () => {
  it("administratorul salvează; câmpul gol rămâne „nelimitat”; agentul și un om din altă agenție sunt refuzați", async () => {
    const input = { agentsCanPromote: false, types: [{ code: "olx", enabled: true, agencyTotal: null }, { code: "bump", enabled: true, agencyTotal: 30 }],
      allocations: [{ userId: AGENT, code: "olx", amount: null }, { userId: AGENT, code: "bump", amount: 5 }] };
    expect(await refusal(() => saveStoriaPromotionSettingsCore(as(AGENT), input))).toBe("Numai administratorul agenției poate schimba promovările.");
    expect(await refusal(() => saveStoriaPromotionSettingsCore(as(ADMIN), { ...input, allocations: [{ userId: AGENT_B, code: "olx", amount: 1 }] }))).toBe("Un agent din listă nu face parte din agenție.");
    expect((await db.server("select 1 from promotion_service_settings")).length).toBe(0);
    expect(await saveStoriaPromotionSettingsCore(as(ADMIN), input)).toEqual({ ok: true });
    const view = await getStoriaPromotionSettingsCore(as(ADMIN), {});
    expect(view.agentsCanPromote).toBe(false);
    expect(view.types.find((t) => t.code === "olx")).toMatchObject({ enabled: true, agencyTotal: null, remaining: null });
    expect(view.types.find((t) => t.code === "bump")).toMatchObject({ enabled: true, agencyTotal: 30, agencyUsed: 0, remaining: 30 });
    expect(view.agents.find((a) => a.userId === AGENT)!.cells).toMatchObject({ olx: { amount: null, used: 0 }, bump: { amount: 5, used: 0 } });
    // Un tip pe care Storia nu îl are în listă nu poate fi permis.
    expect(await refusal(() => saveStoriaPromotionSettingsCore(as(ADMIN), { agentsCanPromote: false, types: [{ code: "homepage", enabled: true, agencyTotal: null }], allocations: [] })))
      .toBe("Prima pagină Storia: tipul nu mai este disponibil la Storia.");
  });
  it("resetarea aduce consumul agentului la zero și scade promovările folosite din totalul agenției", async () => {
    await allow("olx", 20); await agentsMay(true); await allot(AGENT, "olx", 5);
    await startStoriaPromotionCore(as(AGENT), { unitIds: fresh(3), code: "olx", key: key() });
    await startStoriaPromotionCore(as(ADMIN), { unitIds: [unit(61)], code: "olx", key: key() });
    const before = await getStoriaPromotionSettingsCore(as(ADMIN), {});
    expect(before.types.find((t) => t.code === "olx")).toMatchObject({ agencyTotal: 20, agencyUsed: 4 });
    expect(before.agents.find((a) => a.userId === AGENT)!.cells["olx"]).toEqual({ amount: 5, used: 3 });
    expect(await refusal(() => resetStoriaPromotionUsageCore(as(AGENT), { userId: AGENT, code: "olx" }))).toBe("Numai administratorul agenției poate reseta consumul.");
    expect(await refusal(() => resetStoriaPromotionUsageCore(as(ADMIN_B), { organizationId: ORG_A, userId: AGENT, code: "olx" }))).toBe("");
    expect(await used(AGENT, "olx")).toBe(3);
    await resetStoriaPromotionUsageCore(as(ADMIN), { userId: AGENT, code: "olx" });
    const after = await getStoriaPromotionSettingsCore(as(ADMIN), {});
    expect(after.types.find((t) => t.code === "olx")).toMatchObject({ agencyUsed: 1, remaining: 19 });
    expect(after.agents.find((a) => a.userId === AGENT)!.cells["olx"]).toEqual({ amount: 5, used: 0 });
  });
});

describe("PR2: pasul de verificare și pornirea", () => {
  const both = async (actor: string, input: { unitIds: string[]; code: string; durationDays?: number }) => {
    const before = await requests();
    const preview = await previewStoriaPromotionCore(as(actor), input);
    const refused = await refusal(() => startStoriaPromotionCore(as(actor), { ...input, key: key() }));
    return { preview, refused, created: (await requests()) - before };
  };

  it("promovare oprită pentru agenți: agentul află motivul, administratorul poate promova", async () => {
    await allow("olx");
    const units = fresh(2);
    const agent = await both(AGENT, { unitIds: units, code: "olx" });
    expect(agent.preview.blocked).toBe("Promovarea din Habitoo nu este pornită pentru agenți. Cere administratorului agenției.");
    expect(agent.refused).toBe(agent.preview.blocked);
    expect(agent.created).toBe(0);
    const admin = await previewStoriaPromotionCore(as(ADMIN), { unitIds: units, code: "olx" });
    expect(admin).toMatchObject({ total: 2, blocked: null, skipped: [], remainingBefore: null, remainingAfter: null });
  });
  it("agent fără număr: nelimitat; verificarea nu scrie nimic și nu trimite nimic la Storia", async () => {
    await allow("olx"); await agentsMay(true);
    const before = await requests();
    const preview = await previewStoriaPromotionCore(as(AGENT), { unitIds: fresh(4), code: "olx" });
    expect(preview).toMatchObject({ label: "OLX", total: 4, blocked: null, remainingBefore: null, remainingAfter: null });
    expect(await requests()).toBe(before);
    expect((await db.server("select 1 from storia_unit_promotions where status in ('queued','sending')")).length).toBe(0);
    expect(await used(AGENT, "olx")).toBe(0);
    expect(state.storiaCalls.every((c) => c.method === "GET" && c.path.startsWith("/taxonomy/"))).toBe(true);
  });
  it("unitățile sărite au motivul lor; un apartament cu două anunțuri numără două; numărul de pe buton este numărul cererilor create", async () => {
    await allow("olx", 50); await agentsMay(true); await allot(AGENT, "olx", 10);
    const own = fresh(2);
    const ids = [unit(1), RENT_UNIT, ...own.filter((u) => u !== unit(1)), unit(61), unit(UNPUBLISHED), unit(WITHDRAWN), unit(81)];
    next = Math.max(next, 2);
    const unique = [...new Set(ids)];
    const preview = await previewStoriaPromotionCore(as(AGENT), { unitIds: unique, code: "olx" });
    const accepted = unique.length - 4;
    expect(preview.total).toBe(accepted);
    expect(preview.skipped).toEqual([
      { unitId: unit(61), reason: STORIA_PROMO_NOT_RESPONSIBLE },
      { unitId: unit(UNPUBLISHED), reason: "Unitatea nu este publicată pe Storia." },
      { unitId: unit(WITHDRAWN), reason: "Unitatea nu este publicată pe Storia." },
      { unitId: unit(81), reason: "Unitatea nu a fost găsită." },
    ]);
    expect(preview).toMatchObject({ remainingBefore: 10, remainingAfter: 10 - accepted, blocked: null });
    expect(startButtonLabel(preview.total, preview.label)).toBe(`Promovează ${accepted} anunțuri – OLX`);
    const started = await startStoriaPromotionCore(as(AGENT), { unitIds: unique, code: "olx", key: key() });
    expect(started.total).toBe(preview.total);
    expect(await requestRows(started.requestId)).toBe(preview.total);
    expect(started.skipped).toEqual(preview.skipped);
    // Vânzarea și închirierea aceluiași apartament sunt două anunțuri, deci două promovări.
    expect((await db.server("select 1 from storia_unit_promotions where request_id = $1 and property_id = $2", [started.requestId, property(1)])).length).toBe(2);
    expect(await used(AGENT, "olx")).toBe(accepted);
    // A doua verificare pe aceleași anunțuri: toate sunt deja în așteptare.
    const again = await previewStoriaPromotionCore(as(AGENT), { unitIds: [unit(1), RENT_UNIT], code: "olx" });
    expect(again).toMatchObject({ total: 0, blocked: null });
    expect(again.skipped.every((s) => s.reason === "Promovarea este deja activă sau în așteptare pe această unitate.")).toBe(true);
  });
  it("număr epuizat: verificarea spune câte au rămas, cu același text ca refuzul pornirii, și nu se trimite nimic", async () => {
    await allow("bump"); await agentsMay(true); await allot(AGENT, "bump", 3);
    await startStoriaPromotionCore(as(AGENT), { unitIds: fresh(2), code: "bump", key: key() });
    const over = await both(AGENT, { unitIds: fresh(2), code: "bump" });
    expect(over.preview).toMatchObject({ total: 2, remainingBefore: 1, remainingAfter: 0 });
    expect(over.preview.blocked).toBe("Mai ai 1 promovări Reactualizare disponibile, iar cererea are 2 unități. Nu s-a trimis nimic.");
    expect(over.refused).toBe(over.preview.blocked);
    expect(over.created).toBe(0);
    expect(await used(AGENT, "bump")).toBe(2);
    expect((await getStoriaPromotionSettingsCore(as(AGENT), {})).types.find((t) => t.code === "bump")!.remaining).toBe(1);
    // Totalul agenției îl leagă și pe administrator.
    await allow("bump", 2);
    const admin = await both(ADMIN, { unitIds: fresh(1), code: "bump" });
    expect(admin.preview.blocked).toBe("Agenția mai are 0 promovări Reactualizare disponibile, iar cererea are 1 unități. Nu s-a trimis nimic.");
    expect(admin.refused).toBe(admin.preview.blocked);
  });
  it("tip nealocat agentului (0) și tip nepermis în agenție: refuzate, cu motivul", async () => {
    await allow("top"); await agentsMay(true); await allot(AGENT, "top", 0);
    const zero = await both(AGENT, { unitIds: fresh(1), code: "top", durationDays: 7 });
    expect(zero.preview.blocked).toBe("Nu ai promovări Top alocate. Cere administratorului agenției.");
    expect(zero.refused).toBe(zero.preview.blocked);
    const off = await both(AGENT, { unitIds: fresh(1), code: "bump" });
    expect(off.preview.blocked).toBe("Acest tip de promovare nu este permis în agenție.");
    expect(off.refused).toBe(off.preview.blocked);
    // Durata se alege numai unde Storia o cere.
    const noDuration = await both(ADMIN, { unitIds: fresh(1), code: "top" });
    expect(noDuration.preview.blocked).toBe("Alege durata promovării Top: 7, 14 zile.");
    expect(noDuration.refused).toBe(noDuration.preview.blocked);
    expect(zero.created + off.created + noDuration.created).toBe(0);
  });
  it("altă agenție: nu poate verifica, porni sau vedea anunțurile acestei agenții", async () => {
    await allow("olx"); await agentsMay(true);
    await db.server("insert into promotion_service_settings (organization_id, portal_key, service_key, enabled) values ($1,'storia_developer','olx',true)", [ORG_B]);
    const units = fresh(2);
    const preview = await previewStoriaPromotionCore(as(ADMIN_B), { organizationId: ORG_A, unitIds: units, code: "olx" });
    expect(preview.total).toBe(0);
    expect(preview.skipped.map((s) => s.reason)).toEqual(["Unitatea nu a fost găsită.", "Unitatea nu a fost găsită."]);
    const started = await startStoriaPromotionCore(as(ADMIN_B), { organizationId: ORG_A, unitIds: units, code: "olx", key: key() });
    expect(started.total).toBe(0);
    expect(await requestRows(started.requestId)).toBe(0);
    expect(await refusal(() => listStoriaPromotionUnitsCore(as(AGENT_B), { developmentId: DEV }))).toBe("Ansamblul nu a fost găsit.");
    expect(await refusal(() => getStoriaPromotionRequestCore(as(AGENT_B), { requestId: started.requestId }))).toBe("Cererea nu a fost găsită.");
  });
  it("lipsa dreptului de promovare: verificarea și pornirea spun același lucru, fără nicio cerere", async () => {
    await allow("olx"); await scope("read:adverts write:adverts");
    const out = await both(ADMIN, { unitIds: fresh(1), code: "olx" });
    expect(out.preview.blocked).toBe(STORIA_PROMO_FORBIDDEN);
    expect(out.refused).toBe(STORIA_PROMO_FORBIDDEN);
    expect(out.created).toBe(0);
    await scope(null, "disconnected");
    const gone = await both(ADMIN, { unitIds: fresh(1), code: "olx" });
    expect(gone.preview.blocked).toBe("Contul de dezvoltator Storia nu este conectat. Conectează-l din Integrări.");
    expect(gone.refused).toBe(gone.preview.blocked);
    expect(gone.created).toBe(0);
  });
  it("dublu clic: aceeași apăsare trimisă de două ori creează o singură cerere și numără o singură dată", async () => {
    await allow("olx"); await agentsMay(true); await allot(AGENT, "olx", 10);
    const input = { unitIds: fresh(3), code: "olx", key: key() };
    const [a, b] = await Promise.all([startStoriaPromotionCore(as(AGENT), input), startStoriaPromotionCore(as(AGENT), input)]);
    expect(a.requestId).toBe(b.requestId);
    expect([a.duplicate, b.duplicate].sort()).toEqual([false, true]);
    expect(await requestRows(a.requestId)).toBe(3);
    expect(await used(AGENT, "olx")).toBe(3);
  });
});

describe("PR2: progresul, oprirea și erorile", () => {
  it("oprire la jumătate: cele nepornite nu mai pleacă și își dau numărul înapoi; cele trimise rămân", async () => {
    await allow("olx"); await agentsMay(true); await allot(AGENT, "olx", 10);
    const started = await startStoriaPromotionCore(as(AGENT), { unitIds: fresh(4), code: "olx", key: key() });
    for (let i = 0; i < 2; i++) await result((await claim()).id, "requested");
    const running = await getStoriaPromotionRequestCore(as(AGENT), { requestId: started.requestId });
    expect(progressSummary(running)).toMatchObject({ running: true, canStop: true, done: 2, percent: 50, succeeded: 2, failed: 0, notSent: 0 });
    // Colegul nu poate opri cererea altcuiva.
    expect(await refusal(() => stopStoriaPromotionCore(as(AGENT_2), { requestId: started.requestId }))).toBe("Cererea nu a fost găsită.");
    expect(await stopStoriaPromotionCore(as(AGENT), { requestId: started.requestId })).toMatchObject({ status: "stopped", cancelled: 2 });
    const stopped = await getStoriaPromotionRequestCore(as(AGENT), { requestId: started.requestId });
    const summary = progressSummary(stopped);
    expect(summary).toMatchObject({ running: false, canStop: false, succeeded: 2, failed: 0, notSent: 2, headline: "Promovarea a fost oprită." });
    expect(summary.reasons).toEqual([{ reason: "Oprită înainte de trimitere.", unitIds: expect.any(Array) }]);
    expect(await used(AGENT, "olx")).toBe(2);
    // O a doua apăsare pe „Oprește” nu mai schimbă nimic.
    expect(await stopStoriaPromotionCore(as(AGENT), { requestId: started.requestId })).toMatchObject({ cancelled: 0 });
    expect(await used(AGENT, "olx")).toBe(2);
  });
  it("eroare de la Storia pe o singură unitate: restul reușesc, eroarea apare cu textul ei și numărul se dă înapoi", async () => {
    await allow("olx"); await agentsMay(true); await allot(AGENT, "olx", 10);
    const units = fresh(3);
    const started = await startStoriaPromotionCore(as(AGENT), { unitIds: units, code: "olx", key: key() });
    await result((await claim()).id, "requested");
    const failed = await claim();
    await result(failed.id, "refused", "Storia a refuzat promovarea (HTTP 422): motiv inventat");
    await result((await claim()).id, "requested");
    const done = await getStoriaPromotionRequestCore(as(AGENT), { requestId: started.requestId });
    const summary = progressSummary(done);
    expect(summary).toMatchObject({ running: false, succeeded: 2, failed: 1, notSent: 0, headline: "Promovarea s-a încheiat." });
    expect(summary.reasons).toEqual([{ reason: "Storia a refuzat promovarea (HTTP 422): motiv inventat", unitIds: [failed.unit_id] }]);
    expect(await used(AGENT, "olx")).toBe(2);
    const list = await listStoriaPromotionUnitsCore(as(AGENT), { developmentId: DEV });
    expect(list.units.find((u) => u.unitId === failed.unit_id)!.promotions).toEqual([expect.objectContaining({ code: "olx", state: "error", message: "Storia a refuzat promovarea (HTTP 422): motiv inventat" })]);
    expect(list.units.find((u) => u.unitId === units.find((x) => x !== failed.unit_id))!.promotions[0]).toMatchObject({ state: "requested", stateLabel: "Cerută", message: null });
  });
});

describe("PR2: anunțurile ansamblului", () => {
  it("un rând pe anunț, cu promovarea activă, expirarea și motivul pentru care un anunț nepublicat nu se poate promova", async () => {
    const olx = unit(next++), expired = unit(next++);
    await db.server("select public.storia_promo_apply_event($1,'olx','applied','vas-a',null,now(),now(),'2099-01-01T00:00:00Z','https://www.olx.ro/inventat',null,null)", [advert(Number(olx.slice(-4)) - 1000)]);
    await db.server("select public.storia_promo_apply_event($1,'olx','applied','vas-b',null,now() - interval '40 days',now() - interval '40 days',now() - interval '10 days',null,null,null)", [advert(Number(expired.slice(-4)) - 1000)]);
    const admin = await listStoriaPromotionUnitsCore(as(ADMIN), { developmentId: DEV });
    expect(admin.agentOnly).toBe(false);
    // Proprietatea 1 are două anunțuri; unitatea ștearsă nu apare.
    expect(admin.units.filter((u) => u.propertyId === property(1)).map((u) => u.transaction)).toEqual(["rent", "sale"]);
    expect(admin.units.some((u) => u.propertyId === property(93))).toBe(false);
    expect(admin.units.find((u) => u.unitId === olx)).toMatchObject({ blockedReason: null, olxExpired: false, promotions: [{ code: "olx", label: "OLX", state: "active", stateLabel: "Activă", expiresAt: expect.stringContaining("2099") }] });
    expect(admin.units.find((u) => u.unitId === expired)).toMatchObject({ olxExpired: true, promotions: [{ state: "expired", stateLabel: "Expirată" }] });
    expect(admin.units.find((u) => u.unitId === unit(UNPUBLISHED))!.blockedReason).toBe("Anunțul nu este încă publicat pe Storia. Se poate promova după ce Storia confirmă publicarea.");
    expect(admin.units.find((u) => u.unitId === unit(WITHDRAWN))!.blockedReason).toBe("Anunțul este retras de pe Storia. Republică-l ca să îl poți promova.");
    expect(admin.units.find((u) => u.unitId === unit(60))!.blockedReason).toBe("Publicarea pe Storia a eșuat: Eroare inventată la publicare Anunțul nu se poate promova până nu este publicat.");
    // Agentul vede numai unitățile lui.
    const agent = await listStoriaPromotionUnitsCore(as(AGENT), { developmentId: DEV });
    expect(agent.agentOnly).toBe(true);
    expect(agent.units.some((u) => u.unitId === unit(61))).toBe(false);
    expect(agent.units.length).toBe(admin.units.length - 10);
    // Colegul nu vede cererile agentului.
    expect((await listStoriaPromotionUnitsCore(as(AGENT_2), { developmentId: DEV })).units.every((u) => u.promotions.length === 0)).toBe(true);
  });
});
