/**
 * CD1 — Colaborare fără duplicate, pe migrarea reală într-o bază de date locală (PGlite): structura reală a
 * tabelei properties și regulile reale de activare automată în Colaborare. Doar date inventate; niciun portal.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";

let db: PGlite;
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const ORG_A = id(1), ORG_B = id(2);
const migrationFile = (suffix: string) => `drizzle/migrations/${readdirSync("drizzle/migrations").find((f) => f.endsWith(suffix))}`;
const sqlPath = () => migrationFile("_cd1_collaboration_dedupe.sql");
/** A doua migrare: câmpul calculat fără `SET search_path`, ca lista să rămână rapidă. */
const inlinePath = () => migrationFile("_cd1_collaboration_visible_inline.sql");

type Offer = {
  n: number; org?: string; type?: string; rooms?: number | null; floor?: number | null; surface?: number | null; price?: number | null;
  land?: number | null; city?: string; from?: number | null; rent?: boolean; collaboration?: boolean; status?: string; title?: string; created?: string; development?: number | null;
};
let clock = 0;
const add = async (o: Offer) => {
  clock += 1;
  await db.query(
    `insert into properties(id, organization_id, title, reference, property_type, transaction_kind, for_sale, for_rent, rooms, floor, surface, land_surface, price, currency, city,
       cloned_from_property_id, development_id, collaboration, collaboration_opted_out, status, created_at)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,'EUR',$14,$15,$16,$17,$18,$19,$20)`,
    [id(o.n), o.org ?? ORG_A, o.title ?? `Oferta ${o.n}`, `HB-${o.n}`, o.type ?? "apartment", o.rent ? "rent" : "sale", !o.rent, !!o.rent,
      o.rooms === undefined ? 2 : o.rooms, o.floor === undefined ? 3 : o.floor, o.surface === undefined ? 54 : o.surface, o.land ?? null,
      o.price === undefined ? 90000 : o.price, o.city ?? "București", o.from ? id(o.from) : null, o.development ? id(o.development) : null,
      o.collaboration ?? true, o.collaboration === false, o.status ?? "active", o.created ?? new Date(Date.UTC(2026, 0, 1, 0, clock)).toISOString()]);
};
/** Ce vede o altă agenție în Colaborare: aceleași condiții ca lista, plus câmpul calculat `collaboration_visible`. */
const visible = async (org = ORG_A) => (await db.query<{ reference: string }>(
  `select p.reference from properties p
    where p.organization_id = $1 and p.collaboration is true and p.deleted_at is null and p.status in ('active','reserved','negotiation')
      and not (p.development_id is not null and p.cloned_from_property_id is not null) and p.collaboration_visible
    order by p.reference`, [org])).rows.map((r) => r.reference);
const rep = async (n: number) => (await db.query<{ r: string | null }>(
  "select (select reference from properties where id = i.representative_id) r from collaboration_offer_index i where property_id = $1", [id(n)])).rows[0]?.r ?? null;
const duplicateOf = async (n: number) => (await db.query<{ r: string | null }>(
  "select (select reference from properties where id = collaboration_duplicate_of($1)) r", [id(n)])).rows[0]!.r;
const photos = (n: number, count: number) => db.exec(Array.from({ length: count }, (_, i) =>
  `insert into property_images(organization_id, property_id, url, position) values ('${ORG_A}','${id(n)}','https://exemplu.test/${n}-${i}.jpg',${i});`).join("\n"));
const propose = (n: number, status = "pending") => db.query(
  "insert into collaboration_proposals(property_id, owner_organization_id, requester_organization_id, status) values ($1,$2,$3,$4) returning id", [id(n), ORG_A, ORG_B, status]);
const writes = async () => Number((await db.query<{ n: string }>("select count(*) n from property_writes")).rows[0]!.n);

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
create role authenticated; create role anon; create role service_role; create schema auth;
create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;
create type org_status as enum ('active','trial','suspended','cancelled','pending_approval');
create table organizations(id uuid primary key, name text not null, status org_status default 'active', archived_at timestamptz,
  collaboration_enabled boolean default true, collaboration_auto_enabled boolean default false, collab_default_commission_percent numeric);
