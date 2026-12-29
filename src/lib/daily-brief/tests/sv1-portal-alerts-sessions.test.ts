/**
 * SV1 — verificarea alertelor cu două sesiuni adevărate: un rând blocat de altcineva este sărit și reluat, iar o salvare
 * din aceeași agenție trece în timpul verificării, pentru că fiecare lot se confirmă separat. PostgreSQL local, temporar,
 * cu migrările reale și date inventate; fără o instalare găsită, testele se sar.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type postgres from "postgres";
import { ORG, SV1_BASE, sv1Migration, sv1OldMigrations, sv1SeedSql } from "./sv1-db";
import { startSv1Pg, sv1PgBin, type Sv1Pg } from "./sv1-pg";

const bin = sv1PgBin();
const FAILING = 3000;
const failingPub = (n: number) => `00000000-0000-4000-b000-${String(n).padStart(12, "0")}`;
const failingProperty = (n: number) => `00000000-0000-4000-a000-${String(n).padStart(12, "0")}`;
const RESET = `ALTER TABLE public.portal_publications DISABLE TRIGGER USER;
UPDATE public.portal_publications SET alert_error_key=NULL,alert_since=NULL,alert_last_at=NULL,alert_operation=NULL,alert_temporary=false,alert_message=NULL WHERE id::text LIKE '00000000-0000-4000-b000-%';
ALTER TABLE public.portal_publications ENABLE TRIGGER USER;
DELETE FROM public.notifications WHERE portal_property_id::text LIKE '00000000-0000-4000-a000-%';
UPDATE public.portal_alert_reconcile_state SET cursor_id=NULL,pass_rows=0;
TRUNCATE public.partner_api_sync_queue;`;

describe.skipIf(!bin)("verificarea alertelor, cu două sesiuni", () => {
  let pg: Sv1Pg;
  let checker: postgres.Sql, agent: postgres.Sql;
  const one = async <T>(sql: postgres.Sql, text: string) => (await sql.unsafe(text))[0] as T;
  beforeAll(async () => {
    pg = startSv1Pg(bin ?? "");
    checker = pg.session();
    agent = pg.session();
    await checker.unsafe(SV1_BASE);
    for (const sql of sv1OldMigrations()) await checker.unsafe(sql);
    await checker.unsafe(sv1Migration());
    await checker.unsafe("INSERT INTO public.dynamic_feed_portals(slug,display_name,active,integration_mode) VALUES('partener-inventat','Partener inventat',true,'api')");
    await checker.unsafe(sv1SeedSql({ failing: FAILING }));
    // Salvarea agentului nu așteaptă mai mult de 2 secunde: o blocare mai lungă pică testul.
    await agent.unsafe("SET lock_timeout='2s'");
  }, 120000);
  afterAll(async () => { await pg?.stop(); });

  it("un rând blocat de altcineva este sărit, fără așteptare, și reluat la rularea următoare", async () => {
    const locked = failingPub(7);
    await agent.unsafe("BEGIN");
    await agent.unsafe(`SELECT id FROM public.portal_publications WHERE id='${locked}' FOR UPDATE`);
    await checker.unsafe("CALL public.reconcile_portal_alerts_run(60000,200)");
    const run = await one<{ last_run_finished: boolean }>(checker, "SELECT last_run_finished FROM public.portal_alert_reconcile_state");
    expect(run.last_run_finished).toBe(true);
    const skipped = await one<{ n: number }>(checker, "SELECT count(*)::int n FROM public.portal_publications WHERE id::text LIKE '00000000-0000-4000-b000-%' AND alert_error_key IS NULL");
    expect(skipped.n).toBe(1);
    await agent.unsafe("COMMIT");
    expect((await one<{ key: string | null }>(checker, `SELECT alert_error_key AS key FROM public.portal_publications WHERE id='${locked}'`)).key).toBeNull();
    await checker.unsafe("CALL public.reconcile_portal_alerts_run(60000,200)");
    expect((await one<{ key: string | null }>(checker, `SELECT alert_error_key AS key FROM public.portal_publications WHERE id='${locked}'`)).key).toBeTruthy();
    expect((await one<{ n: number }>(checker, `SELECT count(*)::int n FROM public.notifications WHERE portal_property_id='${failingProperty(7)}' AND resolved_at IS NULL`)).n).toBe(2);
  }, 120000);

  it("o salvare din aceeași agenție trece în timpul verificării: fiecare lot se confirmă separat", async () => {
    await checker.unsafe(RESET);
    const property = failingProperty(11);
    let running = true;
    const run = checker.unsafe("CALL public.reconcile_portal_alerts_run(60000,200)").then(() => { running = false; });
    const waits: number[] = [];
    const seen = new Set<number>();
    while (running) {
      const started = performance.now();
      // Ca la salvarea anunțului: scrierea în `properties` atinge rândul agenției din `partner_api_sync_queue`.
      await agent.unsafe(`UPDATE public.properties SET title='Salvat la '||clock_timestamp() WHERE id='${property}'`);
      if (running) waits.push(performance.now() - started);
      seen.add((await one<{ n: number }>(agent, "SELECT pass_rows n FROM public.portal_alert_reconcile_state")).n);
      await new Promise((resolve) => setTimeout(resolve, 15));
    }
    await run;
    const end = await one<{ last_run_finished: boolean; last_run_rows: number }>(checker, "SELECT last_run_finished,last_run_rows FROM public.portal_alert_reconcile_state");
    expect(end.last_run_finished).toBe(true);
    expect(end.last_run_rows).toBeGreaterThanOrEqual(FAILING);
    // Verificarea a scris în agenție tot timpul, iar salvările au intrat printre loturi.
    expect(waits.length).toBeGreaterThanOrEqual(3);
    expect(Math.max(...waits)).toBeLessThan(2000);
    // Loturile confirmate se văd din cealaltă sesiune înainte de finalul rulării.
    expect([...seen].some((n) => n > 0 && n < end.last_run_rows)).toBe(true);
    expect((await one<{ n: number }>(checker, "SELECT count(*)::int n FROM public.portal_publications WHERE id::text LIKE '00000000-0000-4000-b000-%' AND alert_error_key IS NULL")).n).toBe(0);
    expect((await one<{ n: number }>(checker, `SELECT count(*)::int n FROM public.partner_api_sync_queue WHERE organization_id='${ORG}'`)).n).toBe(1);
    console.info(`SV1: ${waits.length} salvări în timpul verificării, cea mai lungă ${Math.round(Math.max(...waits))} ms`);
  }, 180000);
});
