/**
 * SY3: copiile din ansambluri preiau pozele originalului.
 * Rulează migrarea reală într-o bază de date locală (PGlite), cu regulile reale ale pozelor (copertă, releveu),
 * și lucrătorul real peste o stocare simulată în memorie. Niciun portal și niciun email nu sunt atinse.
 */
import { afterAll, afterEach, beforeAll, beforeEach, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";
import { runCopyImageSync, type CopyImageApplyResult, type CopyImagePlan, type CopyImageSyncPorts } from "./copy-image-sync";

let db: PGlite;
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const ORG = id(1), AGENT = id(10), COPY_AGENT = id(11), SUPERADMIN = id(12);
const ORIGINAL = id(40), COPY = id(41), COPY_OF_COPY = id(42), DELETED_COPY = id(43), PLAIN_CLONE = id(44), UNRELATED = id(45);
const path = (property: string, file: string) => `${ORG}/${property}/${file}`;
const migration = () => {
  const dir = "drizzle/migrations";
  return readFileSync(process.env["SY3_SQL"] ?? `${dir}/${readdirSync(dir).find((f) => f.endsWith("_sy3_development_copy_image_sync.sql"))}`, "utf8");
};

type Row = Record<string, unknown>;
let storage: Set<string>;
let failCopies: Set<string>;
let failRemovals: boolean;
let portalUpdates: { organizationId: string; copyId: string; actorId: string }[];
let copyCalls: { from: string; to: string }[];

const one = async <T>(sql: string, params: unknown[] = []) => (await db.query<{ r: T }>(sql, params)).rows[0]!.r;
const ports = (): CopyImageSyncPorts => ({
  claim: async (limit) => (await db.query<{ copy_id: string }>("select copy_id from property_copy_images_claim($1, 120)", [limit])).rows,
  plan: (copyId) => one<CopyImagePlan>("select property_copy_images_plan($1) as r", [copyId]),
  copyFile: async (from, to) => {
    copyCalls.push({ from, to });
    if (failCopies.has(to) || !storage.has(from)) return false;
    storage.add(to); return true;
  },
  apply: (copyId, version, copied, partial) => one<CopyImageApplyResult>("select property_copy_images_apply($1, $2, $3, $4) as r", [copyId, version, copied, partial]),
  fail: async (copyId, error) => { await db.query("select property_copy_images_fail($1, $2)", [copyId, error]); },
  enqueuePortalUpdates: async (organizationId, copyId, actorId) => { portalUpdates.push({ organizationId, copyId, actorId }); },
  claimRemovals: (limit) => one<string[]>("select property_copy_image_removals_claim($1) as r", [limit]),
  removeFiles: async (paths) => { if (failRemovals) throw new Error("stocare indisponibilă"); for (const p of paths) storage.delete(p); },
  finishRemovals: async (paths, ok) => { await db.query("select property_copy_image_removals_finish($1, $2)", [paths, ok]); },
});
const work = async () => { await asSystem(); return runCopyImageSync(ports()); };
const retryNow = () => db.exec("update property_copy_image_sync_queue set next_attempt_at = now(); update property_copy_image_removals set next_attempt_at = now();");

const as = (uid: string) => db.exec(`reset role; set test.uid='${uid}'; set role authenticated;`);
const asSystem = () => db.exec("reset role; set test.uid='';");
/** Galeria așa cum o citește aplicația: în ordine, cu numele fișierului și atributele. */
const gallery = async (property: string) => (await db.query<Row>(
  `select regexp_replace(storage_path, '^.*/', '') as file, storage_path, url, position, is_primary, is_floor_plan, is_confidential, include_in_publish, alt
     from property_images where property_id=$1 order by position, created_at, id`, [property])).rows;
const files = async (property: string) => (await gallery(property)).map((g) => g["file"]);
const summary = async (property: string) => (await gallery(property)).map((g) => `${g["file"]}${g["is_primary"] ? "*" : ""}${g["is_floor_plan"] ? "#" : ""}`);
const queue = async () => (await db.query<Row>("select copy_id, original_id, requested_by, attempts, last_error from property_copy_image_sync_queue order by copy_id")).rows;
const snapshot = async (property: string) => JSON.stringify((await db.query("select * from property_images where property_id=$1 order by id", [property])).rows);
const kicks = async () => Number(await one<string>("select count(*)::text as r from kicks"));
const addPhoto = (property: string, file: string, position: number, extra = "") =>
  db.exec(`insert into property_images(organization_id, property_id, url, storage_path, position, created_by, updated_by${extra ? ", alt" : ""})
           values ('${ORG}', '${property}', '${path(property, file)}', '${path(property, file)}', ${position}, auth.uid(), auth.uid()${extra ? `, '${extra}'` : ""})`);

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
create role authenticated; create role anon; create role service_role; create schema auth;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
create function is_superadmin() returns boolean language sql stable as $$ select auth.uid() = '${SUPERADMIN}' $$;
create table audit_logs(id uuid primary key default gen_random_uuid(), organization_id uuid, actor_id uuid, action text not null, entity text, entity_id uuid, old_values jsonb, new_values jsonb, created_at timestamptz not null default clock_timestamp(), created_by uuid);
create table properties(id uuid primary key, organization_id uuid, reference text, publish_status text not null default 'published',
  deleted_at timestamptz, development_id uuid, cloned_from_property_id uuid references properties(id), updated_at timestamptz default now());
create table property_images(
  id uuid primary key default gen_random_uuid(), organization_id uuid not null, property_id uuid not null references properties(id) on delete cascade,
  url text not null, position integer not null default 0, is_primary boolean not null default false, is_confidential boolean not null default false,
  created_at timestamptz not null default clock_timestamp(), updated_at timestamptz not null default now(), created_by uuid, updated_by uuid,
  include_in_publish boolean not null default true, alt text, width integer, height integer, storage_path text, source_url text, is_floor_plan boolean not null default false);
create unique index property_images_one_floor_plan on property_images(property_id) where is_floor_plan;
create unique index property_images_property_source_url_unique on property_images(property_id, source_url) where source_url is not null;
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
create trigger t_property_images_floor_plan before insert or update of is_floor_plan, is_primary on property_images for each row execute function property_images_floor_plan_guard();
create table kicks(at timestamptz default now());
create function development_clone_kick() returns void language sql security definer as $$ insert into kicks default values $$;
grant usage on schema auth to authenticated; grant select, insert, update, delete on property_images to authenticated; grant select on properties to authenticated;`);
  await db.exec(migration());
});
afterAll(async () => db.close());

let originalBefore = "";
beforeEach(async () => {
  await asSystem();
  storage = new Set(); failCopies = new Set(); failRemovals = false; portalUpdates = []; copyCalls = [];
  // Galeriile existente sunt puse fără declanșator, ca la introducerea regulii: nimic nu se aliniază singur.
  await db.exec(`delete from property_copy_image_sync_queue; delete from property_copy_image_removals; delete from audit_logs; delete from kicks;
alter table property_images disable trigger property_images_z_copy_sync;
delete from property_images; delete from properties;
insert into properties(id, organization_id, reference, development_id, cloned_from_property_id, deleted_at) values
 ('${ORIGINAL}', '${ORG}', 'HB-100', null, null, null),
 ('${COPY}', '${ORG}', 'HB-200', '${id(30)}', '${ORIGINAL}', null),
 ('${COPY_OF_COPY}', '${ORG}', 'HB-300', '${id(31)}', '${COPY}', null),
 ('${DELETED_COPY}', '${ORG}', 'HB-400', '${id(30)}', '${ORIGINAL}', now()),
 ('${PLAIN_CLONE}', '${ORG}', 'HB-500', null, '${ORIGINAL}', null),
 ('${UNRELATED}', '${ORG}', 'HB-600', null, null, null);`);
  for (const property of [ORIGINAL, COPY, COPY_OF_COPY, DELETED_COPY, PLAIN_CLONE, UNRELATED]) {
    for (const [position, file] of ["a.jpg", "b.jpg", "c.jpg"].entries()) {
      await db.exec(`insert into property_images(organization_id, property_id, url, storage_path, position, alt) values ('${ORG}', '${property}', '${path(property, file)}', '${path(property, file)}', ${position}, 'poza ${file}')`);
      storage.add(path(property, file));
    }
  }
  await db.exec("alter table property_images enable trigger property_images_z_copy_sync;");
  originalBefore = await snapshot(ORIGINAL);
});
afterEach(async () => {
  await asSystem();
  // Fișierele originalului nu dispar niciodată și nimic nu e copiat peste ele.
  for (const g of await gallery(ORIGINAL)) expect(storage.has(g["storage_path"] as string)).toBe(true);
  expect(copyCalls.filter((c) => c.to.startsWith(`${ORG}/${ORIGINAL}/`))).toEqual([]);
});

it("o poză adăugată la original apare în copie, cu fișier propriu, abia după ce fișierul a fost copiat", async () => {
  await as(AGENT);
  await addPhoto(ORIGINAL, "d.jpg", 3, "bucătărie");
  await asSystem();
  storage.add(path(ORIGINAL, "d.jpg"));
  // Salvarea originalului doar notează cererea: copia nu are încă niciun rând pentru poza fără fișier.
  expect(await files(ORIGINAL)).toEqual(["a.jpg", "b.jpg", "c.jpg", "d.jpg"]);
  expect(await files(COPY)).toEqual(["a.jpg", "b.jpg", "c.jpg"]);
  expect(await queue()).toEqual([{ copy_id: COPY, original_id: ORIGINAL, requested_by: AGENT, attempts: 0, last_error: null }]);
  expect(await kicks()).toBe(1);
  const before = await snapshot(ORIGINAL);

  await work();
  const added = (await gallery(COPY))[3]!;
  expect(added).toMatchObject({ file: "d.jpg", storage_path: path(COPY, "d.jpg"), url: path(COPY, "d.jpg"), position: 3, alt: "bucătărie", is_primary: false });
  expect(storage.has(path(COPY, "d.jpg"))).toBe(true);
  expect(copyCalls).toContainEqual({ from: path(ORIGINAL, "d.jpg"), to: path(COPY, "d.jpg") });
  // Pozele deja existente pe copie nu se copiază din nou.
  expect(copyCalls.filter((c) => c.to.startsWith(`${ORG}/${COPY}/`))).toHaveLength(1);
  expect(await queue()).toEqual([]);
  expect(await snapshot(ORIGINAL)).toBe(before);
  expect(portalUpdates).toEqual([]);
  // Jurnalul păstrează sursa, referința originalului și autorul.
  const audit = (await db.query<Row>("select actor_id, action, new_values from audit_logs where entity_id=$1", [COPY])).rows;
  expect(audit).toEqual([{ actor_id: AGENT, action: "property.images_synced_from_original",
    new_values: { source: "original_sync", original_id: ORIGINAL, original_reference: "HB-100", copy_reference: "HB-200", added: 1, removed: 0, updated: 0, pending: 0 } }]);
});

it("o poză ștearsă din original dispare din copie, cu fișierul ei, iar copia publicată primește actualizarea ca la ștergerea manuală", async () => {
  await as(AGENT);
  await db.exec(`delete from property_images where property_id='${ORIGINAL}' and storage_path='${path(ORIGINAL, "b.jpg")}';
    update property_images set position = 1 where property_id='${ORIGINAL}' and storage_path='${path(ORIGINAL, "c.jpg")}';`);
  await asSystem();
  storage.delete(path(ORIGINAL, "b.jpg"));
  const before = await snapshot(ORIGINAL);
  await work();
  expect(await summary(COPY)).toEqual(["a.jpg*", "c.jpg"]);
  expect((await gallery(COPY)).map((g) => g["position"])).toEqual([0, 1]);
  expect(storage.has(path(COPY, "b.jpg"))).toBe(false);
  expect(storage.has(path(COPY, "a.jpg"))).toBe(true);
  expect(portalUpdates).toContainEqual({ organizationId: ORG, copyId: COPY, actorId: AGENT });
  expect(await one<string>("select count(*)::text as r from property_copy_image_removals")).toBe("0");
  expect(await snapshot(ORIGINAL)).toBe(before);
});

it("reordonarea, schimbarea copertei, releveul și celelalte atribute ajung în copie", async () => {
  await as(AGENT);
  // c devine copertă, a trece pe locul doi și e marcată releveu, b devine confidențială și exclusă de la publicare.
  await db.exec(`update property_images set position = case regexp_replace(storage_path, '^.*/', '') when 'c.jpg' then 0 when 'a.jpg' then 1 else 2 end where property_id='${ORIGINAL}';
    update property_images set is_floor_plan = true where property_id='${ORIGINAL}' and storage_path='${path(ORIGINAL, "a.jpg")}';
    update property_images set is_confidential = true, include_in_publish = false, alt = 'baie' where property_id='${ORIGINAL}' and storage_path='${path(ORIGINAL, "b.jpg")}';`);
  await asSystem();
  expect(await summary(ORIGINAL)).toEqual(["c.jpg*", "a.jpg#", "b.jpg"]);
  await work();
  expect(await summary(COPY)).toEqual(["c.jpg*", "a.jpg#", "b.jpg"]);
  expect((await gallery(COPY))[2]).toMatchObject({ file: "b.jpg", is_confidential: true, include_in_publish: false, alt: "baie", storage_path: path(COPY, "b.jpg") });
  expect(copyCalls).toEqual([]);
  expect(portalUpdates).toEqual([]);

  // Releveul devine copertă în original: regula existentă îi scoate marcajul, iar copia urmează fără eroare.
  await as(AGENT);
  await db.exec(`update property_images set position = case regexp_replace(storage_path, '^.*/', '') when 'a.jpg' then 0 when 'c.jpg' then 1 else 2 end where property_id='${ORIGINAL}'`);
  await asSystem();
  expect(await summary(ORIGINAL)).toEqual(["a.jpg*", "c.jpg", "b.jpg"]);
  await work();
  expect(await summary(COPY)).toEqual(["a.jpg*", "c.jpg", "b.jpg"]);
  expect(await queue()).toEqual([]);
});

it("o poză adăugată manual doar pe copie dispare la următoarea schimbare a pozelor originalului", async () => {
  await as(COPY_AGENT);
  await addPhoto(COPY, "manual.jpg", 3);
  await asSystem();
  storage.add(path(COPY, "manual.jpg"));
  await work();
  // Fără o schimbare a originalului, galeria copiei nu se aliniază.
  expect(await files(COPY)).toEqual(["a.jpg", "b.jpg", "c.jpg", "manual.jpg"]);
  expect(storage.has(path(COPY, "manual.jpg"))).toBe(true);

  await as(AGENT);
  await db.exec(`update property_images set alt = 'living' where property_id='${ORIGINAL}' and storage_path='${path(ORIGINAL, "a.jpg")}'`);
  await work();
  expect(await files(COPY)).toEqual(["a.jpg", "b.jpg", "c.jpg"]);
  expect((await gallery(COPY))[0]).toMatchObject({ alt: "living" });
  expect(storage.has(path(COPY, "manual.jpg"))).toBe(false);
});

it("schimbarea ajunge și la copia unei copii, fiecare cu fișierele ei", async () => {
  await as(AGENT);
  await addPhoto(ORIGINAL, "d.jpg", 3);
  await db.exec(`delete from property_images where property_id='${ORIGINAL}' and storage_path='${path(ORIGINAL, "a.jpg")}'`);
  await asSystem();
  storage.add(path(ORIGINAL, "d.jpg")); storage.delete(path(ORIGINAL, "a.jpg"));
  await work();
  await work();
  expect(await summary(COPY)).toEqual(["b.jpg*", "c.jpg", "d.jpg"]);
  expect(await summary(COPY_OF_COPY)).toEqual(["b.jpg*", "c.jpg", "d.jpg"]);
  expect((await gallery(COPY_OF_COPY))[2]).toMatchObject({ storage_path: path(COPY_OF_COPY, "d.jpg") });
  // Copia copiei își ia fișierul de la copie, nu de la original.
  expect(copyCalls).toContainEqual({ from: path(COPY, "d.jpg"), to: path(COPY_OF_COPY, "d.jpg") });
  expect(storage.has(path(COPY_OF_COPY, "d.jpg"))).toBe(true);
  expect(storage.has(path(COPY_OF_COPY, "a.jpg"))).toBe(false);
  expect(await queue()).toEqual([]);
});

it("o copie ștearsă, o clonă obișnuită și un anunț fără legătură nu sunt atinse", async () => {
  const before = [await snapshot(DELETED_COPY), await snapshot(PLAIN_CLONE), await snapshot(UNRELATED)];
  await as(AGENT);
  await addPhoto(ORIGINAL, "d.jpg", 3);
  await db.exec(`delete from property_images where property_id='${ORIGINAL}' and storage_path='${path(ORIGINAL, "b.jpg")}';
    update property_images set alt = 'x' where property_id='${UNRELATED}';
    update property_images set alt = 'y' where property_id='${PLAIN_CLONE}' and position = 0;`);
  await asSystem();
  storage.add(path(ORIGINAL, "d.jpg"));
  // Doar copia din ansamblu, neștearsă, e notată pentru aliniere.
  expect((await queue()).map((q) => q["copy_id"])).toEqual([COPY]);
  await work(); await work();
  expect(await snapshot(DELETED_COPY)).toBe(before[0]);
  expect(await files(PLAIN_CLONE)).toEqual(["a.jpg", "b.jpg", "c.jpg"]);
  expect(await files(UNRELATED)).toEqual(["a.jpg", "b.jpg", "c.jpg"]);
  for (const property of [DELETED_COPY, PLAIN_CLONE, UNRELATED]) for (const f of ["a.jpg", "b.jpg", "c.jpg"]) expect(storage.has(path(property, f))).toBe(true);
  expect(copyCalls.every((c) => c.to.startsWith(`${ORG}/${COPY}/`) || c.to.startsWith(`${ORG}/${COPY_OF_COPY}/`))).toBe(true);
});

it("dacă un fișier nu poate fi copiat, pozele originalului rămân salvate, iar copia e completată la reîncercare, fără poze lipsă între timp", async () => {
  // Noua copertă a originalului nu poate fi copiată, iar a doua poză e releveu.
  await as(AGENT);
  await db.exec(`update property_images set position = position + 1 where property_id='${ORIGINAL}'`);
  await addPhoto(ORIGINAL, "noua.jpg", 0);
  await addPhoto(ORIGINAL, "e.jpg", 4);
  await db.exec(`update property_images set is_floor_plan = true where property_id='${ORIGINAL}' and storage_path='${path(ORIGINAL, "a.jpg")}'`);
  await asSystem();
  storage.add(path(ORIGINAL, "noua.jpg")); storage.add(path(ORIGINAL, "e.jpg"));
  expect(await summary(ORIGINAL)).toEqual(["noua.jpg*", "a.jpg#", "b.jpg", "c.jpg", "e.jpg"]);
  const before = await snapshot(ORIGINAL);
  failCopies.add(path(COPY, "noua.jpg"));

  await work();
  // Originalul e neschimbat; copia are doar poze cu fișier, o copertă validă și niciun releveu pe copertă.
  expect(await snapshot(ORIGINAL)).toBe(before);
  expect(await summary(COPY)).toEqual(["a.jpg*", "b.jpg", "c.jpg", "e.jpg"]);
  for (const g of await gallery(COPY)) expect(storage.has(g["storage_path"] as string)).toBe(true);
  expect(await queue()).toEqual([{ copy_id: COPY, original_id: ORIGINAL, requested_by: AGENT, attempts: 1, last_error: "Fișierul unei poze nu a putut fi copiat." }]);
  // Până la termenul de reîncercare nu se întâmplă nimic.
  await work();
  expect((await queue())[0]).toMatchObject({ attempts: 1 });

  failCopies.clear();
  await retryNow();
  await work();
  expect(await summary(COPY)).toEqual(["noua.jpg*", "a.jpg#", "b.jpg", "c.jpg", "e.jpg"]);
  expect((await gallery(COPY))[0]).toMatchObject({ storage_path: path(COPY, "noua.jpg") });
  for (const g of await gallery(COPY)) expect(storage.has(g["storage_path"] as string)).toBe(true);
  expect((await queue()).filter((q) => q["copy_id"] === COPY)).toEqual([]);
  expect(await snapshot(ORIGINAL)).toBe(before);
});

it("un fișier care nu poate fi șters rămâne notat și se șterge la reîncercare; un fișier încă folosit nu se șterge niciodată", async () => {
  await as(AGENT);
  await db.exec(`delete from property_images where property_id='${ORIGINAL}' and storage_path='${path(ORIGINAL, "c.jpg")}'`);
  await asSystem();
  storage.delete(path(ORIGINAL, "c.jpg"));
  failRemovals = true;
  await work();
  expect(await files(COPY)).toEqual(["a.jpg", "b.jpg"]);
  expect(storage.has(path(COPY, "c.jpg"))).toBe(true);
  expect(await one<string[]>("select array_agg(path order by path) as r from property_copy_image_removals where copy_id=$1", [COPY])).toEqual([path(COPY, "c.jpg")]);
  // Poza revine în original cu același nume înainte de ștergerea fișierului: fișierul copiei e din nou folosit și rămâne.
  await as(AGENT);
  await addPhoto(ORIGINAL, "c.jpg", 2);
  await asSystem();
  storage.add(path(ORIGINAL, "c.jpg"));
  failRemovals = false;
  await retryNow();
  await work();
  expect(await files(COPY)).toEqual(["a.jpg", "b.jpg", "c.jpg"]);
  expect(storage.has(path(COPY, "c.jpg"))).toBe(true);
  expect(await one<string>("select count(*)::text as r from property_copy_image_removals where copy_id=$1", [COPY])).toBe("0");
});

it("originalul și fișierele lui nu se schimbă; salvarea lui reușește chiar dacă notarea cererii eșuează", async () => {
  // Alinierea copiei nu scrie nimic pe original, nici când copia fusese editată manual.
  await as(COPY_AGENT);
  await db.exec(`update property_images set position = 2 - position, alt = 'schimbat pe copie' where property_id='${COPY}'`);
  await asSystem();
  expect(await snapshot(ORIGINAL)).toBe(originalBefore);
  await work();
  expect(await summary(COPY)).toEqual(["c.jpg*", "b.jpg", "a.jpg"]); // editarea copiei nu pornește alinierea copiei
  expect(await snapshot(ORIGINAL)).toBe(originalBefore);

  // Cererea nu poate fi notată: poza originalului se salvează oricum.
  await db.exec("alter table property_copy_image_sync_queue rename column original_id to original_id_broken");
  try {
    await as(AGENT);
    await addPhoto(ORIGINAL, "d.jpg", 3);
    await asSystem();
    expect(await files(ORIGINAL)).toEqual(["a.jpg", "b.jpg", "c.jpg", "d.jpg"]);
  } finally {
    await asSystem();
    await db.exec("alter table property_copy_image_sync_queue rename column original_id_broken to original_id");
  }
  storage.add(path(ORIGINAL, "d.jpg"));
});

it("cozile și funcțiile de aliniere nu sunt accesibile utilizatorilor obișnuiți", async () => {
  await as(AGENT);
  await addPhoto(ORIGINAL, "d.jpg", 3);
  await expect(db.query("select * from property_copy_image_sync_queue")).resolves.toMatchObject({ rows: [] });
  await expect(db.query("insert into property_copy_image_removals(path) values ('x')")).rejects.toThrow(/permission denied/);
  await expect(db.query("select property_copy_images_apply($1, 1, '{}', false)", [COPY])).rejects.toThrow(/permission denied/);
  await expect(db.query("select property_copy_image_removals_claim(10)")).rejects.toThrow(/permission denied/);
  await as(SUPERADMIN);
  expect((await db.query("select copy_id from property_copy_image_sync_queue")).rows).toEqual([{ copy_id: COPY }]);
  await asSystem();
  storage.add(path(ORIGINAL, "d.jpg"));
});
