/**
 * HS2a — cine poate salva comisioanele implicite ale agenției, pe migrarea reală într-o bază de date locală (PGlite),
 * cu regulile reale de acces ale tabelei organizations (org_select / org_update, is_org_admin, current_org).
 */
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";
import { agencyCommissionDefaultsPatch, effectiveCommission } from "./property-commission";
import { commissionVatPatch } from "./agency-commission-vat";

let db: PGlite;
const ORG = "00000000-0000-4000-8000-000000000001", OTHER_ORG = "00000000-0000-4000-8000-000000000002";
const ADMIN = "00000000-0000-4000-8000-000000000010", AGENT = "00000000-0000-4000-8000-000000000011", OTHER_ADMIN = "00000000-0000-4000-8000-000000000020";
const as = (uid: string | null) => db.exec(uid ? `reset role; set test.uid='${uid}'; set role authenticated;` : "reset role; set test.uid='';");
const stored = async (org = ORG) => { await as(null); return (await db.query<{ default_commission_sale: string | null; default_commission_rent: string | null }>("select default_commission_sale, default_commission_rent from organizations where id=$1", [org])).rows[0]!; };
/** Salvarea din Setări → Agenție, cu identitatea utilizatorului; întoarce câte rânduri a putut modifica. */
const save = async (uid: string, form: { default_commission_sale: string; default_commission_rent: string }, org = ORG) => {
  const patch = agencyCommissionDefaultsPatch(form);
  await as(uid);
  try { return (await db.query("update organizations set default_commission_sale=$1, default_commission_rent=$2 where id=$3", [patch.default_commission_sale, patch.default_commission_rent, org])).affectedRows ?? 0; }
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
create table organizations(id uuid primary key, name text not null, status org_status default 'active', archived_at timestamptz, collab_default_commission_percent numeric);
create table profiles(id uuid primary key, organization_id uuid);
create table user_roles(user_id uuid, organization_id uuid, role app_role);
create table properties(id uuid primary key, organization_id uuid, commission text, collab_commission_percent numeric);
-- Definițiile reale din baza de date.
create function current_org() returns uuid language sql stable security definer set search_path to 'public' as $$
  select p.organization_id from public.profiles p join public.organizations o on o.id = p.organization_id
   where p.id = auth.uid() and o.status not in ('suspended','cancelled','pending_approval') and o.archived_at is null $$;
create function is_org_admin() returns boolean language sql stable security definer set search_path to 'public' as $$
  select exists (select 1 from public.user_roles where user_id = auth.uid() and (role = 'superadmin' or (role = 'agency_admin' and organization_id = public.current_org()))) $$;
grant usage on schema auth to authenticated;
grant select, update on organizations to authenticated;
alter table organizations enable row level security;
create policy org_select on organizations for select to authenticated using (is_superadmin() or id = current_org());
create policy org_update on organizations for update to authenticated using (is_superadmin() or (id = current_org() and is_org_admin()));`);
  await db.exec(readFileSync(`drizzle/migrations/${readdirSync("drizzle/migrations").find((f) => f.endsWith("_hs2a_agency_default_commissions.sql"))}`, "utf8").replaceAll("--> statement-breakpoint", ""));
  await db.exec(readFileSync("drizzle/migrations/0403_hs2e_agency_commission_vat.sql", "utf8").replaceAll("--> statement-breakpoint", ""));
});
afterAll(async () => db.close());

beforeEach(async () => {
  await as(null);
  await db.exec(`
delete from properties; delete from user_roles; delete from profiles; delete from organizations;
insert into organizations(id, name, collab_default_commission_percent) values ('${ORG}', 'Agenția mea', 2), ('${OTHER_ORG}', 'Altă agenție', null);
insert into profiles values ('${ADMIN}', '${ORG}'), ('${AGENT}', '${ORG}'), ('${OTHER_ADMIN}', '${OTHER_ORG}');
insert into user_roles values ('${ADMIN}', '${ORG}', 'agency_admin'), ('${AGENT}', '${ORG}', 'agent'), ('${OTHER_ADMIN}', '${OTHER_ORG}', 'agency_admin');
insert into properties values ('00000000-0000-4000-8000-000000000100', '${ORG}', '3%', 1.5), ('00000000-0000-4000-8000-000000000101', '${ORG}', null, null);`);
});

it("administratorul agenției salvează cele două comisioane implicite și le poate goli", async () => {
  expect(await stored()).toEqual({ default_commission_sale: null, default_commission_rent: null });
  expect(await save(ADMIN, { default_commission_sale: " 2% ", default_commission_rent: "50% din chirie" })).toBe(1);
  expect(await stored()).toEqual({ default_commission_sale: "2%", default_commission_rent: "50% din chirie" });
  expect(effectiveCommission({ commission: null }, await stored(), "rent")).toEqual({ value: "50% din chirie", source: "agency" });
  expect(await save(ADMIN, { default_commission_sale: "0", default_commission_rent: "" })).toBe(1);
  expect(await stored()).toEqual({ default_commission_sale: "0", default_commission_rent: null });
});

it("un agent nu le poate modifica, dar le vede; administratorul altei agenții nu le atinge", async () => {
  await save(ADMIN, { default_commission_sale: "2%", default_commission_rent: "1 chirie" });
  expect(await save(AGENT, { default_commission_sale: "9%", default_commission_rent: "9%" })).toBe(0);
  expect(await save(OTHER_ADMIN, { default_commission_sale: "9%", default_commission_rent: "9%" })).toBe(0);
  expect(await stored()).toEqual({ default_commission_sale: "2%", default_commission_rent: "1 chirie" });
  await as(AGENT);
  const seen = (await db.query("select default_commission_sale, default_commission_rent from organizations")).rows;
  await as(null);
  expect(seen).toEqual([{ default_commission_sale: "2%", default_commission_rent: "1 chirie" }]);
});

it("salvarea implicitelor nu schimbă comisionul niciunui anunț și nici comisionul de colaborare", async () => {
  const before = JSON.stringify((await db.query("select * from properties order by id")).rows);
  await save(ADMIN, { default_commission_sale: "2%", default_commission_rent: "1 chirie" });
  expect(JSON.stringify((await db.query("select * from properties order by id")).rows)).toBe(before);
  expect((await db.query("select collab_default_commission_percent::float as c from organizations where id=$1", [ORG])).rows).toEqual([{ c: 2 }]);
});

it("baza de date refuză un text mai lung de 120 de caractere", async () => {
  await as(null);
  await expect(db.query("update organizations set default_commission_sale=$1 where id=$2", ["x".repeat(121), ORG])).rejects.toThrow(/organizations_default_commission_sale_len/);
});

const saveVat = async (uid: string, choice: string, org = ORG) => {
  await as(uid);
  try {
    return (await db.query("update organizations set commission_vat=$1 where id=$2", [commissionVatPatch(choice).commission_vat, org])).affectedRows ?? 0;
  } finally { await as(null); }
};
const readVat = async (uid: string, org = ORG) => {
  await as(uid);
  try { return (await db.query<{ commission_vat: string | null }>("select commission_vat from organizations where id=$1", [org])).rows; }
  finally { await as(null); }
};

it("HS2e: administratorul salvează Plus TVA, Fără TVA și Nespecificat și recitește fiecare alegere", async () => {
  expect(await readVat(ADMIN)).toEqual([{ commission_vat: null }]);
  for (const [choice, storedValue] of [["plus_vat", "plus_vat"], ["no_vat", "no_vat"], ["unspecified", null]]) {
    if (!choice) throw new Error("Alegere lipsă în test");
    expect(await saveVat(ADMIN, choice)).toBe(1);
    expect(await readVat(ADMIN)).toEqual([{ commission_vat: storedValue }]);
  }
});

it("HS2e: agentul vede TVA-ul agenției, dar nu îl poate modifica", async () => {
  await saveVat(ADMIN, "plus_vat");
  expect(await readVat(AGENT)).toEqual([{ commission_vat: "plus_vat" }]);
  expect(await saveVat(AGENT, "no_vat")).toBe(0);
  expect(await readVat(ADMIN)).toEqual([{ commission_vat: "plus_vat" }]);
});

it("HS2e: administratorul unei agenții nu modifică TVA-ul altei agenții", async () => {
  await saveVat(ADMIN, "plus_vat");
  expect(await saveVat(OTHER_ADMIN, "no_vat", ORG)).toBe(0);
  expect(await readVat(ADMIN)).toEqual([{ commission_vat: "plus_vat" }]);
  expect(await saveVat(ADMIN, "plus_vat", OTHER_ORG)).toBe(0);
  expect(await readVat(OTHER_ADMIN, OTHER_ORG)).toEqual([{ commission_vat: null }]);
});

it("HS2e: schimbarea numai a TVA-ului păstrează implicitele agenției și toate comisioanele anunțurilor", async () => {
  await save(ADMIN, { default_commission_sale: "2,5 % + TVA", default_commission_rent: "50% din chirie" });
  const listingsBefore = (await db.query("select * from properties order by id")).rows;
  for (const choice of ["plus_vat", "no_vat", "unspecified"]) {
    expect(await saveVat(ADMIN, choice)).toBe(1);
    expect(await stored()).toEqual({ default_commission_sale: "2,5 % + TVA", default_commission_rent: "50% din chirie" });
    expect((await db.query("select * from properties order by id")).rows).toEqual(listingsBefore);
  }
});

it("HS2e: o valoare în afara celor trei alegeri este refuzată", async () => {
  expect(() => commissionVatPatch("altceva")).toThrow("Alege o variantă validă");
  await as(ADMIN);
  await expect(db.query("update organizations set commission_vat='altceva' where id=$1", [ORG])).rejects.toThrow(/organizations_commission_vat_check/);
  await as(null);
});
