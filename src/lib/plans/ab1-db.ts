/**
 * AB1 — baza de probă a testelor de abonamente: PostgreSQL local (PGlite), cu tabelele după structura reală
 * (`cv0/base-schema.json` + cele trei tabele de mai jos), funcțiile reale dinaintea migrării (`ab1-pre-functions.sql`)
 * și, peste ele, migrarea reală AB1. Folosit doar de teste; numai date inventate.
 */
import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";
import base from "../contracts/cv0/base-schema.json";

type Column = { name: string; type: string; notNull: boolean; default: string | null };
const BASE = base as unknown as { enums: Record<string, string[]>; tables: Record<string, Column[]> };
const TABLES = ["organizations", "profiles", "user_roles", "notifications", "audit_logs", "agency_registration_requests"];

function baseSql(): string {
  const enums = ["app_role", "org_status"].map((name) => `create type public.${name} as enum (${BASE.enums[name]!.map((l) => `'${l}'`).join(",")});`);
  const tables = TABLES.map((table) => {
    const body = BASE.tables[table]!.map((c) => `"${c.name}" ${c.type}${c.notNull ? " not null" : ""}${c.default ? ` default ${c.default}` : ""}${c.name === "id" ? " primary key" : ""}`);
    return `create table public.${table} (${body.join(", ")});`;
  });
  return [...enums, ...tables].join("\n");
}

/** Starea dinaintea migrării: constrângerile, indexurile, declanșatoarele și regulile reale de acces de care depind abonamentele. */
const PRE_SQL = `
alter table public.agency_registration_requests add column anaf_status text, add column anaf_inactive_since date, add column anaf_verified_at timestamptz;
alter table public.agency_registration_requests add constraint agency_registration_requests_user_key unique (user_id);
alter table public.agency_registration_requests add constraint agency_registration_requests_requested_plan_check check (requested_plan is null or requested_plan in ('basic','pro','unlimited'));
alter table public.agency_registration_requests add constraint agency_registration_requests_requested_term_check check (requested_term in ('30d','12m'));
alter table public.organizations add constraint organizations_plan_check check (plan in ('basic','pro','unlimited'));
alter table public.organizations add constraint organizations_subscription_term_check check (subscription_term is null or subscription_term in ('trial_14d','trial_30d','trial_90d','30d','12m'));
alter table public.user_roles add constraint user_roles_user_role_key unique (user_id, role);
create table public.subscription_requests (id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id),
  plan text not null, term text not null, status text not null default 'pending', note text, requested_by uuid not null, requested_at timestamptz not null default now(),
  resolved_by uuid, resolved_at timestamptz, rejection_reason text,
  constraint subscription_requests_plan_check check (plan in ('basic','pro','unlimited')),
  constraint subscription_requests_term_check check (term in ('30d','12m')),
  constraint subscription_requests_status_check check (status in ('pending','approved','rejected','cancelled')));
create unique index subscription_requests_one_pending on public.subscription_requests (organization_id) where status = 'pending';
create table public.ai_credit_plans (plan text primary key, monthly_credits integer not null, updated_at timestamptz not null default now(), updated_by uuid,
  constraint ai_credit_plans_plan_check check (plan in ('basic','pro','unlimited')));
insert into public.ai_credit_plans (plan, monthly_credits) values ('basic',300),('pro',1500),('unlimited',6000);
create table auth.users (id uuid primary key, email text);
create function public.is_superadmin() returns boolean language sql stable security definer set search_path to 'public' as $$
  select exists (select 1 from public.user_roles where user_id = auth.uid() and role = 'superadmin') $$;
create function public.current_org() returns uuid language sql stable security definer set search_path to 'public' as $$
  select p.organization_id from public.profiles p join public.organizations o on o.id = p.organization_id
   where p.id = auth.uid() and o.status not in ('suspended','cancelled','pending_approval') and o.archived_at is null $$;
create function public.is_org_admin() returns boolean language sql stable security definer set search_path to 'public' as $$
  select exists (select 1 from public.user_roles where user_id = auth.uid() and (role = 'superadmin' or (role = 'agency_admin' and organization_id = public.current_org()))) $$;
create function public.touch_updated_at() returns trigger language plpgsql set search_path to 'public' as $$ begin new.updated_at = now(); return new; end; $$;
-- Verificarea ANAF a înscrierii este simulată: firma inventată este găsită și activă.
create function public.registration_company_check(_cui text, _user_id uuid)
  returns table(ok boolean, message text, legal_name text, trade_registry_number text, company_status text, inactive_since date, verified_at timestamptz)
  language sql stable as $$ select true, null::text, 'FIRMA INVENTATA SRL', 'J00/000/2026', 'activa', null::date, now() $$;
`;
const POST_PRE_SQL = `
create trigger t_org_plan before insert or update on public.organizations for each row execute function public.guard_org_plan();
create trigger t_org before update on public.organizations for each row execute function public.touch_updated_at();
create trigger subscription_request_validate before insert on public.subscription_requests for each row execute function public.subscription_request_before_insert();
create trigger subscription_request_notifications after insert on public.subscription_requests for each row execute function public.subscription_request_notify();
grant select, insert, update, delete on public.organizations, public.profiles, public.user_roles, public.notifications, public.subscription_requests, public.agency_registration_requests, public.ai_credit_plans to authenticated;
alter table public.organizations enable row level security;
alter table public.subscription_requests enable row level security;
create policy org_select on public.organizations for select to authenticated using (is_superadmin() or (id = current_org()));
create policy org_update on public.organizations for update to authenticated using (is_superadmin() or ((id = current_org()) and is_org_admin()));
create policy org_insert on public.organizations for insert to authenticated with check (is_superadmin());
create policy subscription_requests_read on public.subscription_requests for select to authenticated using (is_superadmin() or (organization_id = subscription_request_org()));
create policy subscription_requests_create on public.subscription_requests for insert to authenticated with check ((organization_id = subscription_request_org()) and (requested_by = auth.uid()) and (status = 'pending') and (resolved_by is null) and (resolved_at is null) and (rejection_reason is null));
`;

