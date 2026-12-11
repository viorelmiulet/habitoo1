/**
 * HS2c — cine poate modifica comisionul unui anunț existent, într-o bază de date locală (PGlite) cu regulile reale de acces
 * ale tabelelor properties (properties_upd) și audit_logs (audit_ins / audit_sel), copiate din baza de date.
 */
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { commissionChangeAudit, commissionFieldValue, effectiveCommission } from "./property-commission";

let db: PGlite;
const ORG = "00000000-0000-4000-8000-000000000001", OTHER_ORG = "00000000-0000-4000-8000-000000000002";
const ADMIN = "00000000-0000-4000-8000-000000000010", AGENT = "00000000-0000-4000-8000-000000000011", COLLEAGUE = "00000000-0000-4000-8000-000000000012", OTHER_ADMIN = "00000000-0000-4000-8000-000000000020";
const MINE = "00000000-0000-4000-8000-000000000100", UNTOUCHED = "00000000-0000-4000-8000-000000000101";
const as = (uid: string | null) => db.exec(uid ? `reset role; set test.uid='${uid}'; set role authenticated;` : "reset role; set test.uid='';");
const row = async (id = MINE) => { await as(null); return (await db.query<{ commission: string | null; collab_commission_percent: number | null; title: string }>("select commission, collab_commission_percent::float as collab_commission_percent, title from properties where id=$1", [id])).rows[0]!; };
/** Salvarea de pe fișa anunțului, cu identitatea utilizatorului: actualizarea și, dacă a reușit, intrarea din istoric. */
const saveCommission = async (uid: string, text: string, id = MINE) => {
  const before = (await row(id)).commission;
  const value = commissionFieldValue(text);
  await as(uid);
  try {
    const changed = (await db.query("update properties set commission=$1, updated_by=$2 where id=$3", [value, uid, id])).affectedRows ?? 0;
    const entry = changed ? commissionChangeAudit(before, value) : null;
    if (entry) await db.query("insert into audit_logs(organization_id, actor_id, action, entity, entity_id, old_values, new_values) values ((select organization_id from profiles where id=$1), $1, $2, 'property', $3, $4, $5)", [uid, entry.action, id, JSON.stringify(entry.oldValues), JSON.stringify(entry.newValues)]);
    return changed;
  } finally { await as(null); }
};
const history = async (uid: string | null, id = MINE) => {
  await as(uid);
  try { return (await db.query<{ action: string; actor_id: string }>("select action, actor_id from audit_logs where entity_id=$1 order by seq", [id])).rows; }
  finally { await as(null); }
};

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
create role authenticated; create schema auth;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
create function is_superadmin() returns boolean language sql stable as $$ select false $$;
create type org_status as enum ('active','trial','suspended','cancelled','pending_approval');
create type app_role as enum ('superadmin','agency_admin','agent');
create table organizations(id uuid primary key, name text not null, status org_status default 'active', archived_at timestamptz, default_commission_sale text, default_commission_rent text);
create table profiles(id uuid primary key, organization_id uuid);
create table user_roles(user_id uuid, organization_id uuid, role app_role);
create table properties(id uuid primary key, organization_id uuid, assigned_to uuid, created_by uuid, updated_by uuid, deleted_at timestamptz, title text, commission text, collab_commission_percent numeric);
create table audit_logs(seq serial, organization_id uuid, actor_id uuid, action text, entity text, entity_id uuid, old_values jsonb, new_values jsonb);
-- Definițiile reale din baza de date.
create function current_org() returns uuid language sql stable security definer set search_path to 'public' as $$
  select p.organization_id from public.profiles p join public.organizations o on o.id = p.organization_id
   where p.id = auth.uid() and o.status not in ('suspended','cancelled','pending_approval') and o.archived_at is null $$;
create function is_org_admin() returns boolean language sql stable security definer set search_path to 'public' as $$
  select exists (select 1 from public.user_roles where user_id = auth.uid() and (role = 'superadmin' or (role = 'agency_admin' and organization_id = public.current_org()))) $$;
grant usage on schema auth to authenticated;
grant select, update on properties to authenticated; grant select on profiles to authenticated;
grant select, insert on audit_logs to authenticated; grant usage on sequence audit_logs_seq_seq to authenticated;
alter table properties enable row level security;
create policy properties_sel on properties for select to authenticated using (is_superadmin() or organization_id = current_org());
create policy properties_upd on properties for update to authenticated
  using (is_superadmin() or (organization_id = current_org() and deleted_at is null and (is_org_admin() or assigned_to = auth.uid() or (assigned_to is null and created_by = auth.uid()))))
  with check (is_superadmin() or organization_id = current_org());
