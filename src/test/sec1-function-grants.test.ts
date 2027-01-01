/**
 * SEC1 — funcțiile SECURITY DEFINER interne nu pot fi executate fără autentificare.
 *
 * Trei verificări:
 *  1. migrarea reală, într-o bază locală (PGlite) care reproduce starea dinainte (drept rămas prin PUBLIC);
 *  2. drepturile efective din baza proiectului, citite cu `has_function_privilege` (numai catalog; nicio funcție
 *     nu este apelată). Rulează când sesiunea are acces de citire la bază (PGHOST); altfel este sărită;
 *  3. migrările de după SEC1 nu dau drept lui `anon` sau PUBLIC decât funcțiilor de pe lista de mai jos.
 * Numai date inventate.
 */
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";

/**
 * Singurele funcții SECURITY DEFINER din `public` pe care le poate executa `anon`, fiecare cu motivul ei.
 * Pe lângă ele: orice funcție `public_*` (paginile publice ale site-ului). O funcție nouă intră aici numai dacă
 * trebuie apelată fără cont și își verifică singură intrarea (token, cod, limită de încercări).
 */
export const ANON_SECURITY_DEFINER_ALLOWLIST: Record<string, string> = {
  agency_announcement_unsubscribe: "dezabonarea de la newsletter, prin linkul cu token din e-mail",
  agency_announcement_unsubscribe_from: "dezabonarea de la un singur newsletter, prin token și cod",
  outreach_unsubscribe: "dezabonarea din prospectare, prin token, cu limită de încercări în funcție",
  outreach_unsubscribe_preview: "pagina de dezabonare din prospectare, prin token",
  impersonation_preview_by_token: "aprobarea accesului temporar în cont, prin linkul cu token din e-mail",
  impersonation_respond_by_token: "aprobarea sau refuzul accesului temporar, prin linkul cu token",
  impersonation_revoke_by_token: "revocarea accesului temporar, prin linkul cu token",
  can_access_contact_identity: "folosită în politici RLS; fără utilizator conectat întoarce fals",
  can_access_contract: "folosită în politici RLS; fără utilizator conectat întoarce fals",
  can_access_development: "folosită în politici RLS; fără utilizator conectat întoarce fals",
  can_access_ticket: "folosită în politici RLS; fără utilizator conectat întoarce fals",
  org_access_blocked: "citită de aplicație la pornire; întoarce numai starea agenției celui conectat",
};
export const anonAllowed = (name: string) => name.startsWith("public_") || name in ANON_SECURITY_DEFINER_ALLOWLIST;

const MIGRATIONS = "drizzle/migrations";
const file = readdirSync(MIGRATIONS).find((name) => name.endsWith("_sec1_internal_function_grants.sql"))!;
const sql = readFileSync(`${MIGRATIONS}/${file}`, "utf8");
const SEC1_INDEX = Number(file.slice(0, 4));
const list = (name: string) => [...(new RegExp(`${name} text\\[\\] := ARRAY\\[([^\\]]+)\\]`).exec(sql)?.[1] ?? "").matchAll(/'([a-z0-9_]+)'/g)].map((m) => m[1]!);
const INTERNAL = list("internal");
const SIGNED_IN = list("signed_in");

