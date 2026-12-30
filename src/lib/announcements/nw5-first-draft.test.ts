/**
 * NW5 — migrarea care pregătește ciorna „Habitoo 2.0 este aici”, pe migrările reale, într-o bază locală (PGlite):
 * rulată de două ori, pe o ciornă deja modificată și fără nicio ciornă goală. Nu trimite și nu programează nimic.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readdirSync, readFileSync } from "node:fs";
import { announcementSectionsText, renderAnnouncementEmail } from "./content";
import { announcementSectionErrors, parseAnnouncementSections } from "./sections";
import { placeholderErrors } from "./templates";

let db: PGlite;
const NW5 = readFileSync(process.env["NW5_SQL"] ?? `drizzle/migrations/${readdirSync("drizzle/migrations").find((f) => f.includes("nw5_first_newsletter_draft"))}`, "utf8").replaceAll("--> statement-breakpoint", "");
const run = () => db.exec(NW5);
type Row = { id: string; status: string; category: string; subject: string; body: string; sections: unknown[]; audience: string; organization_ids: string[] | null; in_app: boolean; scheduled_at: string | null; started_at: string | null };
const all = async () => (await db.query<Row>("select * from agency_announcements order by created_at, id")).rows;
const emptyDraft = async () => (await db.query<{ id: string }>("insert into agency_announcements(category) values('features') returning id")).rows[0]!.id;
const SUBJECT = "Habitoo 2.0 este aici";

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
create table platform_settings(key text primary key, value jsonb not null default '{}'::jsonb, updated_at timestamptz not null default now(), updated_by uuid);
create schema storage; create table storage.objects(id uuid primary key default gen_random_uuid(), bucket_id text not null, name text not null);
alter table storage.objects enable row level security; grant usage on schema storage to authenticated, anon;
grant select, insert, update, delete on storage.objects to authenticated, anon;`);
  for (const f of ["0409_nl1_agency_announcements.sql", "0410_nl1_agency_announcement_list.sql", "0411_nl1_agency_announcement_audience_trim.sql", "0412_nl1_agency_announcement_audience_all_but_cancelled.sql", "0413_nl1_agency_announcement_audience_no_manual_suspended.sql", "0414_nl2_agency_announcement_media.sql", "0465_nw1_announcement_sections.sql", "0467_nw4_newsletter_results.sql"])
    await db.exec(readFileSync(`drizzle/migrations/${f}`, "utf8").replaceAll("--> statement-breakpoint", ""));
});
afterAll(async () => db.close());
beforeEach(async () => { await db.exec("delete from agency_announcements; delete from platform_settings; delete from notifications;"); });

describe("ciorna „Habitoo 2.0 este aici”", () => {
  it("completează ciorna goală existentă, fără să o trimită sau să o programeze", async () => {
    const id = await emptyDraft();
    await run();
    const rows = await all();
    expect(rows).toHaveLength(1);
    const a = rows[0]!;
    expect(a).toMatchObject({ id, status: "draft", category: "features", subject: SUBJECT, audience: "admins", organization_ids: null, in_app: true, scheduled_at: null, started_at: null });
    expect((await db.query("select 1 from agency_announcement_recipients")).rows).toEqual([]);
    expect((await db.query("select 1 from notifications")).rows).toEqual([]);
    expect((await db.query<{ value: { announcement_id: string } }>("select value from platform_settings where key = 'nw5_newsletter_draft'")).rows[0]!.value.announcement_id).toBe(id);
  });
  it("conținutul este cel cerut, trece regulile secțiunilor și nu are texte de completat", async () => {
    await emptyDraft();
    await run();
    const a = (await all())[0]!;
    expect(announcementSectionErrors(a.sections)).toEqual([]);
    const sections = parseAnnouncementSections(a.sections);
    expect(sections.map((s) => s.type)).toEqual(["titlu", "text", "lista", "buton"]);
    expect(sections[0]).toEqual({ type: "titlu", label: "Funcții noi", title: SUBJECT, subtitle: "Am refăcut platforma, ca să ajungi mai repede la ce ai de făcut.", habi: true });
    expect(sections[1]).toMatchObject({ text: expect.stringMatching(/Bună, \{prenume\},\nIată ce găsești nou când intri azi în contul agenției tale:$/) });
    expect(sections[2]).toMatchObject({ rows: [
      { title: "Design nou, mai clar", text: "Iconițe colorate și ecrane mai simple, pe calculator și pe telefon." },
      { title: "Habi, așa cum îl vrei tu", text: "Îi alegi numele, modelul și culoarea. Fiecare agent are asistentul lui." },
      { title: "Top acțiuni, mai repede", text: "Lista cu ce contează azi apare acum în câteva secunde." },
      { title: "Contracte cu două persoane", text: "Doi proprietari sau doi cumpărători, pe aceeași parte a contractului." },
    ] });
    expect(sections[3]).toEqual({ type: "buton", label: "Vezi ce e nou", url: "https://crm.habitoo.ro" });
    expect(a.body).toBe(announcementSectionsText(sections));
    expect(placeholderErrors(a.subject, sections)).toEqual([]);
    // „Ai o întrebare?…” apare o singură dată în e-mail: îl adaugă designul, sub buton.
    const mail = renderAnnouncementEmail({ category: a.category, subject: a.subject, body: a.body, sections }, { firstName: "Ana Exemplu" });
    expect(mail.html.split("Ai o întrebare? Răspunde la acest e-mail, îl citim noi.")).toHaveLength(2);
    expect(mail.html).toContain("Bună, Ana,");
    expect(mail.html).not.toContain("{prenume}");
  });
  it("rulată de două ori nu dublează și nu schimbă nimic", async () => {
    await emptyDraft();
    await run();
    const first = await all();
    await run();
    expect(await all()).toEqual(first);
  });
  it("nu suprascrie ce a modificat superadminul după prima rulare, nici dacă a golit ciorna", async () => {
    const id = await emptyDraft();
    await run();
    await db.query("update agency_announcements set subject = 'Subiect schimbat de superadmin', in_app = false where id = $1", [id]);
    await run();
    expect(await all()).toMatchObject([{ id, subject: "Subiect schimbat de superadmin", in_app: false }]);
    await db.query("update agency_announcements set subject = '', body = '', sections = '[]' where id = $1", [id]);
    await db.exec("insert into agency_announcements(category) values('portals')");
    await run();
    expect((await all()).map((r) => r.subject)).toEqual(["", ""]);
  });
  it("o ciornă deja modificată rămâne neatinsă; se creează una nouă, o singură dată", async () => {
    const id = (await db.query<{ id: string }>("insert into agency_announcements(category, subject, body) values('important','Ciorna mea','Textul meu') returning id")).rows[0]!.id;
    await run(); await run();
    const rows = await all();
    expect(rows).toHaveLength(2);
    expect(rows.find((r) => r.id === id)).toMatchObject({ subject: "Ciorna mea", body: "Textul meu", category: "important", in_app: false });
    expect(rows.find((r) => r.id !== id)).toMatchObject({ status: "draft", subject: SUBJECT, audience: "admins", organization_ids: null, in_app: true, scheduled_at: null });
  });
  it("un newsletter gol, dar programat sau cu doar un subiect, nu este o ciornă goală", async () => {
    await db.exec(`insert into agency_announcements(category, status, scheduled_at) values('features','scheduled', now() + interval '1 day');
insert into agency_announcements(category, subject) values('features','Doar un subiect');`);
    await run();
    const rows = await all();
    expect(rows).toHaveLength(3);
    expect(rows.filter((r) => r.subject === SUBJECT)).toHaveLength(1);
    expect(rows.filter((r) => r.status === "scheduled")).toMatchObject([{ subject: "", body: "" }]);
  });
});
