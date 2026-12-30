/**
 * MU3 — evidența refuzurilor Meta, pe migrarea reală, într-o bază locală (PGlite): numărătoarea, pauza de 15 minute,
 * o singură notificare pe zi pentru superadmini și drepturile. Fără apeluri la Meta, fără date reale.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readdirSync, readFileSync } from "node:fs";

let db: PGlite;
const MU3 = readFileSync(process.env["MU3_SQL"] ?? `drizzle/migrations/${readdirSync("drizzle/migrations").find((f) => f.includes("mu3_muse_health"))}`, "utf8").replaceAll("--> statement-breakpoint", "");
const SUPER_A = "00000000-0000-4000-8000-0000000000a1";
const SUPER_B = "00000000-0000-4000-8000-0000000000a2";
const AGENT = "00000000-0000-4000-8000-0000000000b1";
type Result = { refusals: number; paused_until: string | null; last_status: number; notified: boolean };
const refuse = async (status: number) => (await db.query<{ r: Result }>("select ai_muse_refusal($1) as r", [status])).rows[0]!.r;
const notes = async () => (await db.query<{ user_id: string; type: string; title: string; body: string; link: string; organization_id: string | null }>("select * from notifications order by title, user_id")).rows;
const row = async () => (await db.query<{ refusals: number; paused: boolean; minutes: number | null; last_status: number | null }>(
  "select refusals, coalesce(paused_until > now(), false) as paused, round(extract(epoch from paused_until - now()) / 60)::int as minutes, last_status from ai_provider_health where provider = 'muse'")).rows[0];

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
create role authenticated; create role anon; create role service_role bypassrls; create schema auth;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
grant usage on schema auth to authenticated, anon;
create type app_role as enum ('superadmin','agency_admin','agent');
create table user_roles(user_id uuid, organization_id uuid, role app_role);
create function has_role(_user_id uuid, _role app_role) returns boolean language sql stable security definer set search_path to 'public' as $$
  select exists (select 1 from public.user_roles where user_id = _user_id and role = _role) $$;
create table notifications(id uuid primary key default gen_random_uuid(), organization_id uuid, user_id uuid not null, type text not null default 'info', title text not null, body text, link text, created_at timestamptz not null default now());
create table ai_model_settings(id boolean primary key default true, text_provider text not null default 'gemini', muse_model text);
insert into ai_model_settings(text_provider, muse_model) values ('muse', 'muse-spark-1.3');
insert into user_roles(user_id, role) values ('${SUPER_A}', 'superadmin'), ('${SUPER_A}', 'superadmin'), ('${SUPER_B}', 'superadmin'), ('${AGENT}', 'agent');`);
  await db.exec(MU3);
});
afterAll(async () => db.close());
beforeEach(async () => { await db.exec("reset role; delete from notifications; delete from ai_provider_health;"); });

describe("MU3 — evidența refuzurilor Meta în bază", () => {
  it("primele două refuzuri se numără, fără pauză și fără notificare", async () => {
    expect(await refuse(401)).toMatchObject({ refusals: 1, paused_until: null, notified: false });
    expect(await refuse(401)).toMatchObject({ refusals: 2, paused_until: null, notified: false });
    expect(await notes()).toEqual([]);
  });

  it("al treilea refuz la rând pornește pauza de 15 minute și anunță fiecare superadmin o singură dată", async () => {
    await refuse(402); await refuse(402);
    expect((await refuse(402)).notified).toBe(true);
    expect(await row()).toMatchObject({ refusals: 3, paused: true, minutes: 15, last_status: 402 });
    const list = await notes();
    expect(list.map((n) => n.user_id).sort()).toEqual([SUPER_A, SUPER_B]);
    for (const n of list) {
      expect(n).toMatchObject({ type: "ai_provider", title: "S-a terminat creditul la Meta", link: "/superadmin/ai-features", organization_id: null });
      expect(n.body).toContain("Gemini");
      expect(n.body).toContain("Setarea salvată nu s-a schimbat.");
    }
  });

  it("o singură notificare pe zi, oricâte refuzuri și pauze urmează; a doua zi, una nouă", async () => {
    for (let i = 0; i < 3; i++) await refuse(401);
    await db.exec("update ai_provider_health set paused_until = now() - interval '1 minute'");
    for (let i = 0; i < 5; i++) expect((await refuse(401)).notified).toBe(false);
    await db.query("select ai_muse_success()");
    for (let i = 0; i < 3; i++) await refuse(402);
    expect(await notes()).toHaveLength(2);
    expect((await notes()).every((n) => n.title === "Meta a refuzat cheia")).toBe(true);
    // A doua zi (ziua României): o notificare nouă, cu motivul de atunci.
    await db.exec("update ai_provider_health set last_notified_on = last_notified_on - 1");
    expect((await refuse(402)).notified).toBe(true);
    expect((await notes()).filter((n) => n.title === "S-a terminat creditul la Meta")).toHaveLength(2);
    expect(await notes()).toHaveLength(4);
  });

  it("403 se anunță ca refuz al cheii", async () => {
    for (let i = 0; i < 3; i++) await refuse(403);
    expect((await notes()).every((n) => n.title === "Meta a refuzat cheia")).toBe(true);
  });

  it("un refuz venit în timpul pauzei nu o prelungește; după expirare, un singur refuz o repornește", async () => {
    for (let i = 0; i < 3; i++) await refuse(401);
    await db.exec("update ai_provider_health set paused_until = now() + interval '5 minutes'");
    await refuse(401);
    expect(await row()).toMatchObject({ refusals: 4, paused: true, minutes: 5 });
    await db.exec("update ai_provider_health set paused_until = now() - interval '1 second'");
    expect((await row())!.paused).toBe(false);
    await refuse(401);
    expect(await row()).toMatchObject({ refusals: 5, paused: true, minutes: 15 });
  });

  it("un răspuns reușit șterge numărătoarea și pauza", async () => {
    for (let i = 0; i < 3; i++) await refuse(401);
    await db.query("select ai_muse_success()");
    expect(await row()).toMatchObject({ refusals: 0, paused: false });
    expect(await refuse(401)).toMatchObject({ refusals: 1, paused_until: null });
  });

  it("setarea salvată nu se schimbă, iar alte coduri nu se pot înregistra", async () => {
    for (let i = 0; i < 4; i++) await refuse(402);
    expect((await db.query("select text_provider, muse_model from ai_model_settings")).rows).toEqual([{ text_provider: "muse", muse_model: "muse-spark-1.3" }]);
    for (const status of [400, 404, 429, 500]) await expect(refuse(status)).rejects.toThrow();
    expect((await row())!.refusals).toBe(4);
  });

  it("tabelul nu are unde ține chei, texte sau date de client", async () => {
    const columns = (await db.query<{ column_name: string }>("select column_name from information_schema.columns where table_name = 'ai_provider_health' order by 1")).rows.map((r) => r.column_name);
    expect(columns).toEqual(["last_notified_on", "last_refused_at", "last_status", "paused_until", "provider", "refusals", "updated_at"]);
  });

  it("numai serverul poate scrie; starea o citește doar superadminul", async () => {
    for (let i = 0; i < 3; i++) await refuse(401);
    for (const role of ["anon", "authenticated"]) {
      await db.exec(`set role ${role}`);
      await expect(db.query("select ai_muse_refusal(401)")).rejects.toThrow(/permission denied/);
      await expect(db.query("select ai_muse_success()")).rejects.toThrow(/permission denied/);
      await expect(db.query("update ai_provider_health set refusals = 0")).rejects.toThrow(/permission denied/);
      await db.exec("reset role");
    }
    await db.exec("set role anon");
    await expect(db.query("select 1 from ai_provider_health")).rejects.toThrow(/permission denied/);
    await db.exec("reset role");
    const seen = async (uid: string) => {
      await db.exec(`set test.uid = '${uid}'; set role authenticated`);
      const rows = (await db.query("select refusals from ai_provider_health")).rows;
      await db.exec("reset role");
      return rows;
    };
    expect(await seen(AGENT)).toEqual([]);
    expect(await seen(SUPER_A)).toEqual([{ refusals: 3 }]);
  });
});
