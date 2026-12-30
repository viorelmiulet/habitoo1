/**
 * NW4 — rezultatele newsletterului pe migrările reale, într-o bază de date locală (PGlite):
 * evenimente repetate și în altă ordine, plângere de spam, apăsare numărată o dată, dezabonare numărată, acces.
 * Numai date inventate; nimic nu trimite e-mailuri.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readdirSync, readFileSync } from "node:fs";

let db: PGlite;
const u = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [ORG_A, ORG_B] = [u(1), u(2)];
const [SUPER, ADMIN_A, AGENT_A, ADMIN_B] = [u(10), u(11), u(12), u(21)];
const as = (uid: string | null, role = "authenticated") => db.exec(uid ? `reset role; set test.uid='${uid}'; set role ${role};` : "reset role; set test.uid='';");
const rows = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows;
const one = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => (await rows<T>(sql, params))[0]!;
const BUTTON = "https://crm.habitoo.ro/app";
const SECTIONS = [
  { type: "titlu", label: "Versiune nouă", title: "Exemplu 2.0 este aici", subtitle: "", habi: true },
  { type: "text", text: "Bună, {prenume}, acesta este un text inventat." },
  { type: "buton", label: "Deschide platforma", url: BUTTON },
];
type Rec = { id: string; user_id: string; click_code: string; provider_message_id: string; token: string };
/** Trimite un newsletter inventat către administratorii celor două agenții și întoarce destinatarii. */
async function sent(over: { category?: string; sections?: unknown[] } = {}): Promise<{ id: string; recs: Rec[] }> {
  const id = (await one<{ id: string }>("insert into agency_announcements(category,subject,body,audience,sections) values($1,'Exemplu','Text','all_users',$2) returning id",
    [over.category ?? "features", JSON.stringify(over.sections ?? SECTIONS)])).id;
  await as(SUPER); await db.query("select agency_announcement_send($1)", [id]); await as(null);
  const claimed = await rows<{ recipient_id: string }>("select * from agency_announcement_claim(10)");
  for (const [i, c] of claimed.entries()) await db.query("select agency_announcement_result($1, true, null, $2)", [c.recipient_id, `msg-${id}-${i}@mg.example.test`]);
  const recs = await rows<Rec>(`select r.id, r.user_id, r.click_code, r.provider_message_id, s.token from agency_announcement_recipients r
    join agency_announcement_subscriptions s on s.user_id = r.user_id where r.announcement_id = $1 order by r.email`, [id]);
  return { id, recs };
}
const event = async (rec: Rec, key: string, kind: string, at = "2027-01-04T08:00:00Z") =>
  (await one<{ r: string }>("select agency_announcement_delivery_event($1,$2,$3,$4) r", [rec.provider_message_id, key, kind, at])).r;
const state = (id: string) => one<{ delivered_at: string | null; bounced_at: string | null; complained_at: string | null; clicked_at: string | null; unsubscribed_at: string | null }>(
  "select delivered_at, bounced_at, complained_at, clicked_at, unsubscribed_at from agency_announcement_recipients where id = $1", [id]);
const list = async () => { await as(SUPER); try { return await rows<Record<string, number | string | null>>("select * from agency_announcement_results_list()"); } finally { await as(null); } };
const NW4 = process.env["NW4_SQL"] ?? `drizzle/migrations/${readdirSync("drizzle/migrations").find((f) => f.includes("nw4_newsletter_results"))}`;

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
grant select, insert, update, delete on storage.objects to authenticated, anon;`);
  for (const f of ["0409_nl1_agency_announcements.sql", "0410_nl1_agency_announcement_list.sql", "0411_nl1_agency_announcement_audience_trim.sql", "0412_nl1_agency_announcement_audience_all_but_cancelled.sql", "0413_nl1_agency_announcement_audience_no_manual_suspended.sql", "0414_nl2_agency_announcement_media.sql", "0465_nw1_announcement_sections.sql"])
    await db.exec(readFileSync(`drizzle/migrations/${f}`, "utf8").replaceAll("--> statement-breakpoint", ""));
  // Un destinatar trimis înainte de NW4: rămâne fără cod și fără rezultate.
  await db.exec(`insert into organizations(id,name) values ('${u(90)}','Veche');
