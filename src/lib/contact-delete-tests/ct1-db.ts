/**
 * CT1 — baza de probă pentru ștergerea contactelor: PostgreSQL local (PGlite) cu tabelele legate de un contact
 * (numai coloanele folosite, cu aceleași reguli de ștergere ale legăturilor ca în baza reală), regulile reale de
 * pe lead-uri, proprietăți și trimiteri de oferte, apoi migrarea reală CT1. Folosit doar de teste; date inventate.
 */
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";

const BASE = `
create role authenticated; create role anon; create role service_role;
create schema auth;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
create function auth.jwt() returns jsonb language sql stable as $$ select '{}'::jsonb $$;
grant usage on schema auth to authenticated, anon;
grant usage on schema public to authenticated, anon, service_role;

create table public.organizations (id uuid primary key, name text not null, status text not null default 'active', archived_at timestamptz);
create table public.profiles (id uuid primary key, organization_id uuid references public.organizations(id), full_name text);
create table public.user_roles (user_id uuid not null, organization_id uuid, role text not null);
create table public.audit_logs (id uuid primary key default gen_random_uuid(), organization_id uuid, actor_id uuid, action text not null, entity text, entity_id uuid,
  old_values jsonb, new_values jsonb, created_at timestamptz not null default now(), created_by uuid);

create function public.is_superadmin() returns boolean language sql stable security definer set search_path to 'public' as $$
  select exists (select 1 from public.user_roles where user_id = auth.uid() and role = 'superadmin') $$;
create function public.current_org() returns uuid language sql stable security definer set search_path to 'public' as $$
  select p.organization_id from public.profiles p join public.organizations o on o.id = p.organization_id
   where p.id = auth.uid() and o.status not in ('suspended','cancelled','pending_approval') and o.archived_at is null $$;
create function public.is_org_admin() returns boolean language sql stable security definer set search_path to 'public' as $$
  select exists (select 1 from public.user_roles where user_id = auth.uid() and (role = 'superadmin' or (role = 'agency_admin' and organization_id = public.current_org()))) $$;

create table public.contacts (id uuid primary key, organization_id uuid not null, first_name text not null default '', last_name text not null default '',
  phone text, email text, company text, created_at timestamptz not null default now());
create table public.contact_identities (contact_id uuid primary key references public.contacts(id) on delete cascade, cnp_enc text, full_name text);
create table public.properties (id uuid primary key, organization_id uuid not null, title text, status text not null default 'active', owner_contact_id uuid references public.contacts(id) on delete set null,
  development_id uuid, development_withdrawn_at timestamptz, deleted_at timestamptz, deleted_by uuid, pre_delete_status text, updated_at timestamptz not null default now());
create table public.requests (id uuid primary key, organization_id uuid not null, title text not null, contact_id uuid references public.contacts(id) on delete set null);
create table public.leads (id uuid primary key, organization_id uuid not null, contact_id uuid references public.contacts(id) on delete set null, name text not null, phone text, email text,
  stage text not null default 'new', deleted_at timestamptz, deleted_by uuid, pre_delete_stage text, updated_at timestamptz not null default now());
create table public.contracts (id uuid primary key, organization_id uuid not null, title text not null, status text not null default 'draft', contact_id uuid references public.contacts(id) on delete set null,
  body text not null default '', deleted_at timestamptz, created_at timestamptz not null default now());
create table public.contract_parties (id uuid primary key, contract_id uuid not null references public.contracts(id) on delete cascade, organization_id uuid not null, role text not null,
  full_name text not null, email text, phone text, address text, cnp_enc text, signed_at timestamptz, contact_id uuid references public.contacts(id) on delete set null);
create table public.activities (id uuid primary key, organization_id uuid not null, title text not null, contact_id uuid references public.contacts(id) on delete set null);
create table public.commissions (id uuid primary key, organization_id uuid not null, amount numeric not null, contact_id uuid references public.contacts(id) on delete set null);
create table public.whatsapp_messages (id uuid primary key, organization_id uuid not null, body text, contact_id uuid references public.contacts(id) on delete set null);
create table public.offer_client_deliveries (id uuid primary key, organization_id uuid not null, agent_id uuid not null, property_id uuid not null, contact_id uuid, lead_id uuid,
  channel text not null, recipient text, status text not null default 'sent', sent_at timestamptz,
  constraint offer_client_deliveries_contact_id_fkey foreign key (contact_id) references public.contacts(id));

-- Regulile reale (copiate din baza de date) care ar opri golirea legăturilor.
create function public.guard_lead_soft_delete() returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if public.is_superadmin() then return new; end if;
  if coalesce(current_setting('habitoo.lead_soft_delete', true), '') = 'on' then return new; end if;
  if new.deleted_at is distinct from old.deleted_at or new.deleted_by is distinct from old.deleted_by or new.pre_delete_stage is distinct from old.pre_delete_stage then
    raise exception 'Ștergerea și restabilirea lead-urilor se fac doar prin acțiunile dedicate.' using errcode = '42501';
  end if;
  if old.deleted_at is not null and coalesce(auth.jwt()->>'role', '') <> 'service_role' then
    raise exception 'Lead-ul este șters și nu mai poate fi modificat.' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger leads_guard_soft_delete before update on public.leads for each row execute function public.guard_lead_soft_delete();
create function public.guard_property_soft_delete() returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if public.is_superadmin() then return new; end if;
  if coalesce(current_setting('habitoo.property_soft_delete', true), '') = 'on' then return new; end if;
  if new.deleted_at is distinct from old.deleted_at or new.deleted_by is distinct from old.deleted_by or new.pre_delete_status is distinct from old.pre_delete_status then
    raise exception 'Ștergerea și restabilirea anunțurilor se fac doar prin acțiunile dedicate.' using errcode = '42501';
  end if;
  if old.deleted_at is not null and coalesce(auth.jwt()->>'role', '') <> 'service_role' then
    raise exception 'Anunțul este șters și nu mai poate fi modificat.' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger properties_guard_soft_delete before update on public.properties for each row execute function public.guard_property_soft_delete();

-- Unitățile din ansambluri: orice scriere pe anunț cere o actualizare pe Storia (aici doar notată).
create table public.storia_development_units (id uuid primary key, development_id uuid not null, property_id uuid not null);
create table public.storia_queue_log (id bigserial primary key, kind text not null, unit_id uuid);
create function public.queue_storia_development(_development uuid, _kind text, _actor uuid, _unit uuid) returns void language sql as $$
  insert into public.storia_queue_log (kind, unit_id) values (_kind, _unit) $$;
create function public.development_unit_storia_change() returns trigger language plpgsql as $$ begin return new; end $$;
create trigger development_unit_storia_change after update on public.properties for each row execute function public.development_unit_storia_change();
create function public.guard_offer_client_delivery_scope() returns trigger language plpgsql as $$ begin return new; end $$;
create trigger offer_client_delivery_scope before insert or update on public.offer_client_deliveries for each row execute function public.guard_offer_client_delivery_scope();

grant select, insert, update, delete on public.contacts, public.leads, public.properties, public.offer_client_deliveries to authenticated;
grant select on public.audit_logs, public.contact_identities to authenticated;
alter table public.contacts enable row level security;
alter table public.audit_logs enable row level security;
alter table public.contact_identities enable row level security;
create policy contacts_rw on public.contacts for select to authenticated using (is_superadmin() or (organization_id = current_org()));
create policy contacts_upd on public.contacts for update to authenticated using (organization_id = current_org());
create policy contacts_del on public.contacts for delete to authenticated using ((organization_id = current_org()) and is_org_admin());
`;

