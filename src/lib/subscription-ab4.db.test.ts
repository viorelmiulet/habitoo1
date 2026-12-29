// AB4 — fără cele 5 zile de după expirare: migrarea reală, pe o bază de probă (PGlite), numai cu date inventate.
// Nicio agenție reală nu este atinsă și niciun email nu pleacă: apelul către rută este un tabel de probă.
import { readFileSync, readdirSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { openAb1Db, type Ab1Db } from "./plans/ab1-db";
import { expiredNotice, expiryDate } from "./subscription-expiry";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const SUPER = id(1);
const file = () => {
  const found = readdirSync("drizzle/migrations").find((name) => name.endsWith("_ab4_no_grace.sql"));
  return found ? `drizzle/migrations/${found}` : "supabase/ab4_no_grace.sql";
};

/** Agenții inventate: [număr, nume, termen, expirarea față de acum, perioadă gratuită]. */
const IN_GRACE = 10, NOT_TOLD = 11, ARCHIVED = 12;
type Org = { status: string; suspended_reason: string | null; subscription_expires_at: string; subscription_grace_until: string | null; archived_at: string | null };

let db: Ab1Db;
const org = async (n: number) => (await db.server<Org>("select status::text, suspended_reason, subscription_expires_at::text, subscription_grace_until::text, archived_at::text from organizations where id = $1", [id(n)]))[0]!;
const tick = async () => (await db.server<{ r: { suspended: { id: string }[]; grace: unknown[]; emails_pending: boolean } }>("select public.subscription_cron_tick() r"))[0]!.r;
const notices = (n: number) => db.server<{ user_id: string; title: string; body: string; link: string }>("select user_id, title, body, link from notifications where organization_id = $1 and type = 'subscription' order by created_at, user_id", [id(n)]);
const posts = async () => (await db.server<{ body: Record<string, unknown> }>("select body from net_calls order by n")).map((row) => row.body);

async function agency(n: number, opts: { expires: string | null; trial?: boolean; term?: string | null; extra?: string }) {
  await db.server(`insert into organizations (id, name, slug, plan, status, subscription_term, subscription_started_at, subscription_expires_at, is_trial)
    values ($1, $2, $3, 'basic', 'active', $4, now() - interval '40 days', ${opts.expires ?? "null"}, $5)`,
    [id(n), `Agenția Inventată ${n}`, `inventata-${n}`, opts.term === undefined ? (opts.trial ? "trial_90d" : "30d") : opts.term, opts.trial ?? false]);
  // Un administrator și un agent; administratorul are rolul scris o singură dată.
  await db.server("insert into profiles (id, organization_id, full_name, email) values ($1,$3,'Administrator Inventat',$4), ($2,$3,'Agent Inventat',$5)",
    [id(n * 100 + 1), id(n * 100 + 2), id(n), `admin${n}@exemplu.test`, `agent${n}@exemplu.test`]);
  await db.server("insert into user_roles (user_id, organization_id, role) values ($1,$3,'agency_admin'), ($2,$3,'agent')", [id(n * 100 + 1), id(n * 100 + 2), id(n)]);
  if (opts.extra) await db.server(`update organizations set ${opts.extra} where id = $1`, [id(n)]);
}
const admin = (n: number) => id(n * 100 + 1), agent = (n: number) => id(n * 100 + 2);
const info = async (uid: string) => (await db.as<{ i: { reason: string | null; expires_at: string | null; is_admin: boolean } }>(uid, "select public.org_access_block_info() i"))[0]!.i;

beforeAll(async () => {
  db = await openAb1Db(async (pg) => { await pg.exec(`insert into user_roles (user_id, role) values ('${SUPER}','superadmin');`); });
  await db.pg.exec(`
    create table public.subscription_cron_runs (id uuid primary key default gen_random_uuid(), ran_at timestamptz not null default now(), ok boolean not null default true, result jsonb not null default '{}'::jsonb, error text);
    create table public.net_calls (n serial primary key, url text, headers jsonb, body jsonb);
    create schema net;
    create function net.http_post(url text, headers jsonb, body jsonb, timeout_milliseconds integer) returns bigint language plpgsql as $$
      begin insert into public.net_calls (url, headers, body) values (url, headers, body); return 1; end $$;
    create function public.cron_nonce_issue(_purpose text) returns text language sql as $$ select 'nonce-de-proba'::text $$;
  `);
  // Starea dinaintea migrării: o agenție aflată în cele 5 zile, care a primit mesajul; una expirată de aceeași vreme,
  // dar fără mesaj; una arhivată, expirată demult.
  await agency(IN_GRACE, { expires: "now() - interval '2 days'", extra: "subscription_grace_notified_at = now() - interval '1 day'" });
  await agency(NOT_TOLD, { expires: "now() - interval '2 days'" });
  await agency(ARCHIVED, { expires: "now() - interval '30 days'", extra: "archived_at = now() - interval '20 days'" });
  await db.pg.exec(readFileSync(file(), "utf8").replaceAll("--> statement-breakpoint", ""));
}, 120_000);
afterAll(async () => { await db.close(); });

describe("AB4: migrarea", () => {
  it("nu schimbă nicio dată de expirare și păstrează cele 5 zile numai agenției care le-a primit anunțate", async () => {
    const kept = await db.server<{ ok: boolean }>("select subscription_grace_until = subscription_expires_at + interval '5 days' ok from organizations where id = $1", [id(IN_GRACE)]);
    expect(kept[0]?.ok).toBe(true);
    expect((await org(NOT_TOLD)).subscription_grace_until).toBeNull();
    expect((await org(ARCHIVED)).subscription_grace_until).toBeNull();
    const moved = await db.server<{ n: number }>("select count(*)::int n from organizations where subscription_expires_at > now() - interval '1 day'");
    expect(moved[0]?.n).toBe(0);
  });
});

describe("AB4: accesul se oprește la expirare", () => {
  it("cu un minut înainte de expirare agenția lucrează; la un minut după, accesul este oprit (abonament)", async () => {
    await agency(20, { expires: "now() + interval '1 minute'" });
    await agency(21, { expires: "now() - interval '1 minute'" });
    const result = await tick();
    expect(result.grace).toEqual([]);
    expect(result.suspended.map((o) => o.id)).toContain(id(21));
    expect(result.suspended.map((o) => o.id)).not.toContain(id(20));
    expect(await org(20)).toMatchObject({ status: "active", suspended_reason: null });
    expect(await org(21)).toMatchObject({ status: "suspended", suspended_reason: "subscription_expired" });
    // Aceleași efecte ca la suspendare: agenția nu își mai vede rândul, iar motivul ajunge la ecranul de blocare.
    expect(await db.as(admin(21), "select id from organizations")).toEqual([]);
    expect(await db.as(admin(20), "select id from organizations")).toEqual([{ id: id(20) }]);
    expect((await info(admin(21))).reason).toBe("expired");
    expect((await info(admin(20))).reason).toBeNull();
  });

  it("perioada gratuită: la fel, cu motivul ei", async () => {
    await agency(22, { expires: "now() + interval '1 minute'", trial: true });
    await agency(23, { expires: "now() - interval '1 minute'", trial: true });
    await tick();
    expect((await org(22)).status).toBe("active");
    expect(await org(23)).toMatchObject({ status: "suspended", suspended_reason: "trial_expired" });
    expect(await info(agent(23))).toMatchObject({ reason: "trial_expired", is_admin: false });
  });

  it("agenția fără termen și agenția arhivată rămân cum sunt", async () => {
    await agency(24, { expires: null, term: null });
    await tick();
    expect(await org(24)).toMatchObject({ status: "active", suspended_reason: null });
    expect(await org(ARCHIVED)).toMatchObject({ status: "active", suspended_reason: null });
    expect((await org(ARCHIVED)).archived_at).not.toBeNull();
    expect(await notices(ARCHIVED)).toEqual([]);
  });

  it("agenția expirată fără mesajul cu 5 zile este oprită la prima verificare", async () => {
    await tick();
    expect(await org(NOT_TOLD)).toMatchObject({ status: "suspended", suspended_reason: "subscription_expired" });
  });

  it("agenția aflată deja în cele 5 zile le păstrează, apoi regula nouă i se aplică și ei", async () => {
    await tick();
    expect((await org(IN_GRACE)).status).toBe("active");
    expect(await notices(IN_GRACE)).toEqual([]);
    // Sfârșitul celor 5 zile, pe agenția inventată.
    await db.server("update organizations set subscription_grace_until = now() - interval '1 minute' where id = $1", [id(IN_GRACE)]);
    await tick();
    expect(await org(IN_GRACE)).toMatchObject({ status: "suspended", suspended_reason: "subscription_expired" });
    expect(await notices(IN_GRACE)).toHaveLength(1);
    // După reînnoire și o nouă expirare nu mai are nicio zi în plus.
    await db.as(SUPER, "select public.set_organization_subscription($1,'30d')", [id(IN_GRACE)]);
    expect((await org(IN_GRACE)).status).toBe("active");
    await db.server("update organizations set subscription_expires_at = now() - interval '1 minute' where id = $1", [id(IN_GRACE)]);
    await tick();
    expect((await org(IN_GRACE)).status).toBe("suspended");
  });
});

describe("AB4: o singură notificare și un singur email pe termen expirat", () => {
  it("administratorul primește o notificare cu textul stabilit; agentul niciuna; rulările repetate nu adaugă nimic", async () => {
    await agency(30, { expires: "now() - interval '1 minute'" });
    await agency(31, { expires: "now() - interval '1 minute'", trial: true });
    for (let run = 0; run < 4; run += 1) await tick();
    const [paid, trial] = [await notices(30), await notices(31)];
    expect(paid).toHaveLength(1);
    expect(trial).toHaveLength(1);
    expect(paid[0]?.user_id).toBe(admin(30));
    const expires = (await org(30)).subscription_expires_at;
    expect({ title: paid[0]?.title, body: paid[0]?.body }).toEqual(expiredNotice(false, new Date(expires).toISOString()));
    expect({ title: trial[0]?.title, body: trial[0]?.body }).toEqual(expiredNotice(true, new Date((await org(31)).subscription_expires_at).toISOString()));
    expect(paid[0]?.body).toBe(`Abonamentul agenției a expirat pe ${expiryDate(new Date(expires).toISOString())}. Accesul este oprit, iar datele agenției sunt păstrate. Sună la 0767 941 512 pentru activare.`);
    expect(paid[0]?.link).toBe("/abonament");
    for (const row of [...paid, ...trial]) expect(row.body).not.toMatch(/5 zile|rămâne funcțional/);
    const audits = await db.server<{ n: number }>("select count(*)::int n from audit_logs where organization_id = $1 and action = 'organization.subscription_suspended'", [id(30)]);
    expect(audits[0]?.n).toBe(1);
    expect((await db.server<{ n: number }>("select count(*)::int n from audit_logs where action = 'organization.subscription_grace_started'"))[0]?.n).toBe(0);
  });

  it("dacă starea este repusă pe activ fără reînnoire, agenția este oprită din nou, fără a doua notificare", async () => {
    await db.server("update organizations set status = 'active', suspended_reason = null where id = $1", [id(30)]);
    await tick();
    expect((await org(30)).status).toBe("suspended");
    expect(await notices(30)).toHaveLength(1);
  });

  it("emailul se revendică o singură dată pe termen, numai de către server", async () => {
    const before = (await posts()).length;
    const pending = await tick();
    expect(pending.emails_pending).toBe(true);
    const sent = await posts();
    expect(sent.length).toBe(before + 1);
    // Ruta primește numai semnalul; lista veche `grace`, din care pleca emailul cu „încă 5 zile”, nu mai există.
    expect(sent.at(-1)).toEqual({ emailsOnly: true, expired: true });
    expect(await db.refusal(() => db.as(admin(30), "select public.subscription_expired_email_claim()"))).toMatch(/permission denied/);
    const first = (await db.server<{ c: { id: string; name: string; expires_at: string; is_trial: boolean }[] }>("select public.subscription_expired_email_claim() c"))[0]!.c;
    expect(first.map((o) => o.id)).toEqual(expect.arrayContaining([id(30), id(31)]));
    expect(first.find((o) => o.id === id(31))?.is_trial).toBe(true);
    // Agenția arhivată și cea fără termen nu apar.
    expect(first.map((o) => o.id)).not.toContain(id(ARCHIVED));
    expect(first.map((o) => o.id)).not.toContain(id(24));
    const second = (await db.server<{ c: unknown[] }>("select public.subscription_expired_email_claim() c"))[0]!.c;
    expect(second).toEqual([]);
    const after = await tick();
    expect(after.emails_pending).toBe(false);
    expect((await posts()).length).toBe(sent.length);
  });

  it("o rulare fără nimic de făcut nu lasă rând în jurnal", async () => {
    const count = async () => (await db.server<{ n: number }>("select count(*)::int n from subscription_cron_runs"))[0]!.n;
    const before = await count();
    await tick();
    await tick();
    expect(await count()).toBe(before);
  });
});

describe("AB4: reînnoirea redă accesul imediat", () => {
  it("după activarea făcută de superadmin agenția lucrează din nou, iar un termen nou expirat anunță o singură dată", async () => {
    expect(await info(admin(30))).toMatchObject({ reason: "expired", is_admin: true });
    expect(await info(agent(30))).toMatchObject({ reason: "expired", is_admin: false });
    expect(new Date((await info(agent(30))).expires_at!).getTime()).toBe(new Date((await org(30)).subscription_expires_at).getTime());
    await db.as(SUPER, "select public.set_organization_subscription($1,'12m')", [id(30)]);
    expect(await org(30)).toMatchObject({ status: "active", suspended_reason: null });
    expect(await db.as(admin(30), "select id from organizations")).toEqual([{ id: id(30) }]);
    expect(await info(admin(30))).toEqual({ reason: null, expires_at: null, is_admin: true });
    await tick();
    expect((await org(30)).status).toBe("active");
    // Termenul nou expiră: a doua notificare este a termenului nou, tot una singură.
    await db.server("update organizations set subscription_expires_at = now() - interval '1 minute' where id = $1", [id(30)]);
    await tick();
    await tick();
    expect((await org(30)).status).toBe("suspended");
    expect(await notices(30)).toHaveLength(2);
    const again = (await db.server<{ c: { id: string }[] }>("select public.subscription_expired_email_claim() c"))[0]!.c;
    expect(again.map((o) => o.id)).toContain(id(30));
  });

  it("ecranul de blocare nu primește data pentru alte motive de oprire", async () => {
    expect(await info(admin(ARCHIVED))).toMatchObject({ reason: "archived", expires_at: null });
  });
});