create table audit_logs(id uuid primary key default gen_random_uuid(), organization_id uuid, actor_id uuid, action text not null, entity text, entity_id uuid, old_values jsonb, new_values jsonb, created_at timestamptz not null default clock_timestamp());
create table agency_site_portals(organization_id uuid, active boolean);
create table portal_publications(organization_id uuid, property_id uuid, portal_key text, enabled boolean, status text, created_by uuid);`);
  await db.exec(readFileSync("src/lib/collaboration-import-db.schema.sql", "utf8"));
  await db.exec(`
create table property_images(id uuid primary key default gen_random_uuid(), organization_id uuid not null, property_id uuid not null references properties(id) on delete cascade,
  url text not null, position integer not null default 0, is_confidential boolean not null default false, include_in_publish boolean not null default true);
create table collaboration_proposals(id uuid primary key default gen_random_uuid(), property_id uuid not null, owner_organization_id uuid not null,
  requester_organization_id uuid not null, status text not null default 'pending');
-- Martor: orice scriere în properties, de oriunde ar veni (de aici ar porni portalurile, updated_at, IndexNow și copiile).
create table property_writes(op text, at timestamptz default clock_timestamp());
create function property_write_spy() returns trigger language plpgsql as $$ begin insert into property_writes(op) values (tg_op); return null; end $$;
create trigger a_spy after insert or update or delete on properties for each row execute function property_write_spy();`);
  await db.exec(readFileSync("src/lib/collaboration-import-db.rules.sql", "utf8"));
  await db.exec(`
