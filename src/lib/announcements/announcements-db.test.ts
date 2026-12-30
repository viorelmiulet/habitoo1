/**
 * NL1 — regulile comunicărilor pe migrările reale, într-o bază de date locală (PGlite):
 * destinatari, pornire, luare atomică, dezabonare, notificări în CRM și RLS.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";

let db: PGlite;
const u = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [ORG_A, ORG_B, ORG_DEMO, ORG_SUSP] = [u(1), u(2), u(3), u(4)];
const [SUPER, ADMIN_A, AGENT_A, INACTIVE_A, ADMIN_B, AGENT_B, ADMIN_DEMO, ADMIN_SUSP] = [u(10), u(11), u(12), u(13), u(21), u(22), u(31), u(41)];
const as = (uid: string | null, role = "authenticated") => db.exec(uid ? `reset role; set test.uid='${uid}'; set role ${role};` : "reset role; set test.uid='';");
const rows = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows;
const audience = async (aud: string, orgs: string[] | null, category: string) =>
  (await rows<{ user_id: string; unsubscribed: boolean }>("select user_id, unsubscribed from agency_announcement_audience($1,$2,$3)", [aud, orgs, category]));
const ids = (list: { user_id: string }[]) => list.map((r) => r.user_id).sort();
async function draft(over: Record<string, unknown> = {}) {
  const v = { category: "features", subject: "Noutate", body: "Text", audience: "admins", organization_ids: null, in_app: false, ...over };
  return (await rows<{ id: string }>("insert into agency_announcements(category,subject,body,audience,organization_ids,in_app) values($1,$2,$3,$4,$5,$6) returning id",
    [v.category, v.subject, v.body, v.audience, v.organization_ids, v.in_app]))[0]!.id;
}
const send = async (id: string) => { await as(SUPER); try { return (await rows<{ c: { total: number; pending: number; skipped: number } }>("select agency_announcement_send($1) c", [id]))[0]!.c; } finally { await as(null); } };
const unsubscribeUser = async (uid: string) => { await as(uid); await db.query("select agency_announcement_news_set(false)"); await as(null); };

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
-- Definiția reală din baza de date.
create function is_superadmin() returns boolean language sql stable security definer set search_path to 'public' as $$
  select exists (select 1 from public.user_roles where user_id = auth.uid() and role = 'superadmin') $$;`);
  // NL2 — tabelul de fișiere al stocării, redus la coloanele folosite de politicile comunicărilor.
  await db.exec(`create schema storage; create table storage.objects(id uuid primary key default gen_random_uuid(), bucket_id text not null, name text not null);
alter table storage.objects enable row level security; grant usage on schema storage to authenticated, anon;
grant select, insert, update, delete on storage.objects to authenticated, anon;`);
  for (const f of ["0409_nl1_agency_announcements.sql", "0410_nl1_agency_announcement_list.sql", "0411_nl1_agency_announcement_audience_trim.sql", "0412_nl1_agency_announcement_audience_all_but_cancelled.sql", "0413_nl1_agency_announcement_audience_no_manual_suspended.sql", "0414_nl2_agency_announcement_media.sql", "0465_nw1_announcement_sections.sql"])
    await db.exec(readFileSync(`drizzle/migrations/${f}`, "utf8").replaceAll("--> statement-breakpoint", ""));
});
afterAll(async () => db.close());

beforeEach(async () => {
  await as(null);
  await db.exec(`
delete from agency_announcements; delete from agency_announcement_subscriptions; delete from notifications;
delete from user_roles; delete from profiles; delete from organizations;
insert into organizations(id,name,status,is_demo) values ('${ORG_A}','A','active',false),('${ORG_B}','B','trial',false),('${ORG_DEMO}','Demo','active',true),('${ORG_SUSP}','Anulată','cancelled',false);
insert into profiles(id,organization_id,email,is_active) values
 ('${SUPER}',null,'super@habitoo.test',true),
 ('${ADMIN_A}','${ORG_A}','admin.a@example.com',true),('${AGENT_A}','${ORG_A}','agent.a@example.com',true),('${INACTIVE_A}','${ORG_A}','fost.a@example.com',false),
 ('${ADMIN_B}','${ORG_B}','Admin.B@example.com ',true),('${AGENT_B}','${ORG_B}',null,true),
 ('${ADMIN_DEMO}','${ORG_DEMO}','demo@example.com',true),('${ADMIN_SUSP}','${ORG_SUSP}','susp@example.com',true);
insert into user_roles values ('${SUPER}',null,'superadmin'),
 ('${ADMIN_A}','${ORG_A}','agency_admin'),('${AGENT_A}','${ORG_A}','agent'),('${INACTIVE_A}','${ORG_A}','agency_admin'),
 ('${ADMIN_B}','${ORG_B}','agency_admin'),('${AGENT_B}','${ORG_B}','agent'),('${ADMIN_DEMO}','${ORG_DEMO}','agency_admin'),('${ADMIN_SUSP}','${ORG_SUSP}','agency_admin');`);
});

describe("calculul destinatarilor", () => {
  it("implicit doar administratorii; „toți” include și agenții activi cu email", async () => {
    expect(ids(await audience("admins", null, "features"))).toEqual([ADMIN_A, ADMIN_B].sort());
    expect(ids(await audience("all_users", null, "features"))).toEqual([ADMIN_A, AGENT_A, ADMIN_B].sort());
  });
  it("doar agențiile alese", async () => {
    expect(ids(await audience("all_users", [ORG_A], "features"))).toEqual([ADMIN_A, AGENT_A].sort());
    expect(ids(await audience("admins", [ORG_B], "features"))).toEqual([ADMIN_B]);
  });
  it("organizația demo și agenția anulată sunt excluse mereu, chiar alese explicit", async () => {
    expect(await audience("all_users", [ORG_DEMO, ORG_SUSP], "important")).toEqual([]);
  });
  it("agențiile suspendate de superadmin sunt excluse; cele suspendate la expirare și restul primesc comunicările", async () => {
    const set = async (status: string, reason: string | null) =>
      db.query("update organizations set status=$1, suspended_reason=$2 where id=$3", [status, reason, ORG_SUSP]);
    for (const [status, reason] of [["pending_approval", null], ["trial", null], ["active", null], ["suspended", "trial_expired"], ["suspended", "subscription_expired"]] as const) {
      await set(status, reason);
      expect(ids(await audience("admins", [ORG_SUSP], "features"))).toEqual([ADMIN_SUSP]);
    }
    for (const reason of [null, "manual", "neplată"]) {
      await set("suspended", reason);
      expect(await audience("all_users", [ORG_SUSP], "important")).toEqual([]);
      expect(await audience("admins", null, "maintenance")).toHaveLength(2);
    }
    await set("cancelled", null);
    expect(await audience("admins", null, "maintenance")).toHaveLength(2);
  });
  it("dezabonații sunt excluși doar la „Funcții noi” și „Portaluri noi”", async () => {
    await unsubscribeUser(ADMIN_A);
    for (const c of ["features", "portals"]) expect((await audience("admins", null, c)).find((r) => r.user_id === ADMIN_A)?.unsubscribed).toBe(true);
    for (const c of ["maintenance", "important"]) expect((await audience("admins", null, c)).find((r) => r.user_id === ADMIN_A)?.unsubscribed).toBe(false);
    await as(SUPER);
    const p = async (c: string) => (await rows<{ p: { recipients: number; unsubscribed: number; agencies: number } }>("select agency_announcement_preview('admins', null, $1) p", [c]))[0]!.p;
    expect(await p("features")).toEqual({ recipients: 1, unsubscribed: 1, agencies: 1 });
    expect(await p("maintenance")).toEqual({ recipients: 2, unsubscribed: 0, agencies: 2 });
  });
});

describe("trimiterea", () => {
  it("fixează destinatarii, sare dezabonații și nu ia niciun destinatar de două ori", async () => {
    await unsubscribeUser(ADMIN_B);
    const id = await draft({ audience: "all_users" });
    expect(await send(id)).toMatchObject({ total: 3, pending: 2, skipped: 1 });
    const first = await rows<{ recipient_id: string; email: string; token: string }>("select * from agency_announcement_claim(1)");
    const second = await rows<{ recipient_id: string; email: string }>("select * from agency_announcement_claim(5)");
    expect(first).toHaveLength(1);
    expect(second).toHaveLength(1);
    expect(first[0]!.recipient_id).not.toBe(second[0]!.recipient_id);
    expect(first[0]!.token).toMatch(/^[a-f0-9]{64}$/);
    expect(await rows("select * from agency_announcement_claim(5)")).toEqual([]);
    await db.query("select agency_announcement_result($1, true, null, 'm1')", [first[0]!.recipient_id]);
    await db.query("select agency_announcement_result($1, false, 'Refuzat', null, true)", [second[0]!.recipient_id]);
    const state = await rows<{ email: string; status: string; error: string | null }>("select email, status, error from agency_announcement_recipients where announcement_id=$1 order by email", [id]);
    expect(state.map((r) => r.status).sort()).toEqual(["failed", "sent", "skipped"]);
    expect(state.find((r) => r.status === "skipped")).toMatchObject({ email: "admin.b@example.com", error: "Dezabonat de la noutăți" });
    expect((await rows<{ status: string }>("select status from agency_announcements where id=$1", [id]))[0]!.status).toBe("sent");
  });
  it("a doua pornire a aceleiași comunicări e refuzată și nu dublează destinatarii", async () => {
    const id = await draft();
    await send(id);
    await expect(send(id)).rejects.toThrow("deja trimisă");
    expect((await rows<{ n: number }>("select count(*)::int n from agency_announcement_recipients where announcement_id=$1", [id]))[0]!.n).toBe(2);
  });
  it("cine se dezabonează după pornire nu mai primește noutatea", async () => {
    const id = await draft();
    await send(id);
    const token = (await rows<{ token: string }>("select token from agency_announcement_subscriptions where user_id=$1", [ADMIN_A]))[0]!.token;
    await db.query("select agency_announcement_unsubscribe($1)", [token]);
    const claimed = await rows<{ email: string }>("select * from agency_announcement_claim(10)");
    expect(claimed.map((r) => r.email)).toEqual(["admin.b@example.com"]);
  });
  it("reia doar eșecurile sigure, nu trimiterile întrerupte", async () => {
    const id = await draft();
    await send(id);
    const [a, b] = await rows<{ recipient_id: string }>("select * from agency_announcement_claim(2)");
    await db.query("select agency_announcement_result($1, false, 'Refuzat', null, true)", [a!.recipient_id]);
    await db.query("update agency_announcement_recipients set claimed_at = now() - interval '11 minutes' where id=$1", [b!.recipient_id]);
    expect(await rows("select * from agency_announcement_claim(2)")).toEqual([]);
    expect((await rows<{ error: string }>("select error from agency_announcement_recipients where id=$1", [b!.recipient_id]))[0]!.error).toContain("întreruptă");
    await as(SUPER);
    expect((await rows<{ n: number }>("select agency_announcement_retry_failed($1) n", [id]))[0]!.n).toBe(1);
    await as(null);
    const again = await rows<{ recipient_id: string }>("select * from agency_announcement_claim(5)");
    expect(again.map((r) => r.recipient_id)).toEqual([a!.recipient_id]);
  });
  it("comunicarea programată pornește doar la ora ei", async () => {
    const id = await draft();
    await as(SUPER);
    await expect(db.query("select agency_announcement_schedule($1, now() - interval '1 minute')", [id])).rejects.toThrow("viitor");
    await db.query("select agency_announcement_schedule($1, now() + interval '1 hour')", [id]);
    await as(null);
    expect(await rows("select * from agency_announcement_claim(5)")).toEqual([]);
    expect((await rows<{ n: number }>("select count(*)::int n from agency_announcement_recipients"))[0]!.n).toBe(0);
    await db.query("update agency_announcements set scheduled_at = now() - interval '1 second' where id=$1", [id]);
    expect(await rows("select * from agency_announcement_claim(5)")).toHaveLength(2);
  });
});

describe("notificarea în CRM", () => {
  it("se creează doar când e bifată, câte una pe utilizator, cu link către textul complet", async () => {
    await send(await draft({ in_app: false }));
    expect(await rows("select 1 from notifications")).toEqual([]);
    const id = await draft({ in_app: true, category: "maintenance", subject: "Mentenanță duminică" });
    await send(id);
    const n = await rows<{ user_id: string; title: string; link: string; type: string }>("select user_id, title, link, type from notifications order by user_id");
    expect(n.map((x) => x.user_id)).toEqual([ADMIN_A, ADMIN_B].sort());
    expect(n[0]).toMatchObject({ title: "Mentenanță duminică", link: `/app/comunicari/${id}`, type: "announcement" });
  });
  it("textul complet îl poate citi doar un destinatar al acelei comunicări", async () => {
    const id = await draft({ in_app: true, organization_ids: [ORG_A] });
    await send(id);
    const read = async (uid: string) => { await as(uid); try { return (await rows<{ a: { subject: string } | null }>("select agency_announcement_for_me($1) a", [id]))[0]!.a; } finally { await as(null); } };
    expect((await read(ADMIN_A))?.subject).toBe("Noutate");
    expect(await read(ADMIN_B)).toBeNull();
    expect(await read(AGENT_A)).toBeNull();
  });
});

describe("dezabonarea", () => {
  it("codul valid dezabonează (și reabonează), codul invalid nu schimbă nimic", async () => {
    await send(await draft());
    const token = (await rows<{ token: string }>("select token from agency_announcement_subscriptions where user_id=$1", [ADMIN_A]))[0]!.token;
    await db.exec("reset role; set test.uid=''; set role anon;");
    const call = async (t: string, sub = false) => (await rows<{ ok: boolean }>("select agency_announcement_unsubscribe($1,$2) ok", [t, sub]))[0]!.ok;
    expect(await call("f".repeat(64))).toBe(false);
    expect(await call("nu-e-cod")).toBe(false);
    expect(await call(`${token}' or '1'='1`)).toBe(false);
    await as(null);
    expect(await rows("select 1 from agency_announcement_subscriptions where news_unsubscribed_at is not null")).toEqual([]);
    await db.exec("set role anon;");
    expect(await call(token)).toBe(true);
    await as(null);
    expect(ids(await rows<{ user_id: string }>("select user_id from agency_announcement_subscriptions where news_unsubscribed_at is not null"))).toEqual([ADMIN_A]);
    await db.exec("set role anon;");
    expect(await call(token, true)).toBe(true);
    await as(null);
    expect(await rows("select 1 from agency_announcement_subscriptions where news_unsubscribed_at is not null")).toEqual([]);
  });
  it("utilizatorul își vede și își reactivează noutățile din profil, doar pentru el", async () => {
    await unsubscribeUser(AGENT_A);
    const get = async (uid: string) => { await as(uid); try { return (await rows<{ v: boolean }>("select agency_announcement_news_get() v"))[0]!.v; } finally { await as(null); } };
    expect(await get(AGENT_A)).toBe(false);
    expect(await get(ADMIN_A)).toBe(true);
    await as(AGENT_A); await db.query("select agency_announcement_news_set(true)"); await as(null);
    expect(await get(AGENT_A)).toBe(true);
  });
});

describe("accesul (RLS)", () => {
  it("un utilizator obișnuit nu poate citi comunicările, destinatarii sau preferințele și nu poate porni nimic", async () => {
    const id = await draft({ in_app: true });
    await send(id);
    for (const uid of [ADMIN_A, AGENT_A]) {
      await as(uid);
      expect(await rows("select * from agency_announcements")).toEqual([]);
      expect(await rows("select * from agency_announcement_recipients")).toEqual([]);
      expect(await rows("select * from agency_announcement_subscriptions")).toEqual([]);
      await expect(db.query("insert into agency_announcements(category) values ('features')")).rejects.toThrow();
      await expect(db.query("select agency_announcement_send($1)", [id])).rejects.toThrow("Superadmin");
      await expect(db.query("select agency_announcement_list()")).rejects.toThrow("Superadmin");
      await expect(db.query("select agency_announcement_preview('admins', null, 'features')")).rejects.toThrow("Superadmin");
      await expect(db.query("select * from agency_announcement_claim(1)")).rejects.toThrow(/permission denied/);
      await expect(db.query("select * from agency_announcement_audience('all_users', null, 'features')")).rejects.toThrow(/permission denied/);
      await expect(db.query("update agency_announcement_recipients set status='pending'")).rejects.toThrow(/permission denied/);
    }
    await as(null);
  });
  it("vizitatorul neautentificat nu citește nimic", async () => {
    await send(await draft());
    await db.exec("reset role; set test.uid=''; set role anon;");
    await expect(db.query("select * from agency_announcements")).rejects.toThrow(/permission denied/);
    await expect(db.query("select * from agency_announcement_recipients")).rejects.toThrow(/permission denied/);
    await as(null);
  });
  it("superadminul vede lista cu numărul de destinatari și poate modifica doar ciornele", async () => {
    const sent = await draft({ subject: "Trimisă" });
    await send(sent);
    const d = await draft({ subject: "Ciornă" });
    await as(SUPER);
    const list = await rows<{ id: string; status: string; total: number; pending: number }>("select * from agency_announcement_list()");
    expect(list.find((r) => r.id === sent)).toMatchObject({ status: "sending", total: 2, pending: 2 });
    expect(list.find((r) => r.id === d)).toMatchObject({ status: "draft", total: 0 });
    expect((await db.query("update agency_announcements set subject='x' where id=$1", [d])).affectedRows).toBe(1);
    expect((await db.query("update agency_announcements set subject='x' where id=$1", [sent])).affectedRows).toBe(0);
    await expect(db.query("update agency_announcements set status='sent' where id=$1", [d])).rejects.toThrow();
    expect((await db.query("delete from agency_announcements where id=$1", [sent])).affectedRows).toBe(0);
    await as(null);
  });
});

describe("NL2 — fișierele comunicărilor", () => {
  const file = (id: string, name = "poza.png") => `${id}/${"ab".repeat(16)}-${name}`;
  const put = (path: string, bucket = "announcement-media") => db.query("insert into storage.objects(bucket_id, name) values ($1,$2)", [bucket, path]);

  it("doar superadminul poate încărca, și doar la o ciornă", async () => {
    const d = await draft();
    for (const uid of [ADMIN_A, AGENT_A]) {
      await as(uid);
      await expect(put(file(d))).rejects.toThrow(/row-level security/);
    }
    await db.exec("reset role; set test.uid=''; set role anon;");
    await expect(put(file(d))).rejects.toThrow(/row-level security/);
    await as(SUPER);
    expect((await put(file(d))).affectedRows).toBe(1);
    await expect(put(`${u(999)}/${"ab".repeat(16)}-poza.png`)).rejects.toThrow(/row-level security/);
    await as(null);
  });

  it("fișierele unei comunicări trimise sau programate nu se pot șterge, înlocui sau completa", async () => {
    const id = await draft();
    await as(SUPER);
    await put(file(id)); await put(file(id, "oferta.pdf"));
    expect((await db.query("delete from storage.objects where name=$1", [file(id, "oferta.pdf")])).affectedRows).toBe(1);
    await as(null);
    await send(id);
    await as(SUPER);
    expect((await db.query("delete from storage.objects where name=$1", [file(id)])).affectedRows).toBe(0);
    expect((await db.query("update storage.objects set name=name || 'x' where name=$1", [file(id)])).affectedRows).toBe(0);
    await expect(put(file(id, "alta.png"))).rejects.toThrow(/row-level security/);
    expect(await rows("select name from storage.objects where name like $1", [`${id}/%`])).toEqual([{ name: file(id) }]);
    const later = await draft();
    await put(file(later));
    await db.query("select agency_announcement_schedule($1, now() + interval '1 day')", [later]);
    expect((await db.query("delete from storage.objects where name=$1", [file(later)])).affectedRows).toBe(0);
    await as(null);
  });

  it("nimeni în afara superadminului nu poate lista fișierele", async () => {
    const d = await draft();
    await as(SUPER); await put(file(d)); await as(ADMIN_A);
    expect(await rows("select name from storage.objects")).toEqual([]);
    await db.exec("reset role; set test.uid=''; set role anon;");
    expect(await rows("select name from storage.objects")).toEqual([]);
    await as(null);
  });

  it("baza refuză coperta fără text alternativ, coperta altei comunicări și mai mult de 5 materiale", async () => {
    const d = await draft();
    const m = (n: number) => JSON.stringify(Array.from({ length: n }, (_, i) => ({ path: file(d, `m${i}.pdf`), name: `m${i}.pdf`, mime: "application/pdf", size: 10 })));
    await expect(db.query("update agency_announcements set cover_path=$2, cover_alt='  ' where id=$1", [d, file(d)])).rejects.toThrow(/cover_alt/);
    await expect(db.query("update agency_announcements set cover_path=$2, cover_alt='Alt' where id=$1", [d, file(u(999))])).rejects.toThrow(/cover_own/);
    await expect(db.query("update agency_announcements set materials=$2::jsonb where id=$1", [d, m(6)])).rejects.toThrow(/materials_max/);
    await db.query("update agency_announcements set cover_path=$2, cover_alt='Echipa Habitoo', materials=$3::jsonb, in_app=true where id=$1", [d, file(d), m(5)]);
    await send(d);
    await as(ADMIN_A);
    const mine = (await rows<{ a: { cover_path: string; cover_alt: string; materials: unknown[] } }>("select agency_announcement_for_me($1) a", [d]))[0]!.a;
    await as(null);
    expect(mine).toMatchObject({ cover_path: file(d), cover_alt: "Echipa Habitoo" });
    expect(mine.materials).toHaveLength(5);
  });
});

describe("NW1 — secțiunile, verificate și în baza de date", () => {
  const set = async (id: string, sections: unknown) => db.query("update agency_announcements set sections = $1::jsonb where id = $2", [JSON.stringify(sections), id]);
  it("acceptă o listă corectă și respinge ce respinge și editorul", async () => {
    const { announcementSectionErrors } = await import("./sections");
    const id = await draft();
    const img = `${id}/${"a".repeat(32)}-plan.png`;
    const good = [
      { type: "titlu", label: "Funcții noi", title: "Exemplu 2.0", subtitle: "", habi: true }, { type: "text", text: "Bună, {prenume}," },
      { type: "lista", rows: [{ icon: "hom", title: "Design nou", text: "" }] }, { type: "imagine", path: img, alt: "Plan" },
      { type: "buton", label: "Vezi", url: "https://example.com/x" }, { type: "fisiere", files: [{ path: `${id}/${"b".repeat(32)}-ghid.pdf`, name: "Ghid.pdf", mime: "application/pdf", size: 1000 }] },
    ];
    expect(announcementSectionErrors(good, id)).toEqual([]);
    await set(id, good);
    const bad: unknown[] = [
      {}, [{ type: "video" }], [{ type: "text", text: "x" }, { type: "titlu", title: "y" }], [{ type: "titlu", title: "x".repeat(81) }], [{ type: "text", text: " " }],
      [{ type: "lista", rows: [] }], [{ type: "lista", rows: [{ icon: "zzz", title: "x" }] }], [{ type: "buton", label: "x", url: "http://example.com" }],
      [{ type: "imagine", path: img.replace(id, "99999999-2222-4333-8444-555555555555"), alt: "x" }], [{ type: "imagine", path: img, alt: "" }],
      [{ type: "fisiere", files: [] }], Array.from({ length: 13 }, () => ({ type: "text", text: "x" })),
    ];
    for (const b of bad) {
      expect(announcementSectionErrors(b, id).length, JSON.stringify(b).slice(0, 60)).toBeGreaterThan(0);
      await expect(set(id, b), JSON.stringify(b).slice(0, 60)).rejects.toThrow(/agency_announcements_sections_ok/);
    }
  });
  it("destinatarul își citește secțiunile, iar o comunicare veche rămâne cu lista goală", async () => {
    const id = await draft({ in_app: true });
    expect((await rows<{ sections: unknown }>("select sections from agency_announcements where id = $1", [id]))[0]!.sections).toEqual([]);
    await db.query("update agency_announcements set sections = $1::jsonb where id = $2", [JSON.stringify([{ type: "text", text: "Salut" }]), id]);
    await send(id);
    await as(ADMIN_A);
    const mine = (await rows<{ m: { sections: unknown; body: string } | null }>("select agency_announcement_for_me($1) m", [id]))[0]!.m;
    await as(null);
    expect(mine?.sections).toEqual([{ type: "text", text: "Salut" }]);
    expect(mine?.body).toBe("Text");
  });
});
