/**
 * PR1 — baza de probă a testelor de promovări (PostgreSQL local, PGlite): tabelele de care depinde migrarea, după
 * structura reală, migrările reale ale limitelor (0068, 0371) și, peste ele, migrarea PR1. Numai date inventate.
 */
import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";

const BASE = `
create role authenticated; create role anon; create role service_role; create schema auth; create schema cron;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
grant usage on schema auth to authenticated, anon, service_role; grant usage on schema public to authenticated, anon, service_role;
create type public.app_role as enum ('superadmin','agency_admin','agent');
create table public.organizations (id uuid primary key, name text);
create table public.profiles (id uuid primary key, organization_id uuid, full_name text, email text, is_active boolean not null default true);
create table public.user_roles (id uuid primary key default gen_random_uuid(), user_id uuid not null, organization_id uuid, role public.app_role not null);
create function public.is_superadmin() returns boolean language sql stable security definer set search_path to 'public' as $$
  select exists (select 1 from public.user_roles where user_id = auth.uid() and role = 'superadmin') $$;
create function public.current_org() returns uuid language sql stable security definer set search_path to 'public' as $$
  select organization_id from public.profiles where id = auth.uid() $$;
create function public.is_org_admin() returns boolean language sql stable security definer set search_path to 'public' as $$
  select exists (select 1 from public.user_roles where user_id = auth.uid() and (role = 'superadmin' or (role = 'agency_admin' and organization_id = public.current_org()))) $$;
create function public.touch_updated_at() returns trigger language plpgsql as $$ begin new.updated_at = now(); return new; end $$;
create table public.properties (id uuid primary key, organization_id uuid not null, assigned_to uuid, deleted_at timestamptz, development_id uuid);
grant select on public.properties to authenticated;
alter table public.properties enable row level security;
create policy properties_sel on public.properties for select to authenticated
  using (is_superadmin() or ((deleted_at is null) and (organization_id = current_org()) and (is_org_admin() or (assigned_to = auth.uid()))));
create table public.storia_development_units (id uuid primary key default gen_random_uuid(), development_id uuid not null, property_id uuid not null,
  organization_id uuid not null, transaction_kind text not null, connection_id uuid, external_uuid text, old_agency_uuid text, status text not null default 'queued',
  last_error text, last_event_at timestamptz, updated_at timestamptz not null default now(), old_withdrawn_at timestamptz, public_url text, unique (property_id, transaction_kind));
create table public.portal_connections (id uuid primary key default gen_random_uuid(), organization_id uuid not null, portal text not null, status text not null, settings jsonb);
create table public.portal_webhook_events (id uuid primary key default gen_random_uuid(), portal text not null, organization_id uuid, received_at timestamptz not null default now(),
  parsed_payload jsonb, processed boolean not null default false);
create table public.audit_logs (id uuid primary key default gen_random_uuid(), organization_id uuid, actor_id uuid, action text not null, entity text, entity_id uuid,
  new_values jsonb, created_at timestamptz not null default now());
create table public.platform_settings (key text primary key, value jsonb not null, updated_at timestamptz not null default now(), updated_by uuid);
create table public.portal_publish_jobs (status text, contact_update_requested_by uuid);
create table public.storia_development_jobs (status text);
create table public.mva_initial_syncs (phase text);
create table public.worker_calls (n serial primary key, what text);
create function cron.unschedule(text) returns boolean language plpgsql as $$ begin insert into public.worker_calls (what) values ('unschedule'); return true; end $$;
create function public.portal_publish_kick() returns void language plpgsql as $$ begin insert into public.worker_calls (what) values ('kick'); end $$;
create function public.portal_publish_arm() returns void language plpgsql as $$ begin insert into public.worker_calls (what) values ('arm'); end $$;
`;

export function pr1MigrationFile(): string {
  const file = readdirSync("drizzle/migrations").find((name) => name.endsWith("_pr1_storia_developer_promotions.sql"));
  return file ? `drizzle/migrations/${file}` : "supabase/pr1_storia_developer_promotions.sql";
}
const sql = (path: string) => readFileSync(path, "utf8").replaceAll("--> statement-breakpoint", "");

export type Pr1Db = Awaited<ReturnType<typeof openPr1Db>>;

/** `seed` rulează înaintea migrării PR1, cu drepturile bazei: aici se scriu agențiile, unitățile și evenimentele „existente”. */
export async function openPr1Db(seed?: (pg: PGlite) => Promise<void>) {
  const pg = new PGlite();
  await pg.exec(BASE);
  await pg.exec(sql("drizzle/migrations/0068_promotion_allocation.sql"));
  await pg.exec(sql("drizzle/migrations/0371_promotion_limits_usage.sql"));
  if (seed) await seed(pg);
  await pg.exec(sql(pr1MigrationFile()));
  // PR2: poarta și limita comune pornirii și verificării (pornirea este rescrisă peste cea din PR1).
  const pr2 = readdirSync("drizzle/migrations").find((name) => name.endsWith("_pr2_storia_promotion_preview.sql"));
  await pg.exec(sql(pr2 ? `drizzle/migrations/${pr2}` : "supabase/pr2_storia_promotion_preview.sql"));
  /** Rulează ca utilizatorul dat, cu rolul `authenticated` (regulile de acces se aplică). */
  const as = <T = Record<string, unknown>>(uid: string, text: string, params: unknown[] = []) =>
    pg.transaction(async (tx) => {
      await tx.query("select set_config('test.uid', $1, true)", [uid]);
      await tx.exec("set local role authenticated");
      return (await tx.query<T>(text, params)).rows;
    });
  /** Rulează ca serverul (fără utilizator). */
  const server = async <T = Record<string, unknown>>(text: string, params: unknown[] = []) => (await pg.query<T>(text, params)).rows;
  const refusal = async (run: () => Promise<unknown>): Promise<string> => {
    try { await run(); } catch (error) { return error instanceof Error ? error.message : String(error); }
    return "";
  };
  return { pg, as, server, refusal, close: () => pg.close() };
}

