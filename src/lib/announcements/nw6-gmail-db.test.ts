/**
 * NW6 — regulile din baza de date ale trimiterii prin Gmail, pe migrările reale, într-o bază locală (PGlite):
 * oprirea după refuzul contului, reluarea, rezultatul necunoscut, limita zilnică împreună cu outreach, „Netrimisă”, „Livrate” fără cifră.
 * Numai date inventate; nimic nu trimite e-mailuri.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readdirSync, readFileSync } from "node:fs";
import { newsletterState } from "./gmail-send";
import { deliveredOf } from "./results";

let db: PGlite;
const u = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [ORG_A, ORG_B] = [u(1), u(2)];
const [SUPER, ADMIN_A, AGENT_A, ADMIN_B] = [u(10), u(11), u(12), u(21)];
const as = (uid: string | null, role = "authenticated") => db.exec(uid ? `reset role; set test.uid='${uid}'; set role ${role};` : "reset role; set test.uid='';");
const rows = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows;
const one = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => (await rows<T>(sql, params))[0]!;
const file = (part: string) => `drizzle/migrations/${readdirSync("drizzle/migrations").find((f) => f.includes(part))}`;
const NW6 = process.env["NW6_SQL"] ?? file("nw6_newsletter_gmail");
const SECTIONS = [{ type: "text", text: "Text inventat." }, { type: "buton", label: "Deschide", url: "https://exemplu.test/app" }];

/** Pornește un newsletter inventat către cei trei utilizatori ai celor două agenții. */
async function started(): Promise<string> {
  const id = (await one<{ id: string }>("insert into agency_announcements(category,subject,body,audience,sections) values('features','Exemplu','Text','all_users',$1) returning id", [JSON.stringify(SECTIONS)])).id;
  await as(SUPER); await db.query("select agency_announcement_send($1)", [id]); await as(null);
  return id;
}
const claim = async (n = 1) => rows<{ recipient_id: string }>("select * from agency_announcement_claim($1)", [n]);
const ann = (id: string) => one<{ status: string; send_hold: string | null; send_hold_until: string | null }>("select status, send_hold, send_hold_until from agency_announcements where id = $1", [id]);
const statuses = async (id: string) => (await rows<{ status: string }>("select status from agency_announcement_recipients where announcement_id = $1 order by status", [id])).map((r) => r.status);
const retry = async (id: string) => { await as(SUPER); try { return (await one<{ n: number }>("select agency_announcement_retry_failed($1) n", [id])).n; } finally { await as(null); } };
const outreach = (n: number, age = "1 hour") => db.exec(`insert into outreach_recipients(sent_at) select now() - interval '${age}' from generate_series(1, ${n});`);

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
create role authenticated; create role anon; create role service_role bypassrls; create schema auth;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
grant usage on schema auth to authenticated, anon;
create type org_status as enum ('active','trial','suspended','cancelled','pending_approval');
create type app_role as enum ('superadmin','agency_admin','agent');
create table organizations(id uuid primary key, name text not null, status org_status default 'active', is_demo boolean default false, archived_at timestamptz, suspended_reason text);
create table profiles(id uuid primary key, organization_id uuid, email text, is_active boolean not null default true, created_at timestamptz not null default now());
create table user_roles(user_id uuid, organization_id uuid, role app_role);
create table notifications(id uuid primary key default gen_random_uuid(), organization_id uuid, user_id uuid not null, type text not null default 'info', title text not null, body text, link text);
create function is_superadmin() returns boolean language sql stable security definer set search_path to 'public' as $$
  select exists (select 1 from public.user_roles where user_id = auth.uid() and role = 'superadmin') $$;
