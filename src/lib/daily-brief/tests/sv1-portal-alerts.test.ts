/**
 * SV1 — verificarea alertelor de portal în loturi: aceleași alerte ca forma veche pe fiecare ramură, nicio scriere
 * pentru publicările neschimbate, oprire și reluare, alerte restante și un volum mare. Bază PGlite cu migrările reale;
 * numai date inventate.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import {
  ADMIN, AGENT, SV1_BASE, SV1_CASES, SV1_COUNT_NOTIFICATIONS, SV1_SNAPSHOT_NOTIFICATIONS, SV1_SNAPSHOT_PUBLICATIONS,
  sv1Migration, sv1OldMigrations, sv1SeedSql,
} from "./sv1-db";

async function world(options: { sv1: boolean; healthy?: number }): Promise<PGlite> {
  const db = new PGlite();
  await db.exec(SV1_BASE);
  for (const sql of sv1OldMigrations()) await db.exec(sql);
  if (options.sv1) await db.exec(sv1Migration());
  await db.exec(SV1_COUNT_NOTIFICATIONS);
  // Un portal partener activ: fără el triggerul real nu atinge `partner_api_sync_queue` și testul nu ar dovedi nimic.
  await db.exec("INSERT INTO public.dynamic_feed_portals(slug,display_name,active,integration_mode) VALUES('partener-inventat','Partener inventat',true,'api')");
  await db.exec(sv1SeedSql(options.healthy ? { healthy: options.healthy } : {}));
  return db;
}
const snapshot = async (db: PGlite) => ({
  publications: (await db.query(SV1_SNAPSHOT_PUBLICATIONS)).rows,
  notifications: (await db.query(SV1_SNAPSHOT_NOTIFICATIONS)).rows,
});
const ALERT_STATE = `SELECT pub.id::text AS id, p.title AS anunt, pub.updated_at::text AS updated_at,
  jsonb_build_array(pub.alert_error_key,pub.alert_since,pub.alert_operation,pub.alert_temporary,pub.alert_message,pub.alert_last_at)::text AS alert
  FROM public.portal_publications pub JOIN public.properties p ON p.id=pub.property_id ORDER BY pub.id`;
type StateRow = { id: string; anunt: string; updated_at: string; alert: string };
const state = async (db: PGlite) => (await db.query<StateRow>(ALERT_STATE)).rows;
const count = async (db: PGlite, sql: string) => (await db.query<{ n: number }>(`SELECT count(*)::int n FROM ${sql}`)).rows[0]?.n ?? -1;
type Notice = { anunt: string; user_id: string; body: string; open: boolean; unread: boolean; type: string };

let oldDb: PGlite, newDb: PGlite;
let before: StateRow[] = [];
let oldWrites = 0, newWrites = 0, queueAfterFirstRun = 0;
beforeAll(async () => {
  oldDb = await world({ sv1: false });
  newDb = await world({ sv1: true });
  before = await state(newDb);
  await oldDb.exec("SELECT public.reconcile_portal_alerts()");
  await newDb.exec("CALL public.reconcile_portal_alerts_run()");
  oldWrites = await count(oldDb, "public.sv1_writes WHERE what='portal_publications:UPDATE'");
  newWrites = await count(newDb, "public.sv1_writes WHERE what='portal_publications:UPDATE'");
  queueAfterFirstRun = await count(newDb, "public.partner_api_sync_queue");
}, 60000);
afterAll(async () => { await oldDb.close(); await newDb.close(); });

describe("aceleași alerte ca înainte", () => {
  it("fiecare ramură dă aceeași stare și aceleași notificări ca verificarea veche", async () => {
    const [was, now] = [await snapshot(oldDb), await snapshot(newDb)];
    expect(now.publications).toEqual(was.publications);
    expect(now.notifications).toEqual(was.notifications);
    expect(now.publications).toHaveLength(SV1_CASES.length);
  });
  it("ramurile chiar s-au executat: alerte închise, păstrate și create", async () => {
    const notices = (await newDb.query<Notice>(SV1_SNAPSHOT_NOTIFICATIONS)).rows;
    const of = (anunt: string) => notices.filter((n) => n.anunt === anunt);
    expect(of("debifat, cu alertă și notificare").every((n) => !n.open)).toBe(true);
    expect(of("reușită după alertă").every((n) => !n.open)).toBe(true);
    expect(of("sănătos, cu notificare rămasă deschisă").every((n) => !n.open)).toBe(true);
    expect(of("debifat, retragere eșuată").some((n) => n.open)).toBe(true);
    expect(of("reușită dinaintea alertei").some((n) => n.open)).toBe(true);
    expect(of("cont de portal deconectat").filter((n) => n.open).map((n) => n.body)).toEqual(["Cont de portal deconectat", "Cont de portal deconectat"]);
    expect(of("anunț nepublicat cu portal bifat").filter((n) => n.open).map((n) => n.body)).toEqual(["Anunț nepublicat cu portal bifat", "Anunț nepublicat cu portal bifat"]);
    expect(of("eroare temporară sub 24 de ore")).toEqual([]);
    expect(of("eroare temporară peste 24 de ore").filter((n) => n.open)).toHaveLength(2);
    expect(of("debifat fără alertă, cu notificare").every((n) => n.open)).toBe(true);
  });
  it("numele vechi al verificării rulează aceleași loturi", async () => {
    const db = await world({ sv1: true });
    await db.exec("SELECT public.reconcile_portal_alerts()");
    expect(await snapshot(db)).toEqual(await snapshot(newDb));
    await db.close();
  }, 60000);
});

describe("publicarea neschimbată nu se scrie", () => {
  it("numai publicările cu starea alertei schimbată au fost scrise", async () => {
    const after = await state(newDb);
    const was = new Map(before.map((row) => [row.id, row]));
    const changed = after.filter((row) => was.get(row.id)?.alert !== row.alert).map((row) => row.anunt);
    const touched = after.filter((row) => was.get(row.id)?.updated_at !== row.updated_at).map((row) => row.anunt);
    expect(touched).toEqual(changed);
    expect(newWrites).toBe(changed.length);
    expect(changed.length).toBeGreaterThan(5);
    for (const untouched of ["sănătos, publicat", "sănătos, în așteptare", "eroare temporară sub 24 de ore"]) expect(touched).not.toContain(untouched);
    // Forma veche scria fiecare publicare citită, chiar fără schimbare.
    expect(oldWrites).toBeGreaterThan(newWrites);
    expect(queueAfterFirstRun).toBe(1);
  });
  it("a doua rulare nu scrie nimic și nu atinge coada Partner API", async () => {
    await newDb.exec("TRUNCATE public.sv1_writes, public.partner_api_sync_queue");
    const was = await state(newDb);
    await newDb.exec("CALL public.reconcile_portal_alerts_run()");
    expect(await count(newDb, "public.sv1_writes")).toBe(0);
    expect(await count(newDb, "public.partner_api_sync_queue")).toBe(0);
    expect(await state(newDb)).toEqual(was);
  });
});

describe("oprire la jumătate și reluare", () => {
  it("un lot se oprește la limită, iar rularea următoare continuă de la cursor până la același rezultat", async () => {
    const db = await world({ sv1: true });
    const first = (await db.query<{ processed: number; finished: boolean }>("SELECT * FROM public.reconcile_portal_alerts_batch(5)")).rows[0];
    expect(first).toEqual({ processed: 5, finished: false });
    const mid = (await db.query<{ cursor_id: string | null; pass_rows: number }>("SELECT cursor_id::text,pass_rows FROM public.portal_alert_reconcile_state")).rows[0];
    expect(mid?.cursor_id).toBeTruthy();
    expect(mid?.pass_rows).toBe(5);
    expect(await snapshot(db)).not.toEqual(await snapshot(newDb));
    await db.exec("CALL public.reconcile_portal_alerts_run(20000,5)");
    expect(await snapshot(db)).toEqual(await snapshot(newDb));
    const end = (await db.query<{ cursor_id: string | null; pass_rows: number; last_run_finished: boolean }>("SELECT cursor_id::text,pass_rows,last_run_finished FROM public.portal_alert_reconcile_state")).rows[0];
    const full = (await newDb.query<{ last_run_rows: number }>("SELECT last_run_rows FROM public.portal_alert_reconcile_state")).rows[0];
    expect(end?.cursor_id).toBeNull();
    expect(end?.last_run_finished).toBe(true);
    // Fiecare publicare a fost citită o singură dată: cele 5 de dinainte de oprire nu se reiau.
    const firstRun = (await db.query<{ n: number }>("SELECT pass_rows n FROM public.portal_alert_reconcile_state")).rows[0]?.n;
    expect(firstRun).toBeGreaterThan(5);
    expect(firstRun).toBeLessThanOrEqual(SV1_CASES.length);
    expect(full?.last_run_rows).toBeGreaterThan(5);
    await db.close();
  }, 60000);
  it("timpul de lucru epuizat oprește rularea, fără să piardă ce s-a confirmat", async () => {
    const db = await world({ sv1: true });
    await db.exec("CALL public.reconcile_portal_alerts_run(0,3)");
    const stopped = (await db.query<{ cursor_id: string | null; last_run_rows: number; last_run_finished: boolean }>("SELECT cursor_id::text,last_run_rows,last_run_finished FROM public.portal_alert_reconcile_state")).rows[0];
    expect(stopped).toMatchObject({ last_run_rows: 3, last_run_finished: false });
    expect(stopped?.cursor_id).toBeTruthy();
    expect(await count(db, "public.sv1_writes")).toBeGreaterThan(0);
    await db.exec("CALL public.reconcile_portal_alerts_run()");
    expect(await snapshot(db)).toEqual(await snapshot(newDb));
    await db.close();
  }, 60000);
});

describe("alerta restantă", () => {
  it("o eroare mai veche de 24 de ore apare în CRM, iar verificarea nu scrie în nimic altceva", async () => {
    const db = await world({ sv1: true });
    // Contor pe toate tabelele: orice coadă de email sau de push ar apărea aici.
    await db.exec(`DO $$ DECLARE t text; BEGIN FOR t IN SELECT tablename FROM pg_tables WHERE schemaname='public' AND tablename NOT IN ('sv1_writes','portal_publications','notifications') LOOP
      EXECUTE format('CREATE TRIGGER sv1_count AFTER INSERT OR UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.sv1_count_write()',t); END LOOP; END $$;`);
    const age = (await db.query<{ old: boolean }>("SELECT pub.updated_at<now()-interval '24 hours' AS old FROM public.portal_publications pub JOIN public.properties p ON p.id=pub.property_id WHERE p.title='eroare de validare fără alertă'")).rows[0];
    expect(age?.old).toBe(true);
    await db.exec("CALL public.reconcile_portal_alerts_run()");
    const notices = (await db.query<Notice>(SV1_SNAPSHOT_NOTIFICATIONS)).rows.filter((n) => n.anunt === "eroare de validare fără alertă");
    expect(notices.map((n) => n.user_id).sort()).toEqual([ADMIN, AGENT].sort());
    for (const n of notices) expect(n).toMatchObject({ type: "portal_failure", body: "Câmp obligatoriu lipsă", open: true, unread: true });
    const written = (await db.query<{ t: string }>("SELECT DISTINCT split_part(what,':',1) t FROM public.sv1_writes ORDER BY 1")).rows.map((row) => row.t);
    expect(written).toEqual(["notifications", "partner_api_sync_queue", "portal_alert_reconcile_state", "portal_publications"]);
    await db.close();
  }, 60000);
});

describe("volum mare", () => {
  it("peste 20.000 de publicări se termină în timpul unei rulări și nu scrie cele sănătoase", async () => {
    const db = await world({ sv1: true, healthy: 20000 });
    expect(await count(db, "public.portal_publications")).toBeGreaterThanOrEqual(20000 + SV1_CASES.length);
    const started = performance.now();
    await db.exec("CALL public.reconcile_portal_alerts_run()");
    const ms = performance.now() - started;
    const run = (await db.query<{ last_run_finished: boolean; last_run_rows: number }>("SELECT last_run_finished,last_run_rows FROM public.portal_alert_reconcile_state")).rows[0];
    expect(run?.last_run_finished).toBe(true);
    expect(run?.last_run_rows).toBeLessThanOrEqual(SV1_CASES.length);
    expect(ms).toBeLessThan(20000);
    expect(await count(db, "public.portal_publications pub JOIN public.properties p ON p.id=pub.property_id WHERE p.reference LIKE 'HB-V%' AND pub.updated_at>now()-interval '1 day'")).toBe(0);
    expect(await snapshot(db)).toEqual(await snapshot(newDb));
    await db.close();
  }, 180000);
});