insert into agency_announcements(id,category,subject,body,status,started_at) values ('${u(91)}','features','Vechi','Text','sent',now() - interval '40 days');
insert into agency_announcement_recipients(announcement_id,user_id,organization_id,email,status,provider_message_id) values ('${u(91)}','${u(92)}','${u(90)}','vechi@example.com','sent','vechi@mg.example.test');`);
  await db.exec(readFileSync(NW4, "utf8").replaceAll("--> statement-breakpoint", ""));
});
afterAll(async () => db.close());

beforeEach(async () => {
  await as(null);
  await db.exec(`
delete from agency_announcements where id <> '${u(91)}'; delete from agency_announcement_subscriptions; delete from notifications;
delete from user_roles; delete from profiles; delete from organizations where id <> '${u(90)}';
insert into organizations(id,name,status) values ('${ORG_A}','Agenția Exemplu A','active'),('${ORG_B}','Agenția Exemplu B','trial');
insert into profiles(id,organization_id,email) values ('${SUPER}',null,'super@habitoo.test'),
 ('${ADMIN_A}','${ORG_A}','admin.a@example.com'),('${AGENT_A}','${ORG_A}','agent.a@example.com'),('${ADMIN_B}','${ORG_B}','admin.b@example.com');
insert into user_roles values ('${SUPER}',null,'superadmin'),('${ADMIN_A}','${ORG_A}','agency_admin'),('${AGENT_A}','${ORG_A}','agent'),('${ADMIN_B}','${ORG_B}','agency_admin');`);
});

describe("livrarea", () => {
  it("leagă evenimentul de destinatar prin identificatorul mesajului; cel necunoscut nu scrie nimic", async () => {
    const { recs } = await sent();
    expect(await event(recs[0]!, "ev-1", "delivered")).toBe("delivered");
    expect((await state(recs[0]!.id)).delivered_at).not.toBeNull();
    expect((await state(recs[1]!.id)).delivered_at).toBeNull();
    expect((await one<{ r: string }>("select agency_announcement_delivery_event('alt-mesaj@mg.example.test','ev-2','delivered',now()) r")).r).toBe("unmatched");
    expect((await one<{ r: string }>("select agency_announcement_delivery_event($1,'ev-3','opened',now()) r", [recs[0]!.provider_message_id])).r).toBe("ignored");
    expect((await one<{ n: number }>("select count(*)::int n from agency_announcement_events")).n).toBe(1);
  });
  it("evenimentele repetate nu se aplică de două ori", async () => {
    const { recs } = await sent();
    expect(await event(recs[0]!, "ev-1", "delivered", "2027-01-04T08:00:00Z")).toBe("delivered");
    expect(await event(recs[0]!, "ev-1", "delivered", "2027-01-05T09:00:00Z")).toBe("duplicate");
    expect(await event(recs[0]!, "ev-1", "failed", "2027-01-05T09:00:00Z")).toBe("duplicate");
    const s = await state(recs[0]!.id);
    expect(new Date(s.delivered_at!).toISOString()).toBe("2027-01-04T08:00:00.000Z");
    expect(s.bounced_at).toBeNull();
    expect((await one<{ n: number }>("select count(*)::int n from agency_announcement_events")).n).toBe(1);
  });
  it("ordinea greșită dă aceeași stare ca ordinea firească", async () => {
    const { id, recs } = await sent();
    // Destinatarul 1: plângerea sosește înaintea livrării. Destinatarul 2: respingerea sosește înaintea unui „livrat” întârziat.
    await event(recs[0]!, "a-1", "complained", "2027-01-04T10:00:00Z");
    await event(recs[0]!, "a-2", "delivered", "2027-01-04T08:00:00Z");
    await event(recs[1]!, "b-1", "failed", "2027-01-04T08:05:00Z");
    await event(recs[1]!, "b-2", "delivered", "2027-01-04T08:00:00Z");
    const a = await state(recs[0]!.id), b = await state(recs[1]!.id);
    expect([a.delivered_at, a.complained_at].every(Boolean)).toBe(true);
    expect(b.bounced_at).not.toBeNull();
    const row = (await list()).find((x) => x["id"] === id)!;
    // Respins definitiv nu se numără la livrate, chiar dacă a sosit și un „livrat”.
    expect(row["delivered"]).toBe(1);
    expect(row["failed"]).toBe(1);
  });
  it("plângerea de spam dezabonează persoana de la noutăți și se numără la acel newsletter", async () => {
    const { id, recs } = await sent();
    await event(recs[0]!, "c-1", "complained");
    const sub = await one<{ news_unsubscribed_at: string | null }>("select news_unsubscribed_at from agency_announcement_subscriptions where user_id = $1", [recs[0]!.user_id]);
    expect(sub.news_unsubscribed_at).not.toBeNull();
    expect((await rows("select 1 from agency_announcement_audience('all_users', null, 'features') where user_id = $1 and unsubscribed", [recs[0]!.user_id]))).toHaveLength(1);
    // Mesajele de serviciu ajung în continuare.
    expect((await rows("select 1 from agency_announcement_audience('all_users', null, 'important') where user_id = $1 and not unsubscribed", [recs[0]!.user_id]))).toHaveLength(1);
    expect((await list()).find((x) => x["id"] === id)!["unsubscribed"]).toBe(1);
  });
});

describe("apăsarea butonului", () => {
  it("duce numai la linkul salvat și se numără o singură dată pe destinatar", async () => {
    const { id, recs } = await sent();
    expect((await one<{ r: string }>("select agency_announcement_click($1, 2, true) r", [recs[0]!.click_code])).r).toBe(BUTTON);
    const first = (await state(recs[0]!.id)).clicked_at;
    expect(first).not.toBeNull();
    expect((await one<{ r: string }>("select agency_announcement_click($1, 2, true) r", [recs[0]!.click_code])).r).toBe(BUTTON);
    expect((await state(recs[0]!.id)).clicked_at).toEqual(first);
    // Un indice greșit duce tot la butonul salvat, niciodată în altă parte.
    expect((await one<{ r: string }>("select agency_announcement_click($1, 99, false) r", [recs[1]!.click_code])).r).toBe(BUTTON);
    expect((await list()).find((x) => x["id"] === id)!["clicked_agencies"]).toBe(1);
  });
  it("doi oameni din aceeași agenție înseamnă o singură agenție", async () => {
    const { id, recs } = await sent();
    for (const r of recs) await db.query("select agency_announcement_click($1, 2, true)", [r.click_code]);
    expect((await list()).find((x) => x["id"] === id)!["clicked_agencies"]).toBe(2);
    await as(SUPER);
    const per = await rows<{ agency: string; clicked: number }>("select agency, clicked from agency_announcement_results($1)", [id]);
    await as(null);
    expect(per).toEqual([{ agency: "Agenția Exemplu A", clicked: 2 }, { agency: "Agenția Exemplu B", clicked: 1 }]);
  });
  it("verificarea automată primește linkul, dar nu se numără", async () => {
    const { recs } = await sent();
    expect((await one<{ r: string }>("select agency_announcement_click($1, 2, false) r", [recs[0]!.click_code])).r).toBe(BUTTON);
    expect((await state(recs[0]!.id)).clicked_at).toBeNull();
  });
  it("codul necunoscut sau greșit nu întoarce nicio adresă", async () => {
    await sent();
    for (const code of ["a".repeat(64), "", "https://alt-site.example", "' or 1=1 --"])
      expect((await one<{ r: string | null }>("select agency_announcement_click($1, 0, true) r", [code])).r).toBeNull();
  });
  it("un newsletter fără buton sau încă netrimis nu redirecționează", async () => {
    const { recs } = await sent({ sections: SECTIONS.slice(0, 2) });
    expect((await one<{ r: string | null }>("select agency_announcement_click($1, 0, true) r", [recs[0]!.click_code])).r).toBeNull();
    expect((await state(recs[0]!.id)).clicked_at).toBeNull();
  });
});

describe("dezabonarea numărată la newsletter", () => {
  it("se notează numai cu perechea de coduri a aceleiași persoane; reabonarea o șterge", async () => {
    const { id, recs } = await sent();
    await db.exec("reset role; set test.uid=''; set role anon;");
    expect((await one<{ r: boolean }>("select agency_announcement_unsubscribe_from($1,$2) r", [recs[0]!.token, recs[1]!.click_code])).r).toBe(false);
    expect((await one<{ r: boolean }>("select agency_announcement_unsubscribe_from($1,$2) r", [recs[0]!.token, recs[0]!.click_code])).r).toBe(true);
    await as(null);
    expect((await list()).find((x) => x["id"] === id)!["unsubscribed"]).toBe(1);
    await db.query("select agency_announcement_unsubscribe_from($1,$2,true)", [recs[0]!.token, recs[0]!.click_code]);
    expect((await list()).find((x) => x["id"] === id)!["unsubscribed"]).toBe(0);
  });
});

describe("lista și accesul", () => {
  it("datele care nu există sunt NULL („–”), nu 0", async () => {
    const draft = (await one<{ id: string }>("insert into agency_announcements(category,subject,body) values('features','Ciornă','Text') returning id")).id;
    const service = await sent({ category: "important", sections: SECTIONS.slice(0, 2) });
    const all = await list();
    const d = all.find((x) => x["id"] === draft)!;
    expect([d["delivered"], d["clicked_agencies"], d["unsubscribed"]]).toEqual([null, null, null]);
    const old = all.find((x) => x["id"] === u(91))!;
    expect([old["delivered"], old["clicked_agencies"], old["unsubscribed"]]).toEqual([null, null, null]);
    const s = all.find((x) => x["id"] === service.id)!;
    // Trimis, urmărit, fără buton și mesaj de serviciu: livrate 0 (încă niciun eveniment), restul fără date.
    expect([s["delivered"], s["clicked_agencies"], s["unsubscribed"]]).toEqual([0, null, null]);
  });
  it("cifrele de sus: agenții abonate, trimise luna aceasta, apăsări la ultimul newsletter", async () => {
    await as(SUPER);
    const empty = (await one<{ o: Record<string, unknown> }>("select agency_announcement_overview() o")).o;
    await as(null);
    expect(empty).toMatchObject({ agencies_total: 2, agencies_subscribed: 2, sent_this_month: 0, last_clicked_agencies: null });
    const { recs } = await sent();
    await db.query("select agency_announcement_click($1, 2, true)", [recs[0]!.click_code]);
    await as(ADMIN_B); await db.query("select agency_announcement_news_set(false)"); await as(SUPER);
    const o = (await one<{ o: Record<string, unknown> }>("select agency_announcement_overview() o")).o;
    await as(null);
    expect(o).toMatchObject({ agencies_total: 2, agencies_subscribed: 1, sent_this_month: 1, last_clicked_agencies: 1 });
  });
  it("numai superadminul citește rezultatele; funcțiile de scriere nu se pot apela din browser", async () => {
    const { id, recs } = await sent();
    await event(recs[0]!, "z-1", "delivered");
    for (const who of [ADMIN_A, AGENT_A]) {
      await as(who);
      await expect(db.query("select * from agency_announcement_results_list()")).rejects.toThrow();
      await expect(db.query("select agency_announcement_overview()")).rejects.toThrow();
      await expect(db.query("select * from agency_announcement_results($1)", [id])).rejects.toThrow();
      expect(await rows("select 1 from agency_announcement_events")).toEqual([]);
      expect(await rows("select 1 from agency_announcement_recipients")).toEqual([]);
      await expect(db.query("select agency_announcement_click($1, 0, true)", [recs[0]!.click_code])).rejects.toThrow(/permission denied/);
      await expect(db.query("select agency_announcement_delivery_event('x','y','delivered',now())")).rejects.toThrow(/permission denied/);
      await expect(db.query("insert into agency_announcement_events(announcement_id,recipient_id,event_key,kind,occurred_at) values($1,$2,'k','delivered',now())", [id, recs[0]!.id])).rejects.toThrow();
    }
    await db.exec("reset role; set test.uid=''; set role anon;");
    await expect(db.query("select 1 from agency_announcement_events")).rejects.toThrow(/permission denied/);
    await expect(db.query("select agency_announcement_click($1, 0, true)", [recs[0]!.click_code])).rejects.toThrow(/permission denied/);
    await as(SUPER);
    expect(await rows("select 1 from agency_announcement_events")).toHaveLength(1);
    await as(null);
  });
});