create schema storage; create table storage.objects(id uuid primary key default gen_random_uuid(), bucket_id text not null, name text not null);
alter table storage.objects enable row level security; grant usage on schema storage to authenticated, anon;
grant select, insert, update, delete on storage.objects to authenticated, anon;
create table outreach_recipients(id uuid primary key default gen_random_uuid(), sent_at timestamptz);`);
  for (const f of ["0409_nl1_agency_announcements.sql", "0410_nl1_agency_announcement_list.sql", "0411_nl1_agency_announcement_audience_trim.sql", "0412_nl1_agency_announcement_audience_all_but_cancelled.sql", "0413_nl1_agency_announcement_audience_no_manual_suspended.sql", "0414_nl2_agency_announcement_media.sql", "0465_nw1_announcement_sections.sql"])
    await db.exec(readFileSync(`drizzle/migrations/${f}`, "utf8").replaceAll("--> statement-breakpoint", ""));
  await db.exec(readFileSync(file("nw4_newsletter_results"), "utf8").replaceAll("--> statement-breakpoint", ""));
  // Un newsletter trimis înainte de NW6, cu toți destinatarii eșuați și reluabili, ca cel din 30 decembrie.
  await db.exec(`insert into organizations(id,name) values ('${u(90)}','Veche');
insert into agency_announcements(id,category,subject,body,status,started_at,finished_at) values ('${u(91)}','features','Vechi','Text','sent',now(),now());
insert into agency_announcement_recipients(announcement_id,user_id,organization_id,email,status,error,retryable)
 select '${u(91)}', ('00000000-0000-4000-8000-0000000001' || lpad(g::text, 2, '0'))::uuid, '${u(90)}', 'vechi' || g || '@example.com', 'failed', 'Trimiterea emailului a eșuat.', true from generate_series(1, 15) g;`);
  const before = await rows("select id, status, error, retryable, attempts from agency_announcement_recipients order by id");
  await db.exec(readFileSync(NW6, "utf8").replaceAll("--> statement-breakpoint", ""));
  // Migrarea rulată a doua oară nu strică nimic și nu atinge destinatarii existenți.
  await db.exec(readFileSync(NW6, "utf8").replaceAll("--> statement-breakpoint", ""));
  expect(await rows("select id, status, error, retryable, attempts from agency_announcement_recipients order by id")).toEqual(before);
});
afterAll(async () => db.close());

beforeEach(async () => {
  await as(null);
  await db.exec(`
delete from agency_announcements where id <> '${u(91)}'; delete from agency_announcement_subscriptions; delete from notifications; delete from outreach_recipients;
delete from user_roles; delete from profiles; delete from organizations where id <> '${u(90)}';
insert into organizations(id,name,status) values ('${ORG_A}','Agenția Exemplu A','active'),('${ORG_B}','Agenția Exemplu B','trial');
insert into profiles(id,organization_id,email) values ('${SUPER}',null,'super@habitoo.test'),
 ('${ADMIN_A}','${ORG_A}','admin.a@example.com'),('${AGENT_A}','${ORG_A}','agent.a@example.com'),('${ADMIN_B}','${ORG_B}','admin.b@example.com');