export function ab1MigrationFile(): string {
  const file = readdirSync("drizzle/migrations").find((name) => /_ab1_subscription_plans\.sql$/.test(name));
  return file ? `drizzle/migrations/${file}` : (process.env["AB1_SQL"] ?? "supabase/ab1_subscription_plans.sql");
}

/** AB1b — Solo cu un singur cont cu totul; se aplică peste AB1. */
export function ab1bMigrationFile(): string {
  const file = readdirSync("drizzle/migrations").find((name) => /_ab1b_solo_single_account\.sql$/.test(name));
  return file ? `drizzle/migrations/${file}` : (process.env["AB1B_SQL"] ?? "supabase/ab1b_solo_single_account.sql");
}

/** AB3 — administratorul intră în numărul de conturi; se aplică peste AB1b. */
export function ab3MigrationFile(): string {
  const file = readdirSync("drizzle/migrations").find((name) => /_ab3_admin_counts\.sql$/.test(name));
  return file ? `drizzle/migrations/${file}` : (process.env["AB3_SQL"] ?? "supabase/ab3_admin_counts.sql");
}

export type Ab1Db = Awaited<ReturnType<typeof openAb1Db>>;

/** `seed` rulează înaintea migrării, cu drepturile bazei: aici se creează agențiile „existente”; `beforeAb3` rulează după AB1b, sub regula veche de numărare. */
export async function openAb1Db(seed?: (pg: PGlite) => Promise<void>, beforeAb3?: (pg: PGlite) => Promise<void>) {
  const pg = new PGlite();
  await pg.exec(`create role authenticated; create role anon; create role service_role; create schema auth;
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
    create function auth.role() returns text language sql stable as $$ select coalesce(nullif(current_setting('test.role', true), ''), 'authenticated') $$;
    grant usage on schema auth to authenticated, anon, service_role; grant usage on schema public to authenticated, anon, service_role;`);
  await pg.exec(baseSql());
  await pg.exec(PRE_SQL);
  await pg.exec(readFileSync("src/lib/plans/ab1-pre-functions.sql", "utf8"));
  await pg.exec(POST_PRE_SQL);
  if (seed) await seed(pg);
  await pg.exec(readFileSync(ab1MigrationFile(), "utf8").replaceAll("--> statement-breakpoint", ""));
  await pg.exec(readFileSync(ab1bMigrationFile(), "utf8").replaceAll("--> statement-breakpoint", ""));
  if (beforeAb3) await beforeAb3(pg);
  await pg.exec(readFileSync(ab3MigrationFile(), "utf8").replaceAll("--> statement-breakpoint", ""));
  /** Rulează ca utilizatorul dat, cu rolul `authenticated` (RLS și gărzile se aplică). */
  const as = <T = Record<string, unknown>>(uid: string, sql: string, params: unknown[] = []) =>
    pg.transaction(async (tx) => {
      await tx.query("select set_config('test.uid', $1, true)", [uid]);
      await tx.exec("set local role authenticated");
      return (await tx.query<T>(sql, params)).rows;
    });
  /** Rulează ca serverul (fără utilizator). */
  const server = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => (await pg.query<T>(sql, params)).rows;
  const refusal = async (run: () => Promise<unknown>): Promise<string> => {
    try { await run(); } catch (error) { return error instanceof Error ? error.message : String(error); }
    return "";
  };
  return { pg, as, server, refusal, close: () => pg.close() };
}