alter table audit_logs enable row level security;
create policy audit_ins on audit_logs for insert to authenticated with check (organization_id = current_org() or is_superadmin());
create policy audit_sel on audit_logs for select to authenticated using (is_superadmin() or (organization_id = current_org() and is_org_admin()));`);
});
afterAll(async () => db.close());

beforeEach(async () => {
  await as(null);
  await db.exec(`
delete from audit_logs; delete from properties; delete from user_roles; delete from profiles; delete from organizations;
insert into organizations(id, name, default_commission_sale, default_commission_rent) values ('${ORG}', 'Agenția mea', '2%', '50% din chirie'), ('${OTHER_ORG}', 'Altă agenție', null, null);
insert into profiles values ('${ADMIN}', '${ORG}'), ('${AGENT}', '${ORG}'), ('${COLLEAGUE}', '${ORG}'), ('${OTHER_ADMIN}', '${OTHER_ORG}');
insert into user_roles values ('${ADMIN}', '${ORG}', 'agency_admin'), ('${AGENT}', '${ORG}', 'agent'), ('${COLLEAGUE}', '${ORG}', 'agent'), ('${OTHER_ADMIN}', '${OTHER_ORG}', 'agency_admin');
insert into properties(id, organization_id, assigned_to, created_by, title, commission, collab_commission_percent) values
  ('${MINE}', '${ORG}', '${AGENT}', '${AGENT}', 'Apartament', '3%', 1.5), ('${UNTOUCHED}', '${ORG}', '${COLLEAGUE}', '${COLLEAGUE}', 'Casă', '4%', null);`);
});

it("agentul anunțului modifică comisionul și îl vede salvat", async () => {
  expect(await saveCommission(AGENT, " 2,5% + TVA ")).toBe(1);
  expect((await row()).commission).toBe("2,5% + TVA");
  expect(await saveCommission(AGENT, "0")).toBe(1);
  expect((await row()).commission).toBe("0");
});

it("cine nu poate edita anunțul nu îi poate modifica comisionul; administratorul agenției poate", async () => {
  expect(await saveCommission(COLLEAGUE, "9%")).toBe(0);
  expect(await saveCommission(OTHER_ADMIN, "9%")).toBe(0);
  expect((await row()).commission).toBe("3%");
  expect(await history(null)).toEqual([]);
  expect(await saveCommission(ADMIN, "5%")).toBe(1);
  expect((await row()).commission).toBe("5%");
});

it("un anunț șters nu mai poate fi modificat", async () => {
  await db.exec(`update properties set deleted_at = now() where id='${MINE}'`);
  expect(await saveCommission(AGENT, "9%")).toBe(0);
  expect((await row()).commission).toBe("3%");
});

it("golirea câmpului salvează lipsa comisionului, iar anunțul folosește implicitul agenției", async () => {
  expect(await saveCommission(AGENT, "   ")).toBe(1);
  const saved = await row();
  expect(saved.commission).toBeNull();
  const agency = (await db.query<{ default_commission_sale: string | null; default_commission_rent: string | null }>("select default_commission_sale, default_commission_rent from organizations where id=$1", [ORG])).rows[0]!;
  expect(effectiveCommission(saved, agency, "sale")).toEqual({ value: "2%", source: "agency" });
  expect(effectiveCommission(saved, agency, "rent")).toEqual({ value: "50% din chirie", source: "agency" });
});

it("modificarea apare în istoricul anunțului, cu autorul; o salvare fără schimbare nu adaugă nimic", async () => {
  await saveCommission(AGENT, "2%");
  await saveCommission(AGENT, " 2% ");
  await saveCommission(AGENT, "");
  expect(await history(ADMIN)).toEqual([
    { action: "Comision modificat: „3%” → „2%”", actor_id: AGENT },
    { action: "Comision șters (era „2%”)", actor_id: AGENT },
  ]);
});

it("modificarea atinge doar comisionul acestui anunț: nici alte anunțuri, nici comisionul de colaborare, nici implicitele agenției", async () => {
  const others = async () => { await as(null); return JSON.stringify([(await db.query("select * from properties where id=$1", [UNTOUCHED])).rows, (await db.query("select * from organizations order by id")).rows]); };
  const before = await others();
  await saveCommission(AGENT, "7%");
  expect(await others()).toBe(before);
  expect(await row()).toEqual({ commission: "7%", collab_commission_percent: 1.5, title: "Apartament" });
});