insert into user_roles values ('${SUPER}',null,'superadmin'),('${ADMIN_A}','${ORG_A}','agency_admin'),('${AGENT_A}','${ORG_A}','agent'),('${ADMIN_B}','${ORG_B}','agency_admin');`);
});

describe("refuzul contului", () => {
  it("oprește trimiterea după primul refuz; ceilalți rămân neatinși până la „Reia cei eșuați”", async () => {
    const id = await started();
    const [first] = await claim();
    await db.query("select agency_announcement_result($1, false, 'Contul de e-mail Habitoo nu este conectat. Verifică Gmail în SuperAdmin.', '', true)", [first!.recipient_id]);
    await db.query("select agency_announcement_hold($1, 'auth')", [first!.recipient_id]);
    expect(await ann(id)).toMatchObject({ status: "sending", send_hold: "auth", send_hold_until: null });
    expect(await claim(10)).toEqual([]);
    expect(await claim(10)).toEqual([]);
    expect(await statuses(id)).toEqual(["failed", "pending", "pending"]);
    expect((await rows("select 1 from agency_announcement_recipients where announcement_id = $1 and status = 'pending' and attempts > 0", [id]))).toEqual([]);
    expect(await retry(id)).toBe(3);
    expect(await ann(id)).toMatchObject({ status: "sending", send_hold: null });
    expect(await claim(10)).toHaveLength(3);
  });
  it("cu un singur destinatar, newsletterul refuzat se poate relua", async () => {
    await db.exec(`delete from profiles where id in ('${AGENT_A}','${ADMIN_B}')`);
    const id = await started();
    const [first] = await claim();
    await db.query("select agency_announcement_result($1, false, 'Refuz', '', true)", [first!.recipient_id]);
    await db.query("select agency_announcement_hold($1, 'config')", [first!.recipient_id]);
    expect(await ann(id)).toMatchObject({ status: "sent", send_hold: "config" });
    expect(await retry(id)).toBe(1);
    expect(await claim()).toHaveLength(1);
  });
  it("numai serverul poate opri o trimitere", async () => {
    const id = await started();
    const [first] = await claim();
    for (const role of ["authenticated", "anon"]) {
      await as(role === "anon" ? ADMIN_A : SUPER, role);
      await expect(db.query("select agency_announcement_hold($1, 'auth')", [first!.recipient_id])).rejects.toThrow(/permission denied/);
      await expect(db.query("select * from workspace_gmail_usage()")).rejects.toThrow(/permission denied/);
    }
    await as(null);
    await expect(db.query("select agency_announcement_hold($1, 'altceva')", [first!.recipient_id])).rejects.toThrow(/Motiv necunoscut/);
    expect((await ann(id)).send_hold).toBeNull();
  });
});

describe("niciun destinatar nu primește de două ori", () => {
  it("rezultatul necunoscut nu se reia; cel trimis nu se mai ia niciodată", async () => {
    const id = await started();
    const [a, b, c] = await claim(3);
    await db.query("select agency_announcement_result($1, true, null, 'gmail-1')", [a!.recipient_id]);
    await db.query("select agency_announcement_result($1, false, 'Nu se știe dacă e-mailul a plecat.', '', false)", [b!.recipient_id]);
    await db.query("select agency_announcement_result($1, false, 'Refuz sigur', '', true)", [c!.recipient_id]);
    expect(await retry(id)).toBe(1);
    const again = await claim(10);
    expect(again.map((r) => r.recipient_id)).toEqual([c!.recipient_id]);
    await db.query("select agency_announcement_result($1, true, null, 'gmail-2')", [c!.recipient_id]);
    expect(await retry(id)).toBe(0);
    expect(await claim(10)).toEqual([]);
    expect(await statuses(id)).toEqual(["failed", "sent", "sent"]);
  });
  it("cei 15 eșuați dinainte de NW6 se pot relua, o singură dată fiecare", async () => {
    expect(await retry(u(91))).toBe(15);
    const got = await claim(50);
    expect(got).toHaveLength(15);
    expect(new Set(got.map((r) => r.recipient_id)).size).toBe(15);
    expect(await claim(50)).toEqual([]);
    for (const r of got) await db.query("select agency_announcement_result($1, false, 'Trimiterea emailului a eșuat.', '', true)", [r.recipient_id]);
  });
});

describe("limita zilnică a contului Gmail, împreună cu outreach", () => {
  it("la limită nu se ia nimeni, iar trimiterea continuă singură a doua zi", async () => {
    const limit = (await one<{ n: number }>("select workspace_gmail_daily_limit() n")).n;
    expect(limit).toBe(1500);
    const id = await started();
    await outreach(limit, "2 hours");
    expect(await claim(10)).toEqual([]);
    const held = await ann(id);
    expect(held).toMatchObject({ status: "sending", send_hold: "daily_limit" });
    const hours = (new Date(held.send_hold_until!).getTime() - Date.now()) / 3_600_000;
    expect(hours).toBeGreaterThan(21.5); expect(hours).toBeLessThan(22.5);
    expect(await statuses(id)).toEqual(["pending", "pending", "pending"]);
    // A doua zi: e-mailurile de ieri au ieșit din fereastra de 24 de ore, iar termenul a trecut.
    await db.exec("update outreach_recipients set sent_at = now() - interval '25 hours'; update agency_announcements set send_hold_until = now() - interval '1 minute' where send_hold = 'daily_limit';");
    expect(await claim(10)).toHaveLength(3);
    expect((await ann(id)).send_hold).toBeNull();
  });
  it("se iau numai câte locuri au rămas, socotind și newsletterele trimise azi", async () => {
    const id = await started();
    await outreach(1498);
    const [a] = await claim(1);
    await db.query("select agency_announcement_result($1, true, null, 'gmail-1')", [a!.recipient_id]);
    expect(await claim(10)).toHaveLength(1);
    expect(await statuses(id)).toEqual(["pending", "sending", "sent"]);
  });
  it("429 de la Gmail: destinatarul rămâne în așteptare, cu reluare automată după 24 de ore", async () => {
    const id = await started();
    const [a] = await claim();
    await db.query("select agency_announcement_hold($1, 'quota')", [a!.recipient_id]);
    expect(await statuses(id)).toEqual(["pending", "pending", "pending"]);
    const held = await ann(id);
    expect(held.send_hold).toBe("quota");
    expect(new Date(held.send_hold_until!).getTime()).toBeGreaterThan(Date.now() + 23 * 3_600_000);
    expect(await claim(10)).toEqual([]);
  });
});

describe("rezultatele", () => {
  const list = async () => { await as(SUPER); try { return await rows<Record<string, number | string | null>>("select * from agency_announcement_results_list()"); } finally { await as(null); } };
  it("toate eșuate: „Netrimisă”, cu cei eșuați reluabili", async () => {
    const id = await started();
    for (const r of await claim(3)) await db.query("select agency_announcement_result($1, false, 'Refuz', '', true)", [r.recipient_id]);
    const row = (await list()).find((r) => r["id"] === id)!;
    expect(row).toMatchObject({ status: "sent", accepted: 0, failed: 3 });
    expect(newsletterState({ status: String(row["status"]), accepted: Number(row["accepted"]), failed: Number(row["failed"]) }).label).toBe("Netrimisă");
    expect((await one<{ n: number }>("select count(*)::int n from agency_announcement_recipients where announcement_id = $1 and status = 'failed' and retryable", [id])).n).toBe(3);
  });
  it("„Livrate” rămâne fără cifră la trimiterea prin Gmail; apăsările și dezabonările se numără", async () => {
    const id = await started();
    for (const [i, r] of (await claim(3)).entries()) await db.query("select agency_announcement_result($1, true, null, $2)", [r.recipient_id, `gmail-${i}`]);
    const recs = await rows<{ click_code: string; token: string }>(`select r.click_code, s.token from agency_announcement_recipients r
      join agency_announcement_subscriptions s on s.user_id = r.user_id where r.announcement_id = $1 order by r.email`, [id]);
    await db.query("select agency_announcement_click($1, 1, true)", [recs[0]!.click_code]);
    await db.query("select agency_announcement_unsubscribe_from($1, $2, false)", [recs[1]!.token, recs[1]!.click_code]);
    const row = (await list()).find((r) => r["id"] === id)!;
    expect(row).toMatchObject({ status: "sent", accepted: 3, failed: 0, delivered: null, clicked_agencies: 1, unsubscribed: 1 });
    expect(deliveredOf(row["delivered"] as number | null, row["accepted"] as number)).toBe("–");
    await as(SUPER);
    const per = await rows<{ delivered: number | null; clicked: number | null; unsubscribed: number | null; accepted: number }>("select * from agency_announcement_results($1)", [id]);
    await as(null);
    expect(per.every((r) => r.delivered === null)).toBe(true);
    expect(per.reduce((n, r) => n + (r.clicked ?? 0), 0)).toBe(1);
    expect(per.reduce((n, r) => n + (r.unsubscribed ?? 0), 0)).toBe(1);
    expect((await rows("select 1 from agency_announcement_recipients where announcement_id = $1 and channel = 'gmail'", [id]))).toHaveLength(3);
  });
});