create trigger t_properties_auto_collaboration before insert on properties for each row execute function properties_auto_collaboration();
create trigger t_properties_auto_collaboration_audit after insert on properties for each row execute function properties_auto_collaboration_audit();`);
  await db.exec(readFileSync(sqlPath(), "utf8"));
  await db.exec(readFileSync(inlinePath(), "utf8"));
}, 60_000);
afterAll(async () => { await db?.close(); });
beforeEach(async () => {
  clock = 0;
  await db.exec(`delete from collaboration_proposals; delete from property_images; delete from properties; delete from organizations; delete from property_writes; delete from audit_logs;
    insert into organizations(id, name) values ('${ORG_A}','Agenția Exemplu'), ('${ORG_B}','Agenția Model');`);
});

describe("CD1 — regula de duplicat", () => {
  it("a) aceeași familie de clone, cu alt titlu, alt preț și altă stradă = o singură ofertă", async () => {
    await add({ n: 100 });
    await add({ n: 101, from: 100, price: 91000, title: "Același bloc, nr. 12" });
    await add({ n: 102, from: 101, price: 95000, title: "Clona clonei, nr. 14" });
    expect(await visible()).toEqual(["HB-100"]);
    expect(await rep(102)).toBe("HB-100");
  });

  it("a) o clonă cu altă suprafață, alt etaj sau alt număr de camere rămâne ofertă separată", async () => {
    await add({ n: 100 });
    await add({ n: 101, from: 100, surface: 61, price: 91000 });
    await add({ n: 102, from: 100, floor: 7, price: 92000 });
    await add({ n: 103, from: 100, rooms: 3, price: 93000 });
    await add({ n: 104, from: 100, surface: 54.4, price: 94000 });
    expect(await visible()).toEqual(["HB-100", "HB-101", "HB-102", "HB-103"]);
  });

  it("b) fără clonare: același tip, tranzacție, camere, etaj, suprafață și preț = o singură ofertă", async () => {
    await add({ n: 100 });
    await add({ n: 101, title: "Alt titlu, alt agent" });
    await add({ n: 102, price: 90500 });
    await add({ n: 103, rent: true });
    expect(await visible()).toEqual(["HB-100", "HB-102", "HB-103"]);
  });

  it("agențiile diferite nu sunt duplicate una alteia", async () => {
    await add({ n: 100 });
    await add({ n: 200, org: ORG_B });
    expect(await visible(ORG_A)).toEqual(["HB-100"]);
    expect(await visible(ORG_B)).toEqual(["HB-200"]);
  });

  it("fără preț sau fără suprafață nu se compară după b), dar clonele tot după a)", async () => {
    await add({ n: 100, price: null });
    await add({ n: 101, price: null });
    await add({ n: 102, surface: null });
    await add({ n: 103, surface: null });
    await add({ n: 104, from: 102, surface: null, price: 70000 });
    expect(await visible()).toEqual(["HB-100", "HB-101", "HB-102", "HB-103"]);
  });

  it("terenuri: suprafața terenului și localitatea; case: și localitatea", async () => {
    await add({ n: 100, type: "land", rooms: null, floor: null, surface: null, land: 500, city: "Snagov" });
    await add({ n: 101, type: "land", rooms: null, floor: null, surface: null, land: 500, city: " snagov " });
    await add({ n: 102, type: "land", rooms: null, floor: null, surface: null, land: 500, city: "Corbeanca" });
    await add({ n: 103, type: "land", rooms: null, floor: null, surface: null, land: 700, city: "Snagov" });
    await add({ n: 110, type: "house", rooms: 4, floor: null, surface: 120, city: "Otopeni" });
    await add({ n: 111, type: "house", rooms: 4, floor: null, surface: 120, city: "Otopeni" });
    await add({ n: 112, type: "house", rooms: 4, floor: null, surface: 120, city: "Voluntari" });
    expect(await visible()).toEqual(["HB-100", "HB-102", "HB-103", "HB-110", "HB-112"]);
  });

  it("regulile a) și b) se leagă între ele într-un singur grup", async () => {
    await add({ n: 100 });
    await add({ n: 101, from: 100, price: 95000 });
    await add({ n: 102, price: 95000 });
    expect(await visible()).toEqual(["HB-100"]);
  });
});

describe("CD1 — reprezentanta", () => {
  it("ordinea: propunere în lucru sau acceptată, apoi originalul, apoi mai multe poze, apoi cea mai veche", async () => {
    await add({ n: 100 });
    await add({ n: 101 });
    await add({ n: 102 });
    expect(await visible()).toEqual(["HB-100"]); // cea mai veche
    await photos(102, 3);
    await db.exec(`select collaboration_offer_refresh('${ORG_A}', (select base_key from collaboration_offer_index where property_id='${id(102)}'))`);
    expect(await visible()).toEqual(["HB-102"]); // mai multe poze
    await add({ n: 103, from: 102 });
    expect(await visible()).toEqual(["HB-102"]); // originalul înaintea clonei
    await propose(103, "accepted");
    expect(await visible()).toEqual(["HB-103"]); // propunerea acceptată câștigă
  });

  it("o propunere refuzată sau închisă nu contează", async () => {
    await add({ n: 100 }); await add({ n: 101 });
    await propose(101, "declined"); await propose(101, "closed");
    expect(await visible()).toEqual(["HB-100"]);
    await db.exec(`update collaboration_proposals set status='viewing' where status='closed'`);
    expect(await visible()).toEqual(["HB-101"]);
  });

  it("este stabilă: aceeași la fiecare citire și la recalculare", async () => {
    await add({ n: 100 }); await add({ n: 101 }); await add({ n: 102 });
    const first = await visible();
    for (let i = 0; i < 3; i += 1) {
      await db.exec(`select collaboration_offer_refresh(organization_id, base_key) from (select distinct organization_id, base_key from collaboration_offer_index) b`);
      expect(await visible()).toEqual(first);
    }
  });

  it.each([
    ["se vinde", `update properties set status='sold' where id='${id(100)}'`],
    ["se arhivează", `update properties set status='archived' where id='${id(100)}'`],
    ["se șterge", `update properties set deleted_at=now() where id='${id(100)}'`],
    ["este ștearsă definitiv", `delete from properties where id='${id(100)}'`],
    ["iese din Colaborare", `update properties set collaboration=false, collaboration_opted_out=true where id='${id(100)}'`],
    ["își schimbă prețul", `update properties set price=99000 where id='${id(100)}'`],
  ])("când reprezentanta %s, următoarea din grup îi ia locul singură", async (label, sql) => {
    await add({ n: 100 }); await add({ n: 101 }); await add({ n: 102 });
    expect(await visible()).toEqual(["HB-100"]);
    await db.exec(sql);
    expect(await visible()).toEqual(label === "își schimbă prețul" ? ["HB-100", "HB-101"] : ["HB-101"]);
    expect(await rep(102)).toBe("HB-101");
  });

  it("o ofertă ascunsă care revine la un preț diferit apare din nou", async () => {
    await add({ n: 100 }); await add({ n: 101 });
    await db.exec(`update properties set price=80000 where id='${id(101)}'`);
    expect(await visible()).toEqual(["HB-100", "HB-101"]);
  });
});

describe("CD1 — la publicare", () => {
  it("un anunț care ar fi duplicat își află reprezentanta înainte de pornire; unul unic, nu", async () => {
    await add({ n: 100 });
    await add({ n: 101, collaboration: false });
    await add({ n: 102, collaboration: false, price: 70000 });
    await add({ n: 103, collaboration: false, from: 100, price: 70500 });
    expect(await duplicateOf(101)).toBe("HB-100");
    expect(await duplicateOf(102)).toBeNull();
    expect(await duplicateOf(103)).toBe("HB-100");
    expect(await duplicateOf(100)).toBeNull();
  });

  it("reprezentanta nu se refuză pe ea însăși când este salvată din nou", async () => {
    await add({ n: 100 }); await add({ n: 101 });
    expect(await duplicateOf(100)).toBeNull();
    expect(await duplicateOf(101)).toBe("HB-100");
  });

  it("pornirea automată la un anunț nou nu dă eroare: anunțul rămâne în portofoliu și nu apare în Colaborare", async () => {
    await db.exec(`update organizations set collaboration_auto_enabled = true, collab_default_commission_percent = 2 where id='${ORG_A}'`);
    await add({ n: 100 });
    await db.query(`insert into properties(id, organization_id, title, reference, property_type, transaction_kind, for_sale, rooms, floor, surface, price, currency, city, status)
      values ($1,$2,'Anunț nou','HB-101','apartment','sale',true,2,3,54,90000,'EUR','București','active')`, [id(101), ORG_A]);
    const row = (await db.query<{ collaboration: boolean; deleted_at: string | null }>("select collaboration, deleted_at from properties where id=$1", [id(101)])).rows[0]!;
    expect(row).toEqual({ collaboration: true, deleted_at: null });
    expect(await visible()).toEqual(["HB-100"]);
    expect(await rep(101)).toBe("HB-100");
  });

  it("pornirea în grup nu dă eroare și se poate spune câte au fost sărite", async () => {
    await db.exec(`update organizations set collab_default_commission_percent = 2 where id='${ORG_A}'`);
    await add({ n: 100 });
    for (const n of [101, 102, 103]) await add({ n, collaboration: false });
    await db.exec(`update properties set collaboration_opted_out=false where id in ('${id(101)}','${id(102)}','${id(103)}')`);
    await add({ n: 104, collaboration: false, price: 60000 });
    await db.exec(`update properties set collaboration_opted_out=false where id='${id(104)}'`);
    const hidden = async () => Number((await db.query<{ n: string }>("select count(*) n from collaboration_offer_index where organization_id=$1 and hidden", [ORG_A])).rows[0]!.n);
    const before = await hidden();
    const activated = (await db.query<{ n: number }>("select collaboration_auto_activate($1, null, 'toggle_enabled') n", [ORG_A])).rows[0]!.n;
    expect(activated).toBe(4);
    expect((await hidden()) - before).toBe(3);
    expect(await visible()).toEqual(["HB-100", "HB-104"]);
  });

  it("clonarea unei oferte din Colaborare nu dă eroare, iar clona nu apare", async () => {
    await add({ n: 100 });
    await add({ n: 101, from: 100, title: "Clonă" });
    expect(await visible()).toEqual(["HB-100"]);
  });

  it("copia dintr-un ansamblu rămâne în afara grupării, ca până acum", async () => {
    await add({ n: 100 });
    await add({ n: 101, from: 100, development: 900 });
    expect(await rep(101)).toBeNull();
    expect(await visible()).toEqual(["HB-100"]);
  });
});

describe("CD1 — ce rămâne neatins", () => {
  it("propunerea existentă pe o ofertă ascunsă rămâne, iar oferta cu propunere în lucru devine reprezentantă", async () => {
    await add({ n: 100 }); await add({ n: 101 });
    const proposal = (await propose(101)).rows[0] as { id: string };
    expect((await db.query("select 1 from collaboration_proposals where id=$1", [proposal.id])).rows).toHaveLength(1);
    expect(await visible()).toEqual(["HB-101"]);
    await db.exec(`update collaboration_proposals set status='closed'`);
    expect(await visible()).toEqual(["HB-100"]);
    expect((await db.query("select status from collaboration_proposals where id=$1", [proposal.id])).rows).toEqual([{ status: "closed" }]);
  });

  it("gruparea nu scrie niciodată în properties: zero sincronizări către portaluri", async () => {
    for (let n = 100; n < 110; n += 1) await add({ n });
    await add({ n: 120, from: 100, price: 1 });
    const inserted = await writes();
    expect(inserted).toBe(11);
    const snapshot = async () => JSON.stringify((await db.query("select * from properties order by id")).rows);
    const before = await snapshot();
    await propose(105);
    await photos(107, 4);
    await db.exec(`select collaboration_offer_refresh(organization_id, base_key) from (select distinct organization_id, base_key from collaboration_offer_index) b`);
    expect(await visible()).toEqual(["HB-105"]);
    expect(await writes()).toBe(inserted);
    expect(await snapshot()).toBe(before);
    // O singură scriere a agentului = o singură scriere în properties.
    await db.exec(`update properties set status='sold' where id='${id(105)}'`);
    expect(await writes()).toBe(inserted + 1);
  });

  it("migrarea nu conține nicio scriere în properties", () => {
    const sql = `${readFileSync(sqlPath(), "utf8")}\n${readFileSync(inlinePath(), "utf8")}`.replace(/--.*$/gm, "");
    expect(sql).not.toMatch(/UPDATE\s+public\.properties\b/i);
    expect(sql).not.toMatch(/INSERT\s+INTO\s+public\.properties\b/i);
    expect(sql).not.toMatch(/DELETE\s+FROM\s+public\.properties\b/i);
    expect(sql).not.toMatch(/ALTER\s+TABLE\s+public\.properties\b/i);
  });

  it("o greșeală în grupare nu oprește salvarea anunțului", async () => {
    await add({ n: 100 });
    await db.exec("alter table collaboration_offer_index rename column base_key to base_key_x");
    try {
      await db.exec(`update properties set price=12345 where id='${id(100)}'`);
      expect((await db.query<{ price: string }>("select price from properties where id=$1", [id(100)])).rows[0]!.price).toBe("12345");
    } finally { await db.exec("alter table collaboration_offer_index rename column base_key_x to base_key"); }
  });

  it("tabelul și funcțiile nu sunt accesibile fără conectare sau direct de către agenți", async () => {
    const grants = (await db.query<{ grantee: string }>(
      "select distinct grantee from information_schema.role_table_grants where table_name='collaboration_offer_index' and grantee in ('anon','authenticated','PUBLIC')")).rows;
    expect(grants).toEqual([]);
    const fns = (await db.query<{ proname: string; acl: string }>(
      "select proname, coalesce(proacl::text,'') acl from pg_proc where proname like 'collaboration_offer_%' or proname in ('collaboration_visible','collaboration_duplicate_of','collaboration_family_root')")).rows;
    expect(fns.length).toBeGreaterThanOrEqual(9);
    for (const f of fns) { expect(f.acl, f.proname).not.toMatch(/(^|,|\{)=X/); expect(f.acl, f.proname).not.toMatch(/anon=|authenticated=/); }
  });
});