export type Ct1Db = Awaited<ReturnType<typeof openCt1Db>>;
type RpcAnswer = { data: unknown; error: { code: string; message: string } | null };

export async function openCt1Db() {
  const pg = new PGlite();
  await pg.exec(BASE);
  await pg.exec(readFileSync("drizzle/migrations/0450_ct1_contact_deletion.sql", "utf8").replaceAll("--> statement-breakpoint", ""));
  const sql = async <T>(text: string, params: unknown[] = []) => (await pg.query<T>(text, params)).rows;
  /** Rulează ca utilizatorul dat, cu rolul `authenticated`, ca o cerere venită din aplicație. */
  const as = <T>(uid: string, text: string, params: unknown[] = []) => pg.transaction(async (tx) => {
    await tx.query("select set_config('test.uid', $1, true)", [uid]);
    await tx.exec("set local role authenticated");
    return (await tx.query<T>(text, params)).rows;
  });
  const list = (ids: string[]) => `{${ids.join(",")}}`;
  /** Clientul utilizatorului, cu forma apelurilor `rpc` din aplicație, pentru cele trei funcții CT1. */
  const client = (uid: string) => ({
    async rpc(name: string, args: Record<string, unknown> = {}): Promise<RpcAnswer> {
      try {
        if (name === "contact_delete_preview") return { data: await as(uid, "select * from public.contact_delete_preview($1::uuid[])", [list(args["_ids"] as string[])]), error: null };
        if (name === "delete_contacts") {
          const rows = await as<{ r: unknown }>(uid, "select public.delete_contacts($1::uuid[], $2::integer) as r", [list(args["_ids"] as string[]), args["_confirm_count"] ?? null]);
          return { data: rows[0]?.r ?? null, error: null };
        }
        if (name === "contact_was_deleted") return { data: (await as<{ r: boolean }>(uid, "select public.contact_was_deleted($1::uuid) as r", [args["_id"]]))[0]?.r ?? false, error: null };
        throw new Error(`ct1: funcție necunoscută ${name}`);
      } catch (error) {
        const e = error as { code?: string; message?: string };
        return { data: null, error: { code: e.code ?? "XX000", message: e.message ?? String(error) } };
      }
    },
  });
  return { pg, sql, as, client };
}
