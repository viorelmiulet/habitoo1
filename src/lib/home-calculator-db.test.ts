/**
 * AC2 — tarifele calculatorului în baza de date, pe migrarea reală, într-o bază locală (PGlite): cine citește,
 * cine scrie, refuzul unei configurații greșite și acordul dintre verificarea din bază și cea din aplicație.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";
import { DEFAULT_CALCULATOR_CONFIG, resolveCalculatorConfig, validateCalculatorConfig, type CalculatorConfig } from "./home-calculator";

let db: PGlite;
const SUPER = "00000000-0000-4000-8000-000000000001", ADMIN = "00000000-0000-4000-8000-000000000002", AGENT = "00000000-0000-4000-8000-000000000003";
const as = (uid: string | null) => db.exec(uid ? `reset role; set test.uid='${uid}'; set role authenticated;` : "reset role; set test.uid='';");
const stored = async () => { await as(null); return (await db.query<{ config: CalculatorConfig; updated_by: string | null }>("select config, updated_by from home_calculator_settings")).rows; };
const run = async (uid: string, sql: string, params: unknown[] = []) => {
  await as(uid);
  try { return { rows: (await db.query(sql, params)).affectedRows ?? 0, error: null as string | null }; }
  catch (error) { return { rows: 0, error: error instanceof Error ? error.message : String(error) }; }
  finally { await as(null); }
};
const save = (uid: string, config: unknown) => run(uid, "update home_calculator_settings set config=$1::jsonb, updated_by=$2 where id", [JSON.stringify(config), uid]);
const good = () => structuredClone(DEFAULT_CALCULATOR_CONFIG) as unknown as Record<string, unknown>;
let seeded = "";

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
create role authenticated; create role service_role; create schema auth;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
create function public.is_superadmin() returns boolean language sql stable as $$ select auth.uid() = '${SUPER}'::uuid $$;
grant usage on schema auth to authenticated;`);
  const file = readdirSync("drizzle/migrations").find((name) => name.endsWith("_ac2_home_calculator_settings.sql"));
  await db.exec(readFileSync(`drizzle/migrations/${file}`, "utf8").replaceAll("--> statement-breakpoint", ""));
  seeded = JSON.stringify((await stored())[0]?.config);
}, 120_000);
afterAll(async () => db.close());
beforeEach(async () => {
  await as(null);
  await db.query("update home_calculator_settings set config=$1::jsonb, updated_by=null", [seeded]);
});

describe("AC2 — tarifele calculatorului în baza de date", () => {
  it("rândul de pornire are valorile din ordin, verificate la 1 ianuarie 2027, și trece verificarea aplicației", async () => {
    const rows = await stored();
    expect(rows).toHaveLength(1);
    expect(rows[0]?.config).toEqual(DEFAULT_CALCULATOR_CONFIG);
    expect(resolveCalculatorConfig(rows[0]?.config)).toEqual({ config: DEFAULT_CALCULATOR_CONFIG, fallback: false });
  });

  it("orice utilizator autentificat citește tarifele", async () => {
    for (const uid of [SUPER, ADMIN, AGENT]) {
      await as(uid);
      const rows = (await db.query<{ config: CalculatorConfig }>("select config from home_calculator_settings where id")).rows;
      await as(null);
      expect(rows[0]?.config.vatPercent).toBe(21);
    }
  });

  it("SuperAdmin salvează tarife noi", async () => {
    const next = { ...good(), vatPercent: 19, archiveFee: 50, verifiedOn: "2027-06-15" };
    expect(await save(SUPER, next)).toEqual({ rows: 1, error: null });
    const rows = await stored();
    expect(rows[0]?.config).toMatchObject({ vatPercent: 19, archiveFee: 50, verifiedOn: "2027-06-15" });
    expect(rows[0]?.updated_by).toBe(SUPER);
  });

  it("administratorul de agenție și agentul nu pot scrie: nici modificare, nici rând nou, nici ștergere", async () => {
    for (const uid of [ADMIN, AGENT]) {
      expect(await save(uid, { ...good(), vatPercent: 5 })).toEqual({ rows: 0, error: null });
      expect((await run(uid, "insert into home_calculator_settings (id, config) values (true, $1::jsonb) on conflict (id) do update set config = excluded.config", [JSON.stringify(good())])).error).toMatch(/row-level security/);
      expect((await run(uid, "delete from home_calculator_settings")).error).toMatch(/permission denied/);
    }
    expect((await run(SUPER, "delete from home_calculator_settings")).error).toMatch(/permission denied/);
    expect((await stored())[0]?.config).toEqual(DEFAULT_CALCULATOR_CONFIG);
  });

  const BAD: [string, (config: Record<string, unknown>) => void][] = [
    ["fără praguri", (c) => { c["bands"] = []; }],
    ["praguri care nu sunt listă", (c) => { c["bands"] = "x"; }],
    ["primul prag nu pornește de la 0", (c) => { (c["bands"] as { from: number }[])[0]!.from = 10; }],
    ["praguri care nu cresc", (c) => { (c["bands"] as { from: number }[])[3]!.from = 35_000; }],
    ["procent zero", (c) => { (c["bands"] as { percent: number }[])[1]!.percent = 0; }],
    ["procent peste 100", (c) => { (c["bands"] as { percent: number }[])[1]!.percent = 100.5; }],
    ["sumă de bază negativă", (c) => { (c["bands"] as { base: number }[])[1]!.base = -1; }],
    ["prag cu text", (c) => { (c["bands"] as { base: unknown }[])[1]!.base = "440"; }],
    ["prag fără procent", (c) => { delete (c["bands"] as Record<string, unknown>[])[1]!["percent"]; }],
    ["TVA lipsă", (c) => { delete c["vatPercent"]; }],
    ["TVA negativ", (c) => { c["vatPercent"] = -1; }],
    ["arhivare negativă", (c) => { c["archiveFee"] = -45; }],
    ["intabulare peste 100%", (c) => { c["registryCompanyPercent"] = 101; }],
    ["impozit ca text", (c) => { c["taxOver3Percent"] = "1"; }],
    ["sursă goală", (c) => { c["sourceName"] = " "; }],
    ["adresă fără https", (c) => { c["sourceUrl"] = "http://exemplu.test/grila.pdf"; }],
    ["dată inexistentă", (c) => { c["verifiedOn"] = "2027-02-30"; }],
    ["dată în alt format", (c) => { c["verifiedOn"] = "01.01.2027"; }],
  ];
  it.each(BAD)("o configurație greșită este refuzată la salvare, și de bază, și de aplicație: %s", async (_name, breakIt) => {
    const config = good();
    breakIt(config);
    expect(validateCalculatorConfig(config).ok).toBe(false);
    const out = await save(SUPER, config);
    expect(out.rows).toBe(0);
    expect(out.error).toMatch(/check constraint/);
    expect((await stored())[0]?.config).toEqual(DEFAULT_CALCULATOR_CONFIG);
  });

  it("un rând stricat sau lipsă nu oprește cardul: aplicația folosește valorile de rezervă", async () => {
    expect(resolveCalculatorConfig(null)).toEqual({ config: DEFAULT_CALCULATOR_CONFIG, fallback: true });
    expect(resolveCalculatorConfig({ bands: [] })).toEqual({ config: DEFAULT_CALCULATOR_CONFIG, fallback: true });
  });
});
