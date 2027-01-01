/**
 * CO1 — importul unei oferte din Colaborare, pe migrarea reală într-o bază de date locală (PGlite):
 * structura reală a tabelei properties, regulile reale de activare automată în Colaborare și de selecție
 * implicită a site-ului agenției, regulile reale ale pozelor (copertă, releveu) și lucrătorul real peste o
 * stocare simulată în memorie. Niciun portal și niciun email nu sunt atinse.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";
import { APPROX_RADIUS_M, approximateCoords, publicCoords } from "./geo";
import { importCollaborationOfferCore, runCollaborationImportImages, COLLABORATION_IMPORT_FAILED_TEXT, type CollaborationImportImage, type CollaborationImportImagePorts, type CollaborationImportResult } from "./collaboration-import";

let db: PGlite;
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const OWNER_ORG = id(1), IMPORTER_ORG = id(2), OUTSIDE_ORG = id(3), THIRD_ORG = id(4);
const OWNER_AGENT = id(10), OWNER_ADMIN = id(11), OWNER_OTHER = id(12);
const BOGDAN = id(20), BIANCA = id(21), OUTSIDER = id(30), INACTIVE = id(22), THIRD_AGENT = id(40);
const OFFER = id(100), PRECISE_OFFER = id(101);
const migration = () => {
  const dir = "drizzle/migrations";
  return readFileSync(process.env["CO1_SQL"] ?? `${dir}/${readdirSync(dir).find((f) => f.endsWith("_co1_collaboration_offer_import.sql"))}`, "utf8");
};

type Row = Record<string, unknown>;
let storage: Set<string>;
let failCopies: (from: string) => boolean;
let copyCalls: { from: string; to: string }[];

const as = (uid: string | null) => db.exec(uid ? `reset role; set test.uid='${uid}'; set role authenticated;` : "reset role; set test.uid='';");
const rows = async <T = Row>(sql: string, params: unknown[] = []) => { await as(null); return (await db.query<T>(sql, params)).rows; };
const one = async <T = Row>(sql: string, params: unknown[] = []) => (await rows<T>(sql, params))[0]!;
/** Importul real, cu identitatea utilizatorului, prin același cod ca funcția din server. */
const importAs = async (uid: string | null, offer = OFFER): Promise<CollaborationImportResult> => {
  await as(uid);
  try {
    return await importCollaborationOfferCore({
      rpc: async (name, params) => {
        try {
          const r = await db.query<{ r: unknown }>(`select ${name}($1) as r`, [params["_property_id"]]);
          return { data: r.rows[0]!.r, error: null };
        } catch (e) {
          const err = e as { code?: string; message?: string };
          return { data: null, error: { ...(err.code ? { code: err.code } : {}), ...(err.message ? { message: err.message } : {}) } };
        }
      },
    }, offer);
  } finally { await as(null); }
};
const ports = (): CollaborationImportImagePorts => ({
  claim: async (limit) => (await db.query<CollaborationImportImage>("select * from collaboration_import_images_claim($1, 120)", [limit])).rows,
  copyFile: async (from, to) => {
    copyCalls.push({ from, to });
    if (failCopies(from) || !storage.has(from)) return false;
    storage.add(to); return true;
  },
  done: async (imageId) => { await db.query("select collaboration_import_image_done($1)", [imageId]); },
  fail: async (imageId, error) => { await db.query("select collaboration_import_image_fail($1, $2)", [imageId, error]); },
});
const work = async () => { await as(null); return runCollaborationImportImages(ports()); };
const retryNow = () => db.exec("update collaboration_import_images set next_attempt_at = now() where status = 'pending'");
const property = (propertyId: string) => one("select * from properties where id=$1", [propertyId]);
const gallery = (propertyId: string) => rows("select storage_path, url, position, is_primary, is_floor_plan, is_confidential, include_in_publish, alt from property_images where property_id=$1 order by position, created_at, id", [propertyId]);
const sourceFile = (path: unknown) => String(path).replace(/^.*\//, "");
/** Ce poze ale originalului au ajuns, în ordine, în galeria anunțului importat. */
const importedFiles = async (propertyId: string) => {
  const map = new Map((await rows<{ source_path: string; target_path: string }>("select source_path, target_path from collaboration_import_images where property_id=$1", [propertyId])).map((r) => [r.target_path, sourceFile(r.source_path)]));
  return (await gallery(propertyId)).map((g) => `${map.get(String(g["storage_path"]))}${g["is_primary"] ? "*" : ""}${g["is_floor_plan"] ? "#" : ""}`);
};
const snapshot = async (propertyId: string) => JSON.stringify({ p: await property(propertyId), i: await rows("select * from property_images where property_id=$1 order by id", [propertyId]) });
/** Aceleași condiții ca lista de oferte din Colaborare, văzută de o agenție. */
const visibleInCollaboration = async (viewerOrg: string) => (await rows<{ id: string }>(
  `select p.id from properties p join organizations o on o.id = p.organization_id
    where p.collaboration is true and p.deleted_at is null and p.status in ('active','reserved','negotiation')
      and not (p.development_id is not null and p.cloned_from_property_id is not null)
      and p.organization_id <> $1 and o.collaboration_enabled is not false and o.archived_at is null and o.status in ('active','trial')`, [viewerOrg])).map((r) => r.id);
const path = (org: string, prop: string, file: string) => `${org}/${prop}/${file}`;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
create role authenticated; create role anon; create role service_role; create schema auth; create schema net;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
create function is_superadmin() returns boolean language sql stable as $$ select false $$;
create type org_status as enum ('active','trial','suspended','cancelled','pending_approval');
create type app_role as enum ('superadmin','agency_admin','agent');
create table organizations(id uuid primary key, name text not null, status org_status default 'active', archived_at timestamptz,
  collaboration_enabled boolean default true, collaboration_auto_enabled boolean default true, collab_default_commission_percent numeric);
create table profiles(id uuid primary key, organization_id uuid, full_name text, is_active boolean);
create table user_roles(id uuid primary key default gen_random_uuid(), user_id uuid, organization_id uuid, role app_role);
-- Definiția reală din baza de date.
create function current_org() returns uuid language sql stable security definer set search_path to 'public' as $$
  select p.organization_id from public.profiles p join public.organizations o on o.id = p.organization_id
   where p.id = auth.uid() and o.status not in ('suspended','cancelled','pending_approval') and o.archived_at is null $$;
create function is_org_admin() returns boolean language sql stable security definer set search_path to 'public' as $$
  select exists (select 1 from public.user_roles where user_id = auth.uid() and (role = 'superadmin' or (role = 'agency_admin' and organization_id = public.current_org()))) $$;
create sequence property_reference_seq start 7000;
create function next_property_reference() returns text language sql security definer set search_path to 'public' as $$ select 'HB-' || nextval('public.property_reference_seq')::text $$;
create table audit_logs(id uuid primary key default gen_random_uuid(), organization_id uuid, actor_id uuid, action text not null, entity text, entity_id uuid, old_values jsonb, new_values jsonb, created_at timestamptz not null default clock_timestamp(), created_by uuid);
create table notifications(id uuid primary key default gen_random_uuid(), organization_id uuid, user_id uuid not null, type text not null default 'info', title text not null, body text, link text, created_at timestamptz not null default clock_timestamp());
create table agency_site_portals(organization_id uuid, active boolean);
create table portal_publications(organization_id uuid, property_id uuid, portal_key text, enabled boolean, status text, created_by uuid);
create table kicks(at timestamptz default now());
create function development_clone_kick() returns void language sql security definer as $$ insert into kicks default values $$;`);
  await db.exec(readFileSync("src/lib/collaboration-import-db.schema.sql", "utf8"));
  await db.exec(`
alter table properties add foreign key (organization_id) references organizations(id) on delete cascade;
create table property_images(
  id uuid primary key default gen_random_uuid(), organization_id uuid not null, property_id uuid not null references properties(id) on delete cascade,
  url text not null, position integer not null default 0, is_primary boolean not null default false, is_confidential boolean not null default false,
  created_at timestamptz not null default clock_timestamp(), updated_at timestamptz not null default now(), created_by uuid, updated_by uuid,
  include_in_publish boolean not null default true, alt text, width integer, height integer, storage_path text, source_url text, is_floor_plan boolean not null default false);
-- Regulile reale ale pozelor, copiate din baza de date: coperta e prima poză, iar coperta nu poate fi releveu.
create function property_images_sync_primary(_property_id uuid) returns void language sql security definer set search_path to 'public' as $$
  with ranked as (select id, row_number() over (order by position asc nulls last, created_at asc, id asc) = 1 as should_be from public.property_images where property_id = _property_id)
  update public.property_images pi set is_primary = r.should_be from ranked r where r.id = pi.id and pi.is_primary is distinct from r.should_be; $$;
create function property_images_primary_trigger() returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if pg_trigger_depth() > 1 then return null; end if;
  if tg_op in ('DELETE','UPDATE') then perform public.property_images_sync_primary(old.property_id); end if;
  if tg_op in ('INSERT','UPDATE') and (tg_op = 'INSERT' or new.property_id is distinct from old.property_id) then perform public.property_images_sync_primary(new.property_id); end if;
  return null;
end $$;
create trigger property_images_primary_first after insert or delete or update of "position", is_primary, property_id on property_images for each row execute function property_images_primary_trigger();
create function property_images_floor_plan_guard() returns trigger language plpgsql set search_path to 'public' as $$
begin
  if new.is_floor_plan and new.is_primary then
    if tg_op = 'INSERT' or not old.is_floor_plan then raise exception 'Poza de copertă nu poate fi marcată ca releveu.' using errcode = '22023'; end if;
    new.is_floor_plan := false;
  end if;
  if new.is_floor_plan and (tg_op = 'INSERT' or not old.is_floor_plan) then
    update public.property_images set is_floor_plan = false where property_id = new.property_id and id <> new.id and is_floor_plan;
  end if;
  return new;
end $$;
create trigger t_property_images_floor_plan before insert or update of is_floor_plan, is_primary on property_images for each row execute function property_images_floor_plan_guard();`);
  await db.exec(readFileSync("src/lib/collaboration-import-db.rules.sql", "utf8"));
  await db.exec(`
create trigger t_properties_auto_collaboration before insert on properties for each row execute function properties_auto_collaboration();
create trigger t_properties_auto_collaboration_audit after insert on properties for each row execute function properties_auto_collaboration_audit();
create trigger properties_agency_site_default after insert on properties for each row execute function agency_site_default_selection();
grant usage on schema auth to authenticated;
grant select, insert, update on properties to authenticated;
alter table properties enable row level security;
create policy properties_sel on properties for select to authenticated using (is_superadmin() or (deleted_at is null and organization_id = current_org() and (is_org_admin() or assigned_to = auth.uid())));
create policy properties_upd on properties for update to authenticated using (organization_id = current_org() and deleted_at is null and (is_org_admin() or assigned_to = auth.uid())) with check (organization_id = current_org());`);
  await db.exec(migration());
  // CO3: copiile din ansambluri nu sunt oferte.
  await db.exec(readFileSync(process.env["CO3_SQL"] ?? `drizzle/migrations/${readdirSync("drizzle/migrations").find((f) => f.includes("_co3_"))}`, "utf8"));
  await db.exec(readFileSync("drizzle/migrations/0402_hs4a_property_commercial_location.sql", "utf8"));
  // CO4: punctul aproximativ al originalului.
  await db.exec(readFileSync(process.env["CO4_SQL"] ?? `drizzle/migrations/${readdirSync("drizzle/migrations").find((f) => f.includes("_co4_"))}`, "utf8").replace(/--> statement-breakpoint/g, ""));
  // CO5: punctul public al copiei = punctul public al originalului.
  await db.exec(readFileSync(process.env["CO5_SQL"] ?? `drizzle/migrations/${readdirSync("drizzle/migrations").find((f) => f.includes("_co5_"))}`, "utf8").replace(/--> statement-breakpoint/g, ""));
  // TVA FINAL: coloana „+ TVA” și importul care o copiază, din migrarea reală.
  await db.exec(readFileSync(`drizzle/migrations/${readdirSync("drizzle/migrations").find((f) => f.includes("_tva_final_"))}`, "utf8").replace(/--> statement-breakpoint/g, ""));
});
afterAll(async () => db.close());

beforeEach(async () => {
  await as(null);
  storage = new Set(); failCopies = () => false; copyCalls = [];
  await db.exec(`
delete from collaboration_import_images; delete from collaboration_imports; delete from property_images; delete from properties;
delete from notifications; delete from audit_logs; delete from kicks; delete from portal_publications; delete from agency_site_portals;
delete from user_roles; delete from profiles; delete from organizations;
insert into organizations(id, name, status, collaboration_enabled, collaboration_auto_enabled, collab_default_commission_percent) values
 ('${OWNER_ORG}', 'Agenția Proprietară', 'active', true, true, 2),
 ('${IMPORTER_ORG}', 'Agenția Importatoare', 'trial', true, true, 1.5),
 ('${OUTSIDE_ORG}', 'Agenția Neparticipantă', 'active', false, true, null),
 ('${THIRD_ORG}', 'A Treia Agenție', 'active', true, true, null);
insert into profiles(id, organization_id, full_name, is_active) values
 ('${OWNER_AGENT}', '${OWNER_ORG}', 'Ana Proprietar', true), ('${OWNER_ADMIN}', '${OWNER_ORG}', 'Admin Proprietar', true), ('${OWNER_OTHER}', '${OWNER_ORG}', 'Alt Agent', true),
 ('${BOGDAN}', '${IMPORTER_ORG}', 'Bogdan Importator', true), ('${BIANCA}', '${IMPORTER_ORG}', 'Bianca Colega', true), ('${INACTIVE}', '${IMPORTER_ORG}', 'Cont Inactiv', false),
 ('${OUTSIDER}', '${OUTSIDE_ORG}', 'Agent Neparticipant', true), ('${THIRD_AGENT}', '${THIRD_ORG}', 'Agent Trei', true);
insert into user_roles(user_id, organization_id, role) values ('${OWNER_ADMIN}', '${OWNER_ORG}', 'agency_admin'), ('${OWNER_AGENT}', '${OWNER_ORG}', 'agent');
insert into agency_site_portals values ('${IMPORTER_ORG}', true), ('${OWNER_ORG}', true);
insert into properties(id, organization_id, reference, title, description, property_type, category, transaction_kind, status, publish_status, published_at,
   price, currency, negotiable, vat_included, for_sale, sale_price, sale_currency, for_rent, usable_surface, built_surface, rooms, bedrooms, bathrooms, floor_label, building_floors, build_year,
   layout, furnishing, features, utilities, building_amenities, energy_class, video_url,
   county, city, district, address, street, street_number, lat, lng, postal_code, postal_code_source, location_precise,
   address_building, address_staircase, address_apartment,
   owner_contact_id, assigned_to, created_by, source, commission, internal_notes, external_id, external_reference, tags, key_in_agency, is_exclusive, storia_auto_renew,
   collaboration, collab_commission_percent, collab_terms, public_slug, last_activity_at)
 select v.id, '${OWNER_ORG}', v.ref, 'Apartament 3 camere Floreasca', 'Descriere publică a apartamentului.', 'apartment', 'apartament', 'sale', 'active', 'published', now(),
   185000, 'EUR', true, true, true, 185000, 'EUR', false, 78.5, 92, 3, 2, 2, 'Etaj 4', 8, 2019,
   'decomandat', 'mobilat', '{lift,parcare}', '{gaz,curent}', '{interfon}', 'B', 'https://video.example/tur',
   'București', 'București Sector 1', 'Floreasca', 'Str. Secretă 12, bl. 4', 'Str. Secretă', '12', 44.4612345, 26.1012345, '014459', 'manual', v.precise,
   'SECRET-bloc', 'SECRET-scara', 'SECRET-ap',
   '${id(900)}', '${OWNER_AGENT}', '${OWNER_AGENT}', 'SECRET-sursa', 'SECRET-comision 3%', 'SECRET-nota interna: proprietarul acceptă 170000', 'SECRET-ext', 'SECRET-extref', '{SECRET-eticheta}', true, true, true,
   true, 2.5, 'Comision împărțit 50/50', v.slug, now()
 from (values ('${OFFER}'::uuid, 'HB-100', false, 'apartament-floreasca-hb-100'), ('${PRECISE_OFFER}'::uuid, 'HB-101', true, 'apartament-floreasca-hb-101')) v(id, ref, precise, slug);
delete from audit_logs; delete from portal_publications;
insert into portal_publications values ('${OWNER_ORG}', '${OFFER}', 'storia', true, 'published', '${OWNER_AGENT}');`);
  const photos: [string, number, string][] = [["a.jpg", 0, ""], ["b.jpg", 1, ", is_confidential = true"], ["c.jpg", 2, ", include_in_publish = false"], ["d.png", 3, ""], ["e.jpg", 4, ", is_floor_plan = true"]];
  for (const [file, position, extra] of photos) {
    const p = path(OWNER_ORG, OFFER, file);
    await db.exec(`insert into property_images(organization_id, property_id, url, storage_path, position, alt, width, height) values ('${OWNER_ORG}', '${OFFER}', '${p}', '${p}', ${position}, 'poza ${file}', 1600, 1200);
      update property_images set updated_at = updated_at${extra} where storage_path = '${p}';`);
    storage.add(p);
  }
});

describe("importul unei oferte din Colaborare", () => {
  it("HS4a: importul copiază amplasarea originalului, independent de schimbările lui ulterioare", async () => {
    await db.query("update properties set property_type='office', commercial_location='Clădire de birouri' where id=$1", [OFFER]);
    const imported = await importAs(BOGDAN);
    expect(await property(imported.propertyId)).toMatchObject({ commercial_location: "Clădire de birouri" });
    await db.query("update properties set commercial_location='Clădire mixtă' where id=$1", [OFFER]);
    expect(await property(imported.propertyId)).toMatchObject({ commercial_location: "Clădire de birouri" });
  });

  it("TVA FINAL: importul copiază butonul „+ TVA” al originalului; fără el, oferta importată rămâne neapăsată", async () => {
    await db.query("update properties set price_plus_vat = true where id=$1", [OFFER]);
    const pressed = await importAs(BOGDAN);
    expect(await property(pressed.propertyId)).toMatchObject({ price_plus_vat: true });
    const plain = await db.query<{ id: string; price_plus_vat: boolean }>("select id, price_plus_vat from properties where id=$1", [PRECISE_OFFER]);
    expect(plain.rows[0]!.price_plus_vat).toBe(false);
    // Migrarea nu a apăsat butonul nimănui: ofertele existente au valoarea implicită.
    const defaults = await db.query<{ n: number }>("select count(*)::int as n from properties where price_plus_vat and id <> $1 and id <> $2", [OFFER, pressed.propertyId]);
    expect(defaults.rows[0]!.n).toBe(0);
  });

  it("HS4a: agentul salvează și golește amplasarea cu drepturile existente, iar alte valori sunt refuzate", async () => {
    const imported = await importAs(BOGDAN);
    await as(BOGDAN);
    for (const location of ["Spațiu stradal", "Mall / centru comercial", "Clădire de birouri", "Clădire mixtă", "Parter de bloc", "Clădire independentă"]) {
      await db.query("update properties set commercial_location=$1 where id=$2", [location, imported.propertyId]);
      expect((await db.query("select commercial_location from properties where id=$1", [imported.propertyId])).rows).toEqual([{ commercial_location: location }]);
    }
    await expect(db.query("update properties set commercial_location='Altă amplasare' where id=$1", [imported.propertyId])).rejects.toThrow(/properties_commercial_location_check/);
    await db.query("update properties set commercial_location=null where id=$1", [imported.propertyId]);
    expect((await db.query("select commercial_location from properties where id=$1", [imported.propertyId])).rows).toEqual([{ commercial_location: null }]);
    await as(BIANCA);
    expect((await db.query("update properties set commercial_location='Spațiu stradal' where id=$1 returning id", [imported.propertyId])).rows).toEqual([]);
    expect(await property(imported.propertyId)).toMatchObject({ commercial_location: null });
  });

  it("un agent al unei agenții participante primește un anunț nou, al lui, activ și nepublicat, fără portaluri bifate", async () => {
    const r = await importAs(BOGDAN);
    expect(r).toMatchObject({ created: true, importedByMe: true, importedByName: "Bogdan Importator", photos: 3 });
    expect(r.propertyId).not.toBe(OFFER);
    const p = await property(r.propertyId);
    expect(p).toMatchObject({
      organization_id: IMPORTER_ORG, assigned_to: BOGDAN, created_by: BOGDAN, status: "active", publish_status: "unpublished", published_at: null,
      reference: r.reference, collaboration: false, collaboration_imported: true, deleted_at: null,
      title: "Apartament 3 camere Floreasca", description: "Descriere publică a apartamentului.", property_type: "apartment", category: "apartament", transaction_kind: "sale",
      for_sale: true, for_rent: false, negotiable: true, vat_included: true, rooms: 3, bedrooms: 2, bathrooms: 2, floor_label: "Etaj 4", building_floors: 8, build_year: 2019,
      layout: "decomandat", furnishing: "mobilat", features: ["lift", "parcare"], utilities: ["gaz", "curent"], building_amenities: ["interfon"], energy_class: "B",
    });
    expect(Number(p["sale_price"])).toBe(185000); expect(Number(p["usable_surface"])).toBe(78.5);
    expect(r.reference).toMatch(/^HB-7\d{3}$/); expect(r.reference).not.toBe("HB-100");
    // Agenția importatoare are site propriu activ: nici măcar selecția lui implicită nu apare.
    expect(await rows("select 1 from portal_publications where property_id=$1", [r.propertyId])).toEqual([]);
    // Agentul își vede anunțul cu propriile drepturi; colega fără rol de administrator nu.
    await as(BOGDAN); expect((await db.query("select id from properties")).rows).toEqual([{ id: r.propertyId }]);
    await as(BIANCA); expect((await db.query("select id from properties")).rows).toEqual([]);
    expect(await one("select count(*)::int as n from kicks")).toEqual({ n: 1 });
  });

  it("legătura cu oferta păstrează originalul, agenția lui, cine a importat și comisionul afișat atunci", async () => {
    const r = await importAs(BOGDAN);
    await db.exec(`update properties set collab_commission_percent = 9, collab_terms = 'Alte condiții' where id='${OFFER}'`);
    const link = await one("select organization_id, property_id, source_property_id, source_organization_id, source_reference, source_agency_name, commission_percent::float8 as commission_percent, terms, imported_by, imported_at from collaboration_imports");
    expect(link).toMatchObject({ organization_id: IMPORTER_ORG, property_id: r.propertyId, source_property_id: OFFER, source_organization_id: OWNER_ORG,
      source_reference: "HB-100", source_agency_name: "Agenția Proprietară", commission_percent: 2.5, terms: "Comision împărțit 50/50", imported_by: BOGDAN });
    expect(link["imported_at"]).toBeTruthy();
    // Doar agenția care a importat vede legătura.
    await db.exec("grant select on collaboration_imports to authenticated");
    await as(BIANCA); expect((await db.query("select property_id from collaboration_imports")).rows).toEqual([{ property_id: r.propertyId }]);
    await as(OWNER_ADMIN); expect((await db.query("select property_id from collaboration_imports")).rows).toEqual([]);
  });

  it("datele confidențiale ale agenției proprietare nu ajung în anunțul importat", async () => {
    const r = await importAs(BOGDAN);
    const p = await property(r.propertyId);
    expect(p).toMatchObject({ owner_contact_id: null, source: null, commission: null, internal_notes: null, external_id: null, external_reference: null, tags: [],
      key_in_agency: false, is_exclusive: null, storia_auto_renew: null, collab_commission_percent: null, collab_terms: null, public_slug: null, last_activity_at: null,
      address_building: null, address_staircase: null, address_apartment: null, cloned_from_property_id: null, development_id: null });
    const everything = JSON.stringify([p, await rows("select * from property_images where property_id=$1", [r.propertyId]), await rows("select * from collaboration_imports"),
      await rows("select * from audit_logs where organization_id=$1", [IMPORTER_ORG]), r]);
    expect(everything).not.toContain("SECRET"); expect(everything).not.toContain(OWNER_AGENT); expect(everything).not.toContain(id(900));
    // Selecțiile de portal ale originalului nu se copiază.
    expect(await rows("select portal_key from portal_publications where property_id=$1", [r.propertyId])).toEqual([]);
  });

  it("locația exactă nu se copiază când originalul nu o publică și se copiază când o publică", async () => {
    const approximate = await property((await importAs(BOGDAN, OFFER)).propertyId);
    expect(approximate).toMatchObject({ county: "București", city: "București Sector 1", district: "Floreasca", location_precise: false,
      address: null, street: null, street_number: null, postal_code: null, postal_code_source: null });
    expect(JSON.stringify(approximate)).not.toContain("Secretă");
    // CO4: coordonatele exacte nu se copiază; copia primește punctul aproximativ (verificat în detaliu mai jos).
    expect(approximate["lat"]).not.toBe(44.4612345); expect(approximate["lng"]).not.toBe(26.1012345);
    const exact = await property((await importAs(BOGDAN, PRECISE_OFFER)).propertyId);
    expect(exact).toMatchObject({ county: "București", city: "București Sector 1", district: "Floreasca", location_precise: true,
      address: "Str. Secretă 12, bl. 4", street: "Str. Secretă", street_number: "12", lat: 44.4612345, lng: 26.1012345, postal_code: "014459",
      address_building: null, address_staircase: null, address_apartment: null });
  });

  it("pozele publicabile ajung în fișiere proprii, în ordine; cele confidențiale sau excluse nu se copiază", async () => {
    const r = await importAs(BOGDAN);
    expect(await gallery(r.propertyId)).toEqual([]); // nimic până nu sunt copiate fișierele
    expect(await work()).toEqual({ copied: 3, failed: 0 });
    expect(await importedFiles(r.propertyId)).toEqual(["a.jpg*", "d.png", "e.jpg#"]);
    expect(copyCalls.map((c) => sourceFile(c.from)).sort()).toEqual(["a.jpg", "d.png", "e.jpg"]);
    const g = await gallery(r.propertyId);
    for (const photo of g) {
      const p = String(photo["storage_path"]);
      expect(p.startsWith(`${IMPORTER_ORG}/${r.propertyId}/`)).toBe(true); expect(p).not.toContain(OWNER_ORG); expect(p).not.toContain(OFFER);
      expect(storage.has(p)).toBe(true); expect(photo["url"]).toBe(p);
      expect(photo).toMatchObject({ is_confidential: false, include_in_publish: true });
    }
    expect(g.map((p) => p["alt"])).toEqual(["poza a.jpg", "poza d.png", "poza e.jpg"]);
    expect(String(g[1]!["storage_path"]).endsWith(".png")).toBe(true);
    // Fișierele originalului rămân la locul lor și nimic nu e scris în folderul lui.
    for (const f of ["a.jpg", "b.jpg", "c.jpg", "d.png", "e.jpg"]) expect(storage.has(path(OWNER_ORG, OFFER, f))).toBe(true);
    expect(copyCalls.filter((c) => c.to.startsWith(`${OWNER_ORG}/`))).toEqual([]);
    expect(await work()).toEqual({ copied: 0, failed: 0 });
  });

  it("o poză al cărei fișier nu s-a copiat nu apare până la reîncercare", async () => {
    const r = await importAs(BOGDAN);
    failCopies = (from) => from.endsWith("d.png");
    expect(await work()).toEqual({ copied: 2, failed: 1 });
    // d.png lipsește; releveul de după ea așteaptă, ca ordinea galeriei să rămână cea a originalului.
    expect(await importedFiles(r.propertyId)).toEqual(["a.jpg*"]);
    expect(await work()).toEqual({ copied: 0, failed: 0 }); // pauză înainte de reîncercare
    failCopies = () => false; await retryNow();
    expect(await work()).toEqual({ copied: 1, failed: 0 });
    expect(await importedFiles(r.propertyId)).toEqual(["a.jpg*", "d.png", "e.jpg#"]);
    expect(await rows("select status, attempts from collaboration_import_images where source_path like '%d.png'")).toEqual([{ status: "copied", attempts: 2 }]);
  });

  it("o poză care nu poate fi copiată deloc este abandonată și nu le mai ține pe loc pe următoarele", async () => {
    const r = await importAs(BOGDAN);
    storage.delete(path(OWNER_ORG, OFFER, "d.png"));
    for (let i = 0; i < 8; i++) { await work(); await retryNow(); }
    expect(await rows("select status from collaboration_import_images where source_path like '%d.png'")).toEqual([{ status: "failed" }]);
    expect(await importedFiles(r.propertyId)).toEqual(["a.jpg*", "e.jpg#"]);
  });

  it("anunțul importat nu apare în Colaborare, nici cu activarea automată pornită", async () => {
    const r = await importAs(BOGDAN);
    expect(await property(r.propertyId)).toMatchObject({ collaboration: false, collaboration_opted_out: true });
    // Un anunț obișnuit al aceleiași agenții intră automat; cel importat nu.
    await db.exec(`insert into properties(id, organization_id, title, status, assigned_to) values ('${id(500)}', '${IMPORTER_ORG}', 'Anunț propriu', 'active', '${BOGDAN}')`);
    expect(await property(id(500))).toMatchObject({ collaboration: true });
    await db.exec(`update properties set collaboration_opted_out = false where id = '${r.propertyId}'`);
    expect(await one("select collaboration_auto_activate($1, $2, 'toggle_enabled') as n", [IMPORTER_ORG, BOGDAN])).toEqual({ n: 0 });
    expect(await property(r.propertyId)).toMatchObject({ collaboration: false, collaboration_opted_out: true });
    await expect(db.exec(`update properties set collaboration = true, collaboration_opted_out = false, collab_commission_percent = 2 where id = '${r.propertyId}'`))
      .rejects.toThrow("Un anunț importat din Colaborare nu poate fi oferit în Colaborare.");
    // Marcajul nu poate fi scos, nici de agent, nici de un cod din server.
    await db.exec(`update properties set collaboration_imported = false where id = '${r.propertyId}'`);
    await as(BOGDAN); await db.exec(`update properties set collaboration_imported = false, title = 'Titlu editat' where id = '${r.propertyId}'`);
    expect(await property(r.propertyId)).toMatchObject({ collaboration_imported: true, title: "Titlu editat", collaboration: false });
    expect(await visibleInCollaboration(OWNER_ORG)).toEqual([id(500)]);
    expect(await visibleInCollaboration(THIRD_ORG)).not.toContain(r.propertyId);
    // O clonă a anunțului importat (rând copiat integral) rămâne și ea în afara Colaborării.
    await db.exec(`set app.property_clone = 'on'; insert into properties select (jsonb_populate_record(null::properties, to_jsonb(p) || jsonb_build_object('id', '${id(501)}', 'reference', 'HB-clona'))).* from properties p where p.id = '${r.propertyId}'; set app.property_clone = 'off';`);
    await expect(db.exec(`update properties set collaboration = true where id = '${id(501)}'`)).rejects.toThrow("nu poate fi oferit în Colaborare");
  });

  it("a doua încercare din aceeași agenție întoarce importul existent și spune cine l-a făcut", async () => {
    const first = await importAs(BOGDAN);
    const second = await importAs(BIANCA);
    expect(second).toMatchObject({ created: false, propertyId: first.propertyId, reference: first.reference, importedByName: "Bogdan Importator", importedByMe: false, photos: 0 });
    expect(await importAs(BOGDAN)).toMatchObject({ created: false, propertyId: first.propertyId, importedByMe: true });
    expect(await one("select count(*)::int as n from properties where organization_id=$1", [IMPORTER_ORG])).toEqual({ n: 1 });
    expect(await one("select count(*)::int as n from collaboration_imports")).toEqual({ n: 1 });
    expect(await one("select count(*)::int as n from notifications")).toEqual({ n: 2 });
    // Importul existent se întoarce și după ce oferta a ieșit din Colaborare.
    await db.exec(`update properties set collaboration = false where id = '${OFFER}'`);
    expect(await importAs(BIANCA)).toMatchObject({ created: false, propertyId: first.propertyId });
    // Altă agenție participantă are importul ei.
    await db.exec(`update properties set collaboration = true where id = '${OFFER}'`);
    const third = await importAs(THIRD_AGENT);
    expect(third.created).toBe(true); expect(third.propertyId).not.toBe(first.propertyId);
  });

  it("după ștergerea importului, oferta poate fi importată din nou", async () => {
    const first = await importAs(BOGDAN);
    await db.exec(`update properties set deleted_at = now(), deleted_by = '${BOGDAN}' where id = '${first.propertyId}'`);
    const again = await importAs(BIANCA);
    expect(again).toMatchObject({ created: true, importedByMe: true, importedByName: "Bianca Colega" });
    expect(again.propertyId).not.toBe(first.propertyId);
    expect(await property(again.propertyId)).toMatchObject({ assigned_to: BIANCA, deleted_at: null });
    // Pozele importului șters nu se mai copiază.
    await work();
    expect(copyCalls.every((c) => c.to.startsWith(`${IMPORTER_ORG}/${again.propertyId}/`))).toBe(true);
  });

  it("o ofertă care nu mai e disponibilă în Colaborare este refuzată", async () => {
    const unavailable = "Oferta nu mai este disponibilă în Colaborare.";
    const cases: [string, string][] = [
      [`update properties set collaboration = false where id = '${OFFER}'`, `update properties set collaboration = true where id = '${OFFER}'`],
      [`update properties set status = 'sold' where id = '${OFFER}'`, `update properties set status = 'active' where id = '${OFFER}'`],
      [`update properties set status = 'archived' where id = '${OFFER}'`, `update properties set status = 'active' where id = '${OFFER}'`],
      [`update properties set deleted_at = now() where id = '${OFFER}'`, `update properties set deleted_at = null where id = '${OFFER}'`],
      [`update organizations set collaboration_enabled = false where id = '${OWNER_ORG}'`, `update organizations set collaboration_enabled = true where id = '${OWNER_ORG}'`],
      [`update organizations set status = 'suspended' where id = '${OWNER_ORG}'`, `update organizations set status = 'active' where id = '${OWNER_ORG}'`],
      [`update organizations set archived_at = now() where id = '${OWNER_ORG}'`, `update organizations set archived_at = null where id = '${OWNER_ORG}'`],
    ];
    for (const [change, undo] of cases) {
      await db.exec(change);
      expect(await visibleInCollaboration(IMPORTER_ORG), change).not.toContain(OFFER);
      await expect(importAs(BOGDAN), change).rejects.toThrow(unavailable);
      await db.exec(undo);
    }
    expect(await visibleInCollaboration(IMPORTER_ORG)).toContain(OFFER);
    await expect(importAs(BOGDAN, id(999))).rejects.toThrow(unavailable);
    await expect(importAs(OWNER_OTHER)).rejects.toThrow(unavailable); // propria agenție nu își importă anunțul
    for (const status of ["reserved", "negotiation"]) {
      await db.exec(`update properties set status = '${status}' where id = '${PRECISE_OFFER}'`);
      expect(await visibleInCollaboration(IMPORTER_ORG)).toContain(PRECISE_OFFER);
    }
    expect((await importAs(BOGDAN, PRECISE_OFFER)).created).toBe(true);
    expect(await one("select count(*)::int as n from properties where organization_id=$1", [IMPORTER_ORG])).toEqual({ n: 1 });
  });

  it("CO3: copia dintr-un ansamblu nu poate fi importată, iar originalul ei rămâne ofertă; bifa copiei nu se schimbă", async () => {
    const COPY = id(150), CLONE = id(151), DEVELOPMENT = id(700);
    await db.exec(`insert into properties select (jsonb_populate_record(p, jsonb_build_object('id', v.id, 'reference', v.ref, 'public_slug', v.ref, 'cloned_from_property_id', '${OFFER}', 'development_id', v.dev))).*
      from properties p, (values ('${COPY}', 'HB-150', '${DEVELOPMENT}'), ('${CLONE}', 'HB-151', null)) v(id, ref, dev) where p.id = '${OFFER}'`);
    expect(await one("select collaboration from properties where id=$1", [COPY])).toEqual({ collaboration: true });
    const visible = await visibleInCollaboration(IMPORTER_ORG);
    expect(visible).not.toContain(COPY);
    expect(visible).toEqual(expect.arrayContaining([OFFER, CLONE]));
    await expect(importAs(BOGDAN, COPY)).rejects.toThrow("Oferta nu mai este disponibilă în Colaborare.");
    expect(await one("select count(*)::int as n from properties where organization_id=$1", [IMPORTER_ORG])).toEqual({ n: 0 });
    expect((await importAs(BOGDAN, OFFER)).created).toBe(true);
    // Clona obișnuită (fără ansamblu) rămâne ofertă, cu regulile de azi.
    expect((await importAs(BOGDAN, CLONE)).created).toBe(true);
    expect(await one("select collaboration, development_id from properties where id=$1", [COPY])).toEqual({ collaboration: true, development_id: DEVELOPMENT });
  });

  it("un agent dintr-o agenție neparticipantă, un cont inactiv și un apel neautentificat sunt refuzați", async () => {
    await expect(importAs(OUTSIDER)).rejects.toThrow("Agenția ta nu participă la Colaborare Habitoo.");
    await expect(importAs(INACTIVE)).rejects.toThrow("Nu ai acces la o agenție activă.");
    await expect(importAs(null)).rejects.toThrow("Neautentificat.");
    await db.exec(`update organizations set status = 'suspended' where id = '${IMPORTER_ORG}'`);
    await expect(importAs(BOGDAN)).rejects.toThrow("Nu ai acces la o agenție activă.");
    expect(await one("select count(*)::int as n from properties")).toEqual({ n: 2 });
    expect(await rows("select 1 from collaboration_imports")).toEqual([]);
    expect(await rows("select 1 from notifications")).toEqual([]);
  });

  it("agenția proprietară primește notificarea, importul rămâne în jurnalul ambelor agenții, iar originalul rămâne neschimbat", async () => {
    const before = await snapshot(OFFER);
    const publications = JSON.stringify(await rows("select * from portal_publications where property_id=$1", [OFFER]));
    const r = await importAs(BOGDAN);
    await work();
    expect(await snapshot(OFFER)).toBe(before);
    expect(JSON.stringify(await rows("select * from portal_publications where property_id=$1", [OFFER]))).toBe(publications);
    const sent = await rows("select organization_id, user_id, type, title, body, link from notifications order by user_id");
    expect(sent.map((n) => n["user_id"])).toEqual([OWNER_AGENT, OWNER_ADMIN]); // agentul anunțului și administratorul, nu și alt agent
    for (const n of sent) {
      expect(n).toMatchObject({ organization_id: OWNER_ORG, type: "collaboration_import", title: "Ofertă importată din Colaborare",
        body: "Agenția Agenția Importatoare a importat în portofoliul ei anunțul HB-100 din Colaborare.", link: `/app/properties/${OFFER}` });
      expect(String(n["body"])).not.toContain("Bogdan");
    }
    const mine = await one("select actor_id, entity, entity_id, new_values from audit_logs where organization_id=$1 and action='collaboration.offer_imported'", [IMPORTER_ORG]);
    expect(mine).toMatchObject({ actor_id: BOGDAN, entity: "property", entity_id: r.propertyId });
    expect(mine["new_values"]).toMatchObject({ reference: r.reference, source_property_id: OFFER, source_agency: "Agenția Proprietară", source_reference: "HB-100", commission_percent: 2.5, terms: "Comision împărțit 50/50", photos: 3 });
    const theirs = await one("select actor_id, entity, entity_id, new_values from audit_logs where organization_id=$1 and action='collaboration.offer_imported_by_partner'", [OWNER_ORG]);
    expect(theirs).toMatchObject({ actor_id: null, entity: "property", entity_id: OFFER });
    expect(theirs["new_values"]).toMatchObject({ reference: "HB-100", importer_organization_id: IMPORTER_ORG, importer_agency: "Agenția Importatoare" });
    expect(JSON.stringify(theirs)).not.toContain(BOGDAN); expect(JSON.stringify(theirs)).not.toContain(r.propertyId);
  });

  it("modificarea sau ștergerea ulterioară a originalului nu schimbă anunțul importat", async () => {
    const r = await importAs(BOGDAN);
    await work();
    const imported = await snapshot(r.propertyId);
    const files = (await gallery(r.propertyId)).map((g) => String(g["storage_path"]));
    await db.exec(`update properties set title = 'Titlu nou', description = 'Altă descriere', sale_price = 150000, price = 150000, rooms = 4, status = 'reserved', features = '{}' where id = '${OFFER}';
      delete from property_images where property_id = '${OFFER}' and position = 0;
      insert into property_images(organization_id, property_id, url, storage_path, position) values ('${OWNER_ORG}', '${OFFER}', 'x/nou.jpg', 'x/nou.jpg', 9);`);
    storage.delete(path(OWNER_ORG, OFFER, "a.jpg"));
    await retryNow(); await work();
    expect(await snapshot(r.propertyId)).toBe(imported);
    await db.exec(`update properties set deleted_at = now(), status = 'archived', collaboration = false where id = '${OFFER}'`);
    expect(await snapshot(r.propertyId)).toBe(imported);
    // Chiar și ștergerea definitivă a originalului lasă anunțul importat și legătura lui la locul lor.
    await db.exec(`delete from properties where id = '${OFFER}'`);
    expect(await snapshot(r.propertyId)).toBe(imported);
    for (const f of files) expect(storage.has(f)).toBe(true);
    expect(await one("select property_id, source_property_id, source_reference from collaboration_imports")).toEqual({ property_id: r.propertyId, source_property_id: null, source_reference: "HB-100" });
  });
});

describe("rezultatul importului pentru utilizator", () => {
  it("refuzurile explicate ajung la utilizator, iar erorile neașteptate primesc un mesaj general", async () => {
    await expect(importCollaborationOfferCore({ rpc: async () => ({ data: null, error: { code: "P0002", message: "Oferta nu mai este disponibilă în Colaborare." } }) }, OFFER)).rejects.toThrow("Oferta nu mai este disponibilă în Colaborare.");
    await expect(importCollaborationOfferCore({ rpc: async () => ({ data: null, error: { code: "57014", message: "canceling statement due to statement timeout" } }) }, OFFER)).rejects.toThrow(COLLABORATION_IMPORT_FAILED_TEXT);
    await expect(importCollaborationOfferCore({ rpc: async () => ({ data: { created: true }, error: null }) }, OFFER)).rejects.toThrow(COLLABORATION_IMPORT_FAILED_TEXT);
  });
});

describe("CO4 — punctul aproximativ de pe hartă la importul din Colaborare", () => {
  const EXACT = { lat: 44.4612345, lng: 26.1012345 };
  const sqlCoords = async (lat: number, lng: number, seed: string) => one<{ lat: number; lng: number }>("select lat, lng from collaboration_approximate_coords($1::float8, $2::float8, $3)", [lat, lng, seed]);
  const metres = (a: { lat: number; lng: number }, b: { lat: number; lng: number }) => {
    const rad = Math.PI / 180, dLat = (b.lat - a.lat) * rad, dLng = (b.lng - a.lng) * rad;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
    return 2 * 6_371_000 * Math.asin(Math.sqrt(h));
  };

  it("funcția din bază dă același punct ca approximateCoords, pentru id-uri și coordonate diferite", async () => {
    const places: [number, number][] = [
      [44.4612345, 26.1012345], [46.770439, 23.591423], [45.657975, 25.601198], [47.158455, 27.601442], [44.181, 28.6348], [45.7489, 21.2087],
      [43.6187, 25.3534], [48.2651, 26.6236], [44.3302, 23.7949], [47.0465, 21.9189], [45.1, 24.3667], [44.9365, 26.0229],
      [0, 0], [-33.8688, 151.2093], [64.1466, -21.9426], [89.9999, 10], [-89.5, -170.123456], [44.4267674, 26.1025384],
    ];
    let checked = 0;
    for (const [i, [lat, lng]] of places.entries()) {
      for (const seed of [id(1000 + i), `${(0x9e3779b1 * (i + 1) >>> 0).toString(16).padStart(8, "0")}-1f2e-4d3c-8b5a-${String(i * 7919 + 13).padStart(12, "0")}`]) {
        expect(await sqlCoords(lat, lng, seed), `${lat},${lng} ${seed}`).toEqual(approximateCoords(lat, lng, seed));
        checked += 1;
      }
    }
    expect(checked).toBeGreaterThanOrEqual(20);
    // Determinist și dependent de id: aceleași intrări, același punct; alt id, alt punct.
    expect(await sqlCoords(EXACT.lat, EXACT.lng, OFFER)).toEqual(await sqlCoords(EXACT.lat, EXACT.lng, OFFER));
    expect(await sqlCoords(EXACT.lat, EXACT.lng, OFFER)).not.toEqual(await sqlCoords(EXACT.lat, EXACT.lng, PRECISE_OFFER));
    expect(await sqlCoords(EXACT.lat, EXACT.lng, OFFER)).not.toEqual(EXACT);
  });

  it("original aproximativ: punctul public al copiei este punctul public al originalului, la cel mult 300 m, fără stradă și adresă", async () => {
    const before = await snapshot(OFFER);
    const r = await importAs(BOGDAN, OFFER);
    const copy = await property(r.propertyId);
    const expected = approximateCoords(EXACT.lat, EXACT.lng, OFFER);
    // CO5: aplicația deplasează orice punct fără locație exactă după id-ul proprietății; pentru copie rezultatul
    // trebuie să fie punctul public al originalului, nu unul deplasat a doua oară.
    const stored = { lat: copy["lat"] as number, lng: copy["lng"] as number };
    const shown = publicCoords({ id: r.propertyId, ...stored, location_precise: copy["location_precise"] as boolean });
    expect(shown).toMatchObject({ precise: false, radiusM: APPROX_RADIUS_M });
    expect(Math.abs(shown!.lat - expected.lat)).toBeLessThanOrEqual(1.5e-6);
    expect(Math.abs(shown!.lng - expected.lng)).toBeLessThanOrEqual(1.5e-6);
    expect(stored).not.toEqual(EXACT);
    expect(metres(stored, expected)).toBeLessThanOrEqual(APPROX_RADIUS_M + 1);
    expect(expected).not.toEqual(EXACT);
    expect(metres(EXACT, expected)).toBeGreaterThan(0);
    expect(metres(EXACT, expected)).toBeLessThanOrEqual(APPROX_RADIUS_M);
    expect(copy).toMatchObject({ location_precise: false, address: null, street: null, street_number: null, postal_code: null, postal_code_source: null,
      address_building: null, address_staircase: null, address_apartment: null });
    // Nimic exact nu ajunge în copie, în răspuns, în notificări sau în audit; originalul rămâne neatins.
    const everything = JSON.stringify([copy, r, await rows("select * from notifications"), await rows("select * from audit_logs"), await rows("select * from collaboration_imports")]);
    for (const secret of ["44.4612345", "26.1012345", "Secretă", "014459"]) expect(everything).not.toContain(secret);
    expect(await snapshot(OFFER)).toBe(before);
  });

  it("CO5: punctul public al copiei rămâne cel al originalului pentru mai multe locuri și importatori", async () => {
    const places: [number, number][] = [[44.4612345, 26.1012345], [46.770439, 23.591423], [47.158455, 27.601442], [44.181, 28.6348], [45.7489, 21.2087], [43.6187, 25.3534]];
    for (const [i, [lat, lng]] of places.entries()) {
      await db.query("update properties set lat = $2, lng = $3 where id = $1", [OFFER, lat, lng]);
      const agent = i % 2 === 0 ? BOGDAN : THIRD_AGENT;
      const r = await importAs(agent, OFFER);
      const copy = await property(r.propertyId);
      const shown = publicCoords({ id: r.propertyId, lat: copy["lat"] as number, lng: copy["lng"] as number, location_precise: false })!;
      const expected = approximateCoords(lat, lng, OFFER);
      expect(Math.abs(shown.lat - expected.lat), `${lat},${lng}`).toBeLessThanOrEqual(1.5e-6);
      expect(Math.abs(shown.lng - expected.lng), `${lat},${lng}`).toBeLessThanOrEqual(1.5e-6);
      expect(metres({ lat, lng }, shown)).toBeLessThanOrEqual(APPROX_RADIUS_M + 1);
      await db.query("delete from collaboration_imports where property_id = $1", [r.propertyId]);
    }
  });

  it("original exact: copia are coordonatele și adresa, ca înainte", async () => {
    expect(await property((await importAs(BOGDAN, PRECISE_OFFER)).propertyId)).toMatchObject({ location_precise: true, lat: EXACT.lat, lng: EXACT.lng,
      address: "Str. Secretă 12, bl. 4", street: "Str. Secretă", street_number: "12", postal_code: "014459", postal_code_source: "manual" });
  });

  it("original fără coordonate (sau doar cu una): copia fără coordonate, fără eroare", async () => {
    await db.query("update properties set lat = null, lng = null where id = $1", [OFFER]);
    expect(await property((await importAs(BOGDAN, OFFER)).propertyId)).toMatchObject({ lat: null, lng: null, location_precise: false, street: null, address: null });
    await db.query("update properties set lat = $2 where id = $1", [OFFER, EXACT.lat]);
    expect(await property((await importAs(THIRD_AGENT, OFFER)).propertyId)).toMatchObject({ lat: null, lng: null, location_precise: false });
    expect(await rows("select * from collaboration_approximate_coords(null, 26.1, 'x')")).toEqual([{ lat: null, lng: null }]);
  });

  it("authenticated și anon nu pot apela funcția internă", async () => {
    for (const role of ["authenticated", "anon"]) {
      await db.exec(`reset role; set role ${role};`);
      try {
        await expect(db.query("select * from public.collaboration_approximate_coords(44.4::float8, 26.1::float8, 'x')")).rejects.toThrow(/permission denied/);
      } finally { await as(null); }
    }
    expect(await rows<{ role: string; allowed: boolean }>("select r as role, has_function_privilege(r, 'public.collaboration_approximate_coords(double precision, double precision, text)', 'execute') as allowed from unnest(array['anon','authenticated','public']) r"))
      .toEqual([{ role: "anon", allowed: false }, { role: "authenticated", allowed: false }, { role: "public", allowed: false }]);
  });
});