describe("SEC1 — listele din migrare", () => {
  it("cuprind funcțiile cerute, fără suprapuneri și fără nimic de pe lista publică", () => {
    for (const name of ["mail_thread_search", "mail_thread_search_count", "purge_old_listings", "purge_expired_portal_messages", "subscription_enforce_daily",
      "prospect_import_to_crm", "collector_arm", "collector_tick", "claim_collector_source", "release_collector_source", "lacheie_resend_arm", "lacheie_resend_tick",
      "claim_lacheie_resend_job", "release_lacheie_resend_job", "portal_slot_withdraw_arm", "portal_slot_withdraw_tick", "claim_portal_slot_withdraw_job",
      "release_portal_slot_withdraw_job", "promotion_withdraw_arm", "promotion_withdraw_tick", "claim_promotion_withdraw_job", "release_promotion_withdraw_job",
      "ai_credit_limit", "ai_credit_used", "next_contract_number"]) expect(INTERNAL, name).toContain(name);
    for (const name of ["next_property_reference", "impersonation_expire_stale"]) expect(SIGNED_IN, name).toContain(name);
    expect(INTERNAL.filter((name) => SIGNED_IN.includes(name))).toEqual([]);
    expect([...INTERNAL, ...SIGNED_IN].filter(anonAllowed)).toEqual([]);
    expect(sql).toMatch(/FROM PUBLIC, anon, authenticated/);
    expect(sql).not.toMatch(/\b(DELETE|UPDATE|INSERT|TRUNCATE|DROP)\b/);
  });
  it("inboxul din SuperAdmin citește în continuare prin server, după verificarea superadministratorului", () => {
    const fns = readFileSync("src/lib/mail-center.functions.ts", "utf8");
    const server = readFileSync("src/lib/mail-center.server.ts", "utf8");
    expect(fns).toContain("const admin = requireMailSuperadmin;");
    expect(fns).toMatch(/const db = await admin\(context as never\);[\s\S]*listThreads\(db,[\s\S]*countThreads\(db,/);
    expect(server).toContain('type Db = Awaited<typeof import("@/integrations/supabase/client.server")>["supabaseAdmin"];');
    expect(server).toContain('db.rpc("mail_thread_search"');
    expect(server).toContain('db.rpc("mail_thread_search_count"');
    for (const path of ["src", "expo"]) {
      const hits = execFileSync("rg", ["-l", "rpc\\([\"']mail_thread_search", path, "-g", "!*.test.*"], { encoding: "utf8" }).trim().split("\n");
      expect(hits).toEqual(["src/lib/mail-center.server.ts"]);
      break;
    }
  });
});

describe("SEC1 — migrarea, într-o bază locală", () => {
  let db: PGlite;
  const MAIL = "public.mail_thread_search(uuid, text, integer, integer, text, timestamptz, timestamptz, boolean, boolean)";
  const MAIL_COUNT = "public.mail_thread_search_count(uuid, text, text, timestamptz, timestamptz, boolean, boolean)";
  const can = async (role: string, name: string) =>
    (await db.query<{ ok: boolean }>("select bool_and(has_function_privilege($1, p.oid, 'EXECUTE')) ok from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = $2", [role, name])).rows[0]!.ok;
  async function as<T = Record<string, unknown>>(role: string, query: string): Promise<{ rows: T[]; error: string | null }> {
    await db.exec(`reset role; set role ${role};`);
    try { return { rows: (await db.query<T>(query)).rows, error: null }; }
    catch (error) { return { rows: [], error: error instanceof Error ? error.message : String(error) }; }
    finally { await db.exec("reset role;"); }
  }

  beforeAll(async () => {
    db = new PGlite();
    await db.exec(`
create role anon; create role authenticated; create role service_role;
grant usage on schema public to anon, authenticated, service_role;
-- Ca în proiect înainte de SEC1: funcțiile noi primeau drept pentru PUBLIC și, direct, pentru cele trei roluri.
alter default privileges for role postgres in schema public grant execute on functions to anon, authenticated, service_role;
create sequence public.property_ref_seq; create sequence public.contract_no_seq;
create table public.mail_threads (id uuid primary key default gen_random_uuid(), subject text);
insert into public.mail_threads (subject) values ('Subiect inventat');
create table public.properties (id serial primary key, title text, reference text, slug text);
create table public.contracts (id serial primary key, title text, number text);
grant select, insert on public.properties, public.contracts to authenticated;
grant usage on all sequences in schema public to authenticated;

create function public.mail_thread_search(_mailbox_id uuid, _status text, _limit integer, _offset integer, _q text, _from timestamptz, _to timestamptz, _unread_only boolean, _has_attachments boolean)
 returns table (id uuid, subject text) language sql stable security definer set search_path = public as $$ select t.id, t.subject from public.mail_threads t $$;
create function public.mail_thread_search_count(_mailbox_id uuid, _status text, _q text, _from timestamptz, _to timestamptz, _unread_only boolean, _has_attachments boolean)
 returns integer language sql stable security definer set search_path = public as $$ select count(*)::integer from public.mail_threads $$;
create function public.purge_old_listings() returns integer language sql security definer set search_path = public as $$ select 0 $$;
create function public.subscription_enforce_daily() returns jsonb language sql security definer set search_path = public as $$ select '{}'::jsonb $$;
create function public.collector_tick() returns void language sql security definer set search_path = public as $$ select $$;
create function public.claim_collector_source(_key text, _ttl_seconds integer) returns text language sql security definer set search_path = public as $$ select _key $$;
create function public.ai_credit_limit(p_org uuid) returns integer language sql stable security definer set search_path = public as $$ select 50 $$;
create function public.next_contract_number() returns text language sql security definer set search_path = public as $$ select 'C-' || nextval('public.contract_no_seq') $$;
create function public.next_property_reference() returns text language sql security definer set search_path = public as $$ select 'HB-' || nextval('public.property_ref_seq') $$;
create function public.impersonation_expire_stale() returns void language sql security definer set search_path = public as $$ select $$;
create function public.delete_development(_id uuid) returns void language sql security definer set search_path = public as $$ select $$;
create function public.public_agency_page(_slug text) returns text language sql stable security definer set search_path = public as $$ select 'pagina ' || _slug $$;
create function public.outreach_unsubscribe(_token text, _ip text, _channel text) returns text language sql security definer set search_path = public as $$ select 'ok' $$;
create function public.impersonation_respond_by_token(_id uuid, _hash text, _accept boolean) returns jsonb language sql security definer set search_path = public as $$ select '{"ok":true}'::jsonb $$;
create function public.can_access_contract(_contract_id uuid) returns boolean language sql stable security definer set search_path = public as $$ select false $$;
create function public.some_invoker_helper() returns integer language sql as $$ select 1 $$;
create function public.properties_public_slug() returns trigger language plpgsql security definer set search_path = public as $$ begin new.slug := 'oferta-' || new.id; return new; end $$;
create function public.contracts_c1_number() returns trigger language plpgsql security definer set search_path = public as $$ begin new.number := public.next_contract_number(); return new; end $$;
create trigger properties_public_slug before insert on public.properties for each row execute function public.properties_public_slug();
create trigger contracts_c1_number before insert on public.contracts for each row execute function public.contracts_c1_number();
-- Ca în migrările 0004/0005: retras de la anon și authenticated, dar nu și de la PUBLIC.
revoke all on function ${MAIL} from anon, authenticated;
revoke all on function ${MAIL_COUNT} from anon, authenticated;`);
  }, 120_000);
  afterAll(async () => db.close());

  it("înainte: retragerea numai de la anon și authenticated lăsa inboxul deschis prin PUBLIC", async () => {
    expect(await can("anon", "mail_thread_search")).toBe(true);
    expect(await can("authenticated", "mail_thread_search_count")).toBe(true);
    expect((await as("anon", "select subject from public.mail_thread_search(null, null, 10, 0, null, null, null, null, null)")).rows).toHaveLength(1);
    expect(await can("anon", "collector_tick")).toBe(true);
  });

  it("migrarea se aplică și sare funcțiile care lipsesc", async () => {
    await db.exec(sql.replaceAll("--> statement-breakpoint", ""));
  });

  it("anon și authenticated nu mai pot executa cele două funcții de e-mail; serverul poate", async () => {
    for (const name of ["mail_thread_search", "mail_thread_search_count"]) {
      expect(await can("anon", name)).toBe(false);
      expect(await can("authenticated", name)).toBe(false);
      expect(await can("service_role", name)).toBe(true);
    }
    for (const role of ["anon", "authenticated"]) {
      expect((await as(role, "select subject from public.mail_thread_search(null, null, 10, 0, null, null, null, null, null)")).error).toMatch(/permission denied for function mail_thread_search/);
      expect((await as(role, "select public.mail_thread_search_count(null, null, null, null, null, null, null)")).error).toMatch(/permission denied/);
    }
    expect((await as("service_role", "select subject from public.mail_thread_search(null, null, 10, 0, null, null, null, null, null)")).rows).toEqual([{ subject: "Subiect inventat" }]);
    expect((await as("service_role", "select public.mail_thread_search_count(null, null, null, null, null, null, null) n")).rows).toEqual([{ n: 1 }]);
  });

  it("funcțiile interne, de cron și de coadă rămân numai pentru server și proprietar", async () => {
    for (const name of ["purge_old_listings", "subscription_enforce_daily", "collector_tick", "claim_collector_source", "ai_credit_limit", "next_contract_number"]) {
      expect(await can("anon", name), name).toBe(false);
      expect(await can("authenticated", name), name).toBe(false);
      expect(await can("service_role", name), name).toBe(true);
      expect(await can("postgres", name), name).toBe(true);
    }
    expect((await as("authenticated", "select public.collector_tick()")).error).toMatch(/permission denied/);
    expect((await as("anon", "select public.ai_credit_limit(gen_random_uuid())")).error).toMatch(/permission denied/);
    expect((await as("service_role", "select public.claim_collector_source('sursa', 60) k")).rows).toEqual([{ k: "sursa" }]);
  });

  it("un agent poate adăuga în continuare o proprietate și un contract, cu numerotare", async () => {
    expect(await can("authenticated", "next_property_reference")).toBe(true);
    expect(await can("anon", "next_property_reference")).toBe(false);
    const reference = await as<{ r: string }>("authenticated", "select public.next_property_reference() r");
    expect(reference.rows[0]?.r).toBe("HB-1");
    const property = await as<{ reference: string; slug: string }>("authenticated", "insert into public.properties (title, reference) values ('Apartament inventat', 'HB-1') returning reference, slug");
    expect(property.error).toBeNull();
    expect(property.rows[0]).toEqual({ reference: "HB-1", slug: "oferta-1" });
    // Numărul vine din trigger, care apelează funcția internă cu drepturile proprietarului.
    const contract = await as<{ number: string }>("authenticated", "insert into public.contracts (title) values ('Contract inventat') returning number");
    expect(contract.error).toBeNull();
    expect(contract.rows[0]?.number).toBe("C-1");
    expect((await as("authenticated", "select public.next_contract_number()")).error).toMatch(/permission denied/);
    expect(await can("anon", "contracts_c1_number")).toBe(false);
    expect(await can("anon", "properties_public_slug")).toBe(false);
    expect((await as("authenticated", "select public.impersonation_expire_stale()")).error).toBeNull();
    expect((await as("authenticated", "select public.delete_development(gen_random_uuid())")).error).toBeNull();
    expect((await as("anon", "select public.delete_development(gen_random_uuid())")).error).toMatch(/permission denied/);
  });

  it("paginile publice, dezabonarea și linkurile cu token merg fără autentificare; funcțiile din politici rămân", async () => {
    expect((await as("anon", "select public.public_agency_page('agentia-model') p")).rows).toEqual([{ p: "pagina agentia-model" }]);
    expect((await as("anon", "select public.outreach_unsubscribe('token-inventat', '203.0.113.1', 'email') r")).rows).toEqual([{ r: "ok" }]);
    expect((await as("anon", "select public.impersonation_respond_by_token(gen_random_uuid(), 'hash-inventat', true) r")).rows).toEqual([{ r: { ok: true } }]);
    expect((await as("anon", "select public.can_access_contract(gen_random_uuid()) r")).rows).toEqual([{ r: false }]);
    expect((await as("anon", "select public.some_invoker_helper() r")).rows).toEqual([{ r: 1 }]);
  });

  it("după migrare, în baza locală rămân deschise pentru anon numai funcțiile de pe listă", async () => {
    const open = await db.query<{ proname: string }>("select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.prosecdef and has_function_privilege('anon', p.oid, 'EXECUTE') order by 1");
    expect(open.rows.map((row) => row.proname)).toEqual(["can_access_contract", "impersonation_respond_by_token", "outreach_unsubscribe", "public_agency_page"]);
    expect(open.rows.map((row) => row.proname).filter((name) => !anonAllowed(name))).toEqual([]);
  });

  it("o funcție nouă nu mai pornește deschisă: anon nu o poate executa până nu primește drept explicit", async () => {
    await db.exec("create function public.brand_new_internal() returns integer language sql security definer set search_path = public as $$ select 1 $$;");
    expect(await can("anon", "brand_new_internal")).toBe(false);
    expect(await can("authenticated", "brand_new_internal")).toBe(true);
    expect(await can("service_role", "brand_new_internal")).toBe(true);
    await db.exec("grant execute on function public.brand_new_internal() to anon;");
    expect(await can("anon", "brand_new_internal")).toBe(true);
  });
});

describe("SEC1 — migrările de după", () => {
  it("nu dau drept lui anon sau PUBLIC decât funcțiilor de pe listă", () => {
    const offenders: string[] = [];
    for (const name of readdirSync(MIGRATIONS).filter((n) => /^\d{4}_.*\.sql$/.test(n) && Number(n.slice(0, 4)) > SEC1_INDEX)) {
      const text = readFileSync(`${MIGRATIONS}/${name}`, "utf8").replace(/^\s*--.*$/gm, "");
      for (const statement of text.split(";")) {
        if (!/^\s*GRANT\b[\s\S]*\bON\s+(ALL\s+)?FUNCTIONS?\b/i.test(statement)) continue;
        const [, target = "", grantees = ""] = /\bON\s+(?:ALL\s+)?FUNCTIONS?\b([\s\S]*)\bTO\b([\s\S]*)$/i.exec(statement) ?? [];
        if (!/\b(anon|public)\b/i.test(grantees)) continue;
        const names = [...target.matchAll(/(?:public\.)?"?([a-z_][a-z0-9_]*)"?\s*\(/gi)].map((m) => m[1]!);
        if (!names.length) offenders.push(`${name}: drept pentru anon/PUBLIC pe mai multe funcții`);
        for (const fn of names) if (!anonAllowed(fn)) offenders.push(`${name}: ${fn}`);
      }
    }
    expect(offenders).toEqual([]);
  });
});

// Baza proiectului: numai catalogul (pg_proc, has_function_privilege). Nicio funcție nu este apelată.
describe.skipIf(!process.env["PGHOST"])("SEC1 — drepturile efective din baza proiectului", () => {
  type Row = { name: string; trigger: boolean; anon: boolean; authenticated: boolean; service: boolean };
  let rows: Row[] = [];
  beforeAll(() => {
    const out = execFileSync("psql", ["-X", "-At", "-F", "|", "-c",
      "select p.proname, (p.prorettype = 'trigger'::regtype), has_function_privilege('anon', p.oid, 'EXECUTE'), has_function_privilege('authenticated', p.oid, 'EXECUTE'), has_function_privilege('service_role', p.oid, 'EXECUTE') from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.prosecdef and p.prokind = 'f' order by 1"],
      { encoding: "utf8", timeout: 30_000 });
    rows = out.trim().split("\n").map((line) => { const [name, trigger, anon, authenticated, service] = line.split("|"); return { name: name!, trigger: trigger === "t", anon: anon === "t", authenticated: authenticated === "t", service: service === "t" }; });
  }, 60_000);

  it("nicio funcție SECURITY DEFINER nu este executabilă de anon în afara listei scurte", () => {
    expect(rows.length).toBeGreaterThan(100);
    expect([...new Set(rows.filter((row) => row.anon && !anonAllowed(row.name)).map((row) => row.name))]).toEqual([]);
    // Lista nu ține nume care nu mai există sau care nu mai sunt deschise.
    const open = new Set(rows.filter((row) => row.anon).map((row) => row.name));
    expect(Object.keys(ANON_SECURITY_DEFINER_ALLOWLIST).filter((name) => !open.has(name))).toEqual([]);
  });
  it("funcțiile interne: nici anon, nici authenticated; serverul da", () => {
    for (const name of INTERNAL) {
      const found = rows.filter((row) => row.name === name);
      expect(found.length, name).toBeGreaterThan(0);
      for (const row of found) expect({ name, anon: row.anon, authenticated: row.authenticated, service: row.service }).toEqual({ name, anon: false, authenticated: false, service: true });
    }
  });
  it("funcțiile utilizatorului conectat: authenticated și serverul, fără anon", () => {
    for (const name of SIGNED_IN) {
      const found = rows.filter((row) => row.name === name);
      expect(found.length, name).toBeGreaterThan(0);
      for (const row of found) expect({ name, anon: row.anon, authenticated: row.authenticated, service: row.service }).toEqual({ name, anon: false, authenticated: true, service: true });
    }
  });
  it("nicio funcție de trigger nu poate fi apelată direct de anon, iar paginile publice rămân deschise", () => {
    expect(rows.filter((row) => row.trigger && row.anon).map((row) => row.name)).toEqual([]);
    const publicFns = rows.filter((row) => row.name.startsWith("public_"));
    expect(publicFns.length).toBeGreaterThan(10);
    for (const name of ["public_agency_page", "public_offer_sitemap", "public_llms_statistics", "public_neutral_offer"]) expect(rows.find((row) => row.name === name)?.anon, name).toBe(true);
  });
});
