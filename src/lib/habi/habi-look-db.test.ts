/**
 * HB2 — alegerea lui Habi pe migrarea reală, într-o bază de date locală (PGlite): numai valori din listă,
 * fiecare utilizator își citește și își scrie doar rândul lui, iar prima alegere nu e suprascrisă din altă filă.
 * Numai date inventate.
 */
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";
import { HABI_COLOR_KEYS, HABI_FACE_KEYS, HABI_MODEL_KEYS } from "./habi-look";

let db: PGlite;
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const ANA = id(11), BOGDAN = id(12);
const sql = readFileSync(`drizzle/migrations/${readdirSync("drizzle/migrations").find((f) => f.endsWith("_hb2_user_habi_looks.sql"))}`, "utf8").replaceAll("--> statement-breakpoint", "");
const as = (uid: string | null, role = "authenticated") => db.exec(uid === null ? "reset role; set test.uid='';" : `reset role; set test.uid='${uid}'; set role ${role};`);
async function run<T>(uid: string, query: string, role = "authenticated"): Promise<T[]> {
  await as(uid, role);
  try { return (await db.query<T>(query)).rows; } finally { await as(null); }
}
const all = async () => (await db.query<{ user_id: string; model: string | null; color: string | null; face: string | null }>("select user_id, model, color, face from user_habi_looks order by user_id")).rows;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
create role authenticated; create role anon; create role service_role; create schema auth;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
grant usage on schema auth to authenticated, anon;
create table profiles(id uuid primary key);`);
  await db.exec(sql);
});
afterAll(async () => db.close());
beforeEach(async () => {
  await as(null);
  await db.exec(`delete from user_habi_looks; delete from profiles; insert into profiles values ('${ANA}'), ('${BOGDAN}');`);
});

it("lista din baza de date este aceeași cu lista din cod", () => {
  const list = (column: string) => [...(new RegExp(`${column} text CHECK \\(${column} IS NULL OR ${column} IN \\(([^)]*)\\)\\)`).exec(sql)?.[1] ?? "").matchAll(/'([a-z]+)'/g)].map((m) => m[1]);
  expect(list("model")).toEqual(HABI_MODEL_KEYS);
  expect(list("color")).toEqual(HABI_COLOR_KEYS);
  expect(list("face")).toEqual(HABI_FACE_KEYS);
});

it("o valoare din afara listei este refuzată, pentru fiecare dintre cele trei câmpuri", async () => {
  await expect(run(ANA, `insert into user_habi_looks(user_id, model, color, face) values ('${ANA}', 'dragon', 'aur', 'd')`)).rejects.toThrow(/check constraint/);
  await expect(run(ANA, `insert into user_habi_looks(user_id, model, color, face) values ('${ANA}', 'cls', 'negru', 'd')`)).rejects.toThrow(/check constraint/);
  await expect(run(ANA, `insert into user_habi_looks(user_id, model, color, face) values ('${ANA}', 'cls', 'aur', 'x')`)).rejects.toThrow(/check constraint/);
  expect(await all()).toEqual([]);
});

it("un utilizator nu poate scrie, schimba sau citi alegerea altuia", async () => {
  await run(BOGDAN, `insert into user_habi_looks(user_id, model, color, face) values ('${BOGDAN}', 'rot', 'tur', 'l')`);
  await expect(run(ANA, `insert into user_habi_looks(user_id, model, color, face) values ('${id(99)}', 'pis', 'vio', 'd')`)).rejects.toThrow(/row-level security|foreign key/);
  await expect(run(ANA, `insert into user_habi_looks(user_id, model, color, face) values ('${BOGDAN}', 'pis', 'vio', 'd') on conflict (user_id) do update set model = excluded.model`)).rejects.toThrow(/row-level security/);
  await run(ANA, `update user_habi_looks set model = 'pis' where user_id = '${BOGDAN}'`);
  expect(await run(ANA, "select user_id from user_habi_looks")).toEqual([]);
  expect(await all()).toEqual([{ user_id: BOGDAN, model: "rot", color: "tur", face: "l" }]);
  // Nici mutarea propriului rând pe alt utilizator.
  await run(ANA, `insert into user_habi_looks(user_id, model, color, face) values ('${ANA}', 'cls', 'aur', 'd')`);
  await expect(run(ANA, `update user_habi_looks set user_id = '${id(98)}' where user_id = '${ANA}'`)).rejects.toThrow(/row-level security|foreign key/);
});

it("vizitatorul neconectat nu are acces deloc", async () => {
  await expect(run(ANA, "select * from user_habi_looks", "anon")).rejects.toThrow(/permission denied/);
});

it("două file deschise: prima alegere rămâne, a doua filă nu o suprascrie", async () => {
  const first = (values: string) => `insert into user_habi_looks(user_id, model, color, face) values ('${ANA}', ${values}) on conflict (user_id) do nothing`;
  await run(ANA, first("'pis', 'vio', 'l'")); // fila 1: „Așa îl vreau”
  await run(ANA, first("null, null, null")); // fila 2: „Îl aleg mai târziu”
  expect(await all()).toEqual([{ user_id: ANA, model: "pis", color: "vio", face: "l" }]);
});

it("„mai târziu” și „standard” se salvează ca valori goale, cu momentul alegerii", async () => {
  await run(ANA, `insert into user_habi_looks(user_id) values ('${ANA}')`);
  const rows = await run<{ model: string | null; chosen_at: Date | null }>(ANA, "select model, chosen_at from user_habi_looks");
  expect(rows).toHaveLength(1);
  expect(rows[0]?.model).toBeNull();
  expect(rows[0]?.chosen_at).not.toBeNull();
});

it("ștergerea contului șterge și alegerea", async () => {
  await run(ANA, `insert into user_habi_looks(user_id, model, color, face) values ('${ANA}', 'ast', 'gri', 'd')`);
  await db.exec(`delete from profiles where id = '${ANA}'`);
  expect(await all()).toEqual([]);
});