// ---------------------------------------------------------------- lumea inventată
export const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
export const ORG_A = id(1), ORG_B = id(2);
export const SUPER = id(9), ADMIN = id(11), AGENT = id(12), AGENT_2 = id(13), ADMIN_B = id(21), AGENT_B = id(22);
/** Unitatea n: rândul de anunț, proprietatea și identificatorul de pe Storia. */
export const unit = (n: number) => id(1000 + n);
export const property = (n: number) => id(2000 + n);
export const advert = (n: number) => `aaaaaaaa-0000-4000-8000-${String(n).padStart(12, "0")}`;
/** Unitățile 1–60 sunt ale agentului, 61–70 ale colegului, 81–82 ale altei agenții; 91 nepublicată, 92 retrasă, 93 ștearsă. */
export const UNPUBLISHED = 91, WITHDRAWN = 92, DELETED = 93;

export async function seedWorld(pg: PGlite) {
  await pg.exec(`
    insert into organizations (id, name) values ('${ORG_A}','Agenția Inventată A'), ('${ORG_B}','Agenția Inventată B');
    insert into profiles (id, organization_id, full_name, email) values
      ('${ADMIN}','${ORG_A}','Administrator Inventat','admin@exemplu.test'), ('${AGENT}','${ORG_A}','Agent Inventat','agent@exemplu.test'),
      ('${AGENT_2}','${ORG_A}','Coleg Inventat','coleg@exemplu.test'), ('${ADMIN_B}','${ORG_B}','Administrator B','adminb@exemplu.test'),
      ('${AGENT_B}','${ORG_B}','Agent B','agentb@exemplu.test'), ('${SUPER}',null,'Superadmin Inventat','super@exemplu.test');
    insert into user_roles (user_id, organization_id, role) values ('${SUPER}',null,'superadmin'), ('${ADMIN}','${ORG_A}','agency_admin'),
      ('${AGENT}','${ORG_A}','agent'), ('${AGENT_2}','${ORG_A}','agent'), ('${ADMIN_B}','${ORG_B}','agency_admin'), ('${AGENT_B}','${ORG_B}','agent');
    insert into portal_connections (organization_id, portal, status) values ('${ORG_A}','storia_developer','connected'), ('${ORG_B}','storia_developer','connected');
  `);
  const rows: string[] = [], units: string[] = [];
  const add = (n: number, org: string, agent: string, status = "published", extra = "null") => {
    rows.push(`('${property(n)}','${org}','${agent}',${extra},'${id(30)}')`);
    units.push(`('${unit(n)}','${id(30)}','${property(n)}','${org}','sale',${status === "queued" ? "null" : `'${advert(n)}'`},'${status}')`);
  };
  for (let n = 1; n <= 60; n++) add(n, ORG_A, AGENT);
  for (let n = 61; n <= 70; n++) add(n, ORG_A, AGENT_2);
  for (let n = 81; n <= 82; n++) add(n, ORG_B, AGENT_B);
  add(UNPUBLISHED, ORG_A, AGENT, "queued");
  add(WITHDRAWN, ORG_A, AGENT, "withdrawn");
  add(DELETED, ORG_A, AGENT, "published", "now()");
  await pg.exec(`insert into properties (id, organization_id, assigned_to, deleted_at, development_id) values ${rows.join(",")};
    insert into storia_development_units (id, development_id, property_id, organization_id, transaction_kind, external_uuid, status) values ${units.join(",")};`);
}

/** Un eveniment `vas_lifecycle`, în forma primită de la Storia (fără semnătură). */
export function vasEvent(kind: "applied_success" | "applied_error" | "expired" | "removed", input: {
  advert?: string; code?: string; vas?: string; tx?: string; at?: string; expires?: string | null; olx?: string; error?: string;
}) {
  const status = kind === "applied_success" ? "applied" : kind === "applied_error" ? null : kind;
  const at = input.at ?? "2026-12-20T10:00:00.000Z";
  return {
    flow: "vas_lifecycle", event_type: `advert_vas_${kind}`, object_id: input.vas ?? "vas-fictiv", transaction_id: input.tx ?? `tx-${Math.random().toString(36).slice(2)}`,
    event_timestamp: Date.parse(at), timestamp: Date.parse(at),
    ...(kind === "applied_error" ? { error_message: input.error ?? "Eroare inventată la aplicare" } : {}),
    data: kind === "applied_error"
      ? { title: "There was an error while applying your promotion", detail: input.error ?? "Eroare inventată la aplicare" }
      : { advert_uuid: input.advert, promotion_code: input.code ?? "olx", status, created_at: at, updated_at: at,
          ...(input.expires === null ? {} : { expires_at: input.expires ?? "2099-01-01T00:00:00.000+02:00" }),
          ...(input.olx ? { custom_fields: { olx_id: input.olx, olx_url: `https://www.olx.ro/${input.olx}` } } : {}) },
  };
}
