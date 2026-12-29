/**
 * SV2: ce salvează agentul pe o copie dintr-un ansamblu nu se mai pierde.
 * Rulează migrările reale într-o bază de date locală (PGlite), cu date inventate; niciun portal și niciun email nu sunt atinse.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { COPY_ORIGINAL_DENIED_CODE } from "./copy-edit";
import { ORG, OTHER_ORG, SV2_RECOVERY_MARK, createSv2Db, id, sv2Sql } from "./sv2-db";

let db: PGlite;
const AGENT = id(10), OTHER_AGENT = id(11), ADMIN = id(12), OUTSIDER = id(20);
const DEV = id(30), DEV2 = id(31), DEV_FOREIGN = id(32);
const O1 = id(40), C1 = id(41), C2 = id(42), O2 = id(43), C3 = id(44), FO = id(50), FC = id(51), CC = id(45);
type Row = Record<string, unknown>;
const row = async (property: string) => (await db.query<Row>("select * from properties where id=$1", [property])).rows[0]!;
const as = (user: string) => db.exec(`reset role; set test.uid='${user}'; set role authenticated;`);
const system = () => db.exec("reset role; set test.uid='';");
const audits = async (property: string) => (await db.query<{ action: string; actor_id: string | null; old_values: Row; new_values: Row }>(
  "select action, actor_id, old_values, new_values from audit_logs where entity_id=$1 order by created_at, action", [property])).rows;
const texts = async (property: string) => (await db.query<Row>("select portal_key, title, description from property_portal_texts where property_id=$1 order by portal_key", [property])).rows;
const everything = async () => {
  const all: Record<string, unknown[]> = {};
  for (const [table, order] of [["properties", "id"], ["property_portal_texts", "property_id, portal_key"], ["audit_logs", "id"], ["property_copy_sync_queue", "copy_id, kind"],
    ["portal_publications", "property_id, portal_key"], ["portal_publish_jobs", "id"]] as const) all[table] = (await db.query(`select * from ${table} order by ${order}`)).rows;
  return all;
};
type Case = { copy: string; original: string; fields: string[]; texts: boolean; denied?: boolean };
type Dev = { id: string; align: { copies: number; content: number; texts: number; images: number }; toOriginal: Case[]; unresolved: Case[] };
async function resync(start: boolean, actor = AGENT) {
  await system();
  const r = await db.query<{ r: { developments: Dev[] } }>("select development_resync($1,$2,$3,$4,$5) as r", [actor, ORG, [], null, start]);
  return r.rows[0]!.r.developments;
}
const tick = async () => { await system(); await db.exec("update property_copy_sync_queue set next_attempt_at = now(); select property_copy_sync_tick();"); };
/** Pune valori fără declanșatoare, ca la copiile rămase diferite înainte de regulă. */
const quietly = async (sql: string) => { await system(); await db.exec(`alter table properties disable trigger user; alter table property_portal_texts disable trigger user; ${sql}; alter table properties enable trigger user; alter table property_portal_texts enable trigger user;`); };

beforeAll(async () => { db = await createSv2Db(); }, 90000);
afterAll(async () => db.close());

beforeEach(async () => {
  await system();
  await db.exec(`
alter table properties disable trigger user; alter table property_portal_texts disable trigger user;
delete from property_copy_sync_queue; delete from property_copy_image_sync_queue; delete from portal_publish_jobs; delete from portal_listings; delete from portal_publications;
delete from property_portal_texts; delete from audit_logs; delete from cron.job; delete from development_portal_selections; delete from storia_development_units;
delete from properties; delete from developments; delete from profiles; delete from user_roles;
insert into profiles values ('${AGENT}', '${ORG}'), ('${OTHER_AGENT}', '${ORG}'), ('${ADMIN}', '${ORG}'), ('${OUTSIDER}', '${OTHER_ORG}');
insert into user_roles values ('${ADMIN}', 'agency_admin', '${ORG}');
insert into developments(id, organization_id, name, assigned_to) values ('${DEV}', '${ORG}', 'Parcul Fictiv', '${AGENT}'), ('${DEV2}', '${ORG}', 'Turnul Inventat', '${AGENT}'),
 ('${DEV_FOREIGN}', '${OTHER_ORG}', 'Altă agenție', '${OUTSIDER}');
insert into properties(id, organization_id, reference, title, description, price, bedrooms, city, assigned_to, status, publish_status, development_id, market, cloned_from_property_id, updated_by) values
 ('${O1}', '${ORG}', 'HB-900', 'Apartament', 'Descriere', 100000, 2, 'Cluj-Napoca', '${AGENT}', 'active', 'published', null, null, null, '${AGENT}'),
 ('${C1}', '${ORG}', 'HB-901', 'Apartament', 'Descriere', 100000, 2, 'Florești', '${AGENT}', 'reserved', 'published', '${DEV}', 'primary', '${O1}', '${AGENT}'),
 ('${C2}', '${ORG}', 'HB-902', 'Apartament', 'Descriere', 100000, 2, 'Apahida', '${OTHER_AGENT}', 'active', 'unpublished', '${DEV2}', 'primary', '${O1}', '${OTHER_AGENT}'),
 ('${O2}', '${ORG}', 'HB-910', 'Casă', 'Descriere casă', 250000, 4, 'Cluj-Napoca', '${OTHER_AGENT}', 'active', 'published', null, null, null, '${OTHER_AGENT}'),
 ('${C3}', '${ORG}', 'HB-911', 'Casă', 'Descriere casă', 250000, 4, 'Florești', '${AGENT}', 'active', 'published', '${DEV}', 'primary', '${O2}', '${AGENT}'),
 ('${FO}', '${OTHER_ORG}', 'HB-1', 'Vilă', 'Descriere vilă', 300000, 5, 'Iași', '${OUTSIDER}', 'active', 'published', null, null, null, '${OUTSIDER}'),
 ('${FC}', '${OTHER_ORG}', 'HB-2', 'Vilă', 'Descriere vilă', 300000, 5, 'Iași', '${OUTSIDER}', 'active', 'published', '${DEV_FOREIGN}', 'primary', '${FO}', '${OUTSIDER}');
alter table properties enable trigger user; alter table property_portal_texts enable trigger user;`);
});

const OWN = ["id", "reference", "city", "assigned_to", "status", "publish_status", "development_id", "market", "cloned_from_property_id"] as const;
const pick = (r: Row, keys: readonly string[]) => Object.fromEntries(keys.map((k) => [k, r[k]]));

describe("salvarea unei copii", () => {
  it("câmpurile modificate ajung în original și în celelalte copii, o singură dată, iar ce ține de fiecare copie rămâne neatins", async () => {
    const own = { o: pick(await row(O1), OWN), c1: pick(await row(C1), OWN), c2: pick(await row(C2), OWN) };
    await as(AGENT);
    // Aceeași scriere ca formularul de pe site și ca telefonul: câmpurile din formular plus autorul.
    const saved = await db.query("update properties set comfort='1', bedrooms=3, balcony=true, utilities='{Gaz,Apă}', updated_by=$1 where id=$2 returning id", [AGENT, C1]);
    expect(saved.rows).toHaveLength(1);
    await system();
    for (const property of [O1, C1, C2]) expect(await row(property)).toMatchObject({ comfort: "1", bedrooms: 3, balcony: true, utilities: ["Gaz", "Apă"], title: "Apartament", price: "100000" });
    expect({ o: pick(await row(O1), OWN), c1: pick(await row(C1), OWN), c2: pick(await row(C2), OWN) }).toEqual(own);
    // Fără buclă: o scriere în original, una în cealaltă copie, niciuna înapoi în copia salvată.
    const original = await audits(O1);
    expect(original.map((a) => a.action)).toEqual(["property.updated_from_copy"]);
    expect(original[0]).toMatchObject({ actor_id: AGENT, new_values: { source: "copy_edit", copy_reference: "HB-901", original_reference: "HB-900" } });
    expect(Object.keys(original[0]!.new_values["fields"] as Row).sort()).toEqual(["balcony", "bedrooms", "comfort", "utilities"]);
    expect((await audits(C2)).map((a) => [a.action, a.new_values["mode"]])).toEqual([["property.synced_from_original", "change"]]);
    expect(await audits(C1)).toEqual([]);
    expect((await db.query("select * from property_copy_sync_queue")).rows).toEqual([]);
  });

  it("o salvare care nu schimbă nimic din conținut nu atinge originalul", async () => {
    const before = await row(O1);
    await as(AGENT);
    await db.query("update properties set title='Apartament', updated_by=$1 where id=$2", [AGENT, C1]);
    await system();
    expect(await row(O1)).toEqual(before);
    expect((await db.query("select * from audit_logs")).rows).toEqual([]);
  });

  it("modificarea ajunge și la copia unei copii, și de la ea înapoi până la original", async () => {
    await quietly(`insert into properties(id, organization_id, reference, title, description, price, bedrooms, city, assigned_to, status, publish_status, development_id, market, cloned_from_property_id)
      values ('${CC}', '${ORG}', 'HB-903', 'Apartament', 'Descriere', 100000, 2, 'Turda', '${AGENT}', 'active', 'published', '${DEV2}', 'primary', '${C1}')`);
    await as(AGENT);
    await db.query("update properties set comfort='2' where id=$1", [CC]);
    await system();
    for (const property of [CC, C1, O1, C2]) expect(await row(property)).toMatchObject({ comfort: "2" });
    await as(AGENT);
    await db.query("update properties set bedrooms=5 where id=$1", [O1]);
    await system();
    for (const property of [CC, C1, O1, C2]) expect(await row(property)).toMatchObject({ bedrooms: 5, comfort: "2" });
  });

  it("agentul fără drept pe original: salvarea se oprește cu motivul în clar și nu se scrie nimic", async () => {
    const before = await everything();
    await as(AGENT);
    const failure = await db.query("update properties set comfort='1', updated_by=$1 where id=$2", [AGENT, C3]).then(() => null, (e: unknown) => e as { code?: string; message: string });
    await system();
    expect(failure?.code).toBe(COPY_ORIGINAL_DENIED_CODE);
    expect(failure?.message).toContain("Anunțul nu a fost salvat. Este o copie, iar ce modifici pe ea se scrie și în anunțul original HB-910, pe care nu ai drept de modificare.");
    expect(await everything()).toEqual(before);
  });

  it("adminul agenției poate salva aceeași copie; agentul responsabil al originalului la fel", async () => {
    await as(ADMIN);
    await db.query("update properties set comfort='1' where id=$1", [C3]);
    await system();
    expect(await row(O2)).toMatchObject({ comfort: "1" });
    await quietly(`update properties set assigned_to='${AGENT}' where id='${O2}'`);
    await as(AGENT);
    await db.query("update properties set comfort='2' where id=$1", [C3]);
    await system();
    expect(await row(O2)).toMatchObject({ comfort: "2" });
  });

  it("agentul fără drept pe original poate schimba în continuare ce ține numai de copie", async () => {
    await as(AGENT);
    await db.query("update properties set publish_status='unpublished', updated_by=$1 where id=$2", [AGENT, C3]);
    await system();
    expect(await row(C3)).toMatchObject({ publish_status: "unpublished" });
    expect(await row(O2)).toMatchObject({ publish_status: "published" });
  });

  it("agenție suspendată: nici agentul responsabil al originalului nu mai trece de verificare", async () => {
    await system();
    expect((await db.query("select property_copy_actor_can_write($1,$2,false) ok", [AGENT, O1])).rows).toEqual([{ ok: true }]);
    await db.exec(`update organizations set status='suspended' where id='${ORG}'`);
    expect((await db.query("select property_copy_actor_can_write($1,$2,false) ok", [AGENT, O1])).rows).toEqual([{ ok: false }]);
    await db.exec(`update organizations set status='active' where id='${ORG}'`);
  });

  it("altă agenție și cererile directe către baza de date: fără acces la anunț, la original sau la funcțiile interne", async () => {
    const before = await everything();
    await as(OUTSIDER);
    expect((await db.query("update properties set comfort='9' where id = any($1) returning id", [[C1, O1, C3]])).rows).toEqual([]);
    for (const call of ["select property_copy_write_original($1, '{\"comfort\":\"9\"}', null, 'x', $1)", "select property_copy_write_values($1, '{\"comfort\":\"9\"}', null)",
      "select property_copy_sync_apply($1)", "select property_copy_texts_apply($1)", "select property_copy_resync_plan($1, null)", "select property_copy_actor_can_write(null, $1, false)",
      "select property_copy_texts_write_original($1, $1, 'homezz', null, 'x')"]) {
      await expect(db.query(call, [O1])).rejects.toThrow(/permission denied/);
    }
    await expect(db.query("select development_resync($1,$2,'{}',null,true)", [OUTSIDER, ORG])).rejects.toThrow(/permission denied/);
    await expect(db.query("insert into property_copy_sync_queue(copy_id, kind, original_id) values ($1,'content',$2)", [C1, O1])).rejects.toThrow(/permission denied/);
    // Agentul din aceeași agenție, fără anunțul colegului: nu îl poate modifica nici direct.
    await as(AGENT);
    expect((await db.query("update properties set comfort='9' where id=$1 returning id", [O2])).rows).toEqual([]);
    await system();
    expect(await everything()).toEqual(before);
    // În cealaltă agenție regula lucrează numai între anunțurile ei.
    await as(OUTSIDER);
    await db.query("update properties set comfort='3' where id=$1", [FC]);
    await system();
    expect(await row(FO)).toMatchObject({ comfort: "3" });
    expect(await row(O1)).toMatchObject({ comfort: null });
  });
});

describe("textele per portal", () => {
  const insertText = (property: string, portal: string, title: string) =>
    db.query("insert into property_portal_texts(organization_id, property_id, portal_key, title, description, created_by, updated_by) values ($1,$2,$3,$4,'Descriere pe portal',$5,$5)", [ORG, property, portal, title, AGENT]);

  it("textul scris, schimbat și șters pe o copie ajunge la fel în original și în celelalte copii", async () => {
    await as(AGENT);
    await insertText(C1, "homezz", "Titlu pentru HomeZZ");
    await system();
    for (const property of [O1, C1, C2]) expect(await texts(property)).toEqual([{ portal_key: "homezz", title: "Titlu pentru HomeZZ", description: "Descriere pe portal" }]);
    expect((await audits(O1)).map((a) => [a.action, a.new_values["source"], a.new_values["copy_reference"]])).toEqual([["property_portal_texts.updated_from_copy", "copy_edit", "HB-901"]]);
    expect(await audits(C1)).toEqual([]);
    await as(AGENT);
    await db.query("update property_portal_texts set title='Titlu nou' where property_id=$1 and portal_key='homezz'", [C1]);
    await system();
    for (const property of [O1, C1, C2]) expect(await texts(property)).toMatchObject([{ title: "Titlu nou" }]);
    await as(AGENT);
    await db.query("delete from property_portal_texts where property_id=$1 and portal_key='homezz'", [C1]);
    await system();
    for (const property of [O1, C1, C2]) expect(await texts(property)).toEqual([]);
    expect((await db.query("select * from property_copy_sync_queue")).rows).toEqual([]);
  });

  it("originalul publicat pe acel portal primește cererea de actualizare; nimic nou nu se publică", async () => {
    await system();
    await db.query("insert into portal_listings(organization_id, property_id, portal, status) values ($1,$2,'homezz','published'), ($1,$2,'olx','withdrawn')", [ORG, O1]);
    await as(AGENT);
    await insertText(C1, "homezz", "Titlu");
    await insertText(C1, "olx", "Titlu OLX");
    await system();
    expect((await db.query("select property_id, portal_key, operation from portal_publish_jobs order by portal_key")).rows).toEqual([{ property_id: O1, portal_key: "homezz", operation: "update" }]);
    expect((await db.query("select * from portal_publications")).rows).toEqual([]);
  });

  it("agentul fără drept pe original: textul nu se salvează nicăieri", async () => {
    const before = await everything();
    await as(AGENT);
    const failure = await db.query("insert into property_portal_texts(organization_id, property_id, portal_key, title, created_by, updated_by) values ($1,$2,'homezz','Titlu',$3,$3)", [ORG, C3, AGENT])
      .then(() => null, (e: unknown) => e as { code?: string; message: string });
    await system();
    expect(failure?.code).toBe(COPY_ORIGINAL_DENIED_CODE);
    expect(failure?.message).toContain("Textele nu au fost salvate.");
    expect(failure?.message).toContain("HB-910");
    expect(await everything()).toEqual(before);
  });

  it("schimbarea unui text în original nu șterge textul altui portal aflat numai pe copie", async () => {
    await quietly(`insert into property_portal_texts(organization_id, property_id, portal_key, title) values ('${ORG}', '${C1}', 'olx', 'Rămas pe copie')`);
    await as(AGENT);
    await insertText(O1, "homezz", "Titlu în original");
    await system();
    expect(await texts(C1)).toMatchObject([{ portal_key: "homezz", title: "Titlu în original" }, { portal_key: "olx", title: "Rămas pe copie" }]);
    expect(await texts(C2)).toMatchObject([{ portal_key: "homezz" }]);
  });
});

describe("modificarea originalului", () => {
  it("un singur câmp schimbat nu atinge celelalte câmpuri ale copiei", async () => {
    await quietly(`update properties set comfort='1', description='Scris pe copie', utilities='{Gaz}' where id='${C1}'`);
    await as(AGENT);
    await db.query("update properties set price=120000, updated_by=$1 where id=$2", [AGENT, O1]);
    await system();
    expect(await row(C1)).toMatchObject({ price: "120000", comfort: "1", description: "Scris pe copie", utilities: ["Gaz"] });
    expect(await row(C2)).toMatchObject({ price: "120000", comfort: null, description: "Descriere" });
    const [entry] = await audits(C1);
    expect(entry).toMatchObject({ action: "property.synced_from_original", old_values: { price: 100000 }, new_values: { mode: "change", fields: { price: 120000 } } });
  });

  it("un câmp golit intenționat în original se golește și în copii", async () => {
    await as(AGENT);
    await db.query("update properties set description=null, bedrooms=null where id=$1", [O1]);
    await system();
    for (const property of [C1, C2]) expect(await row(property)).toMatchObject({ description: null, bedrooms: null, title: "Apartament" });
  });

  it("o copie blocată primește mai târziu numai câmpurile schimbate, adunate din toate salvările", async () => {
    await quietly(`update properties set comfort='1' where id='${C1}'`);
    await system();
    await db.exec(`insert into property_copy_sync_queue(copy_id, kind, original_id, organization_id, requested_by, fields, full_sync, attempts)
      values ('${C1}', 'content', '${O1}', '${ORG}', '${AGENT}', '{price}', false, 1);
      alter table properties disable trigger user; update properties set price=130000, bedrooms=6 where id='${O1}'; alter table properties enable trigger user;
      update property_copy_sync_queue set fields='{bedrooms,price}'`);
    await tick();
    expect(await row(C1)).toMatchObject({ price: "130000", bedrooms: 6, comfort: "1" });
    expect(await row(O1)).toMatchObject({ comfort: null });
  });
});

describe("„Resincronizează”", () => {
  const dev = (list: Dev[], development = DEV) => list.find((d) => d.id === development)!;

  it("originalul gol și copia completată: valoarea copiei trece în original și la celelalte copii; previzualizarea o arată înainte", async () => {
    await quietly(`update properties set comfort='1', balcony=true, utilities='{Gaz,Apă}' where id='${C1}'`);
    const before = await everything();
    const check = await resync(false);
    expect(await everything()).toEqual(before);
    expect(dev(check)).toMatchObject({ align: { copies: 1, content: 1 }, unresolved: [], toOriginal: [{ copy: "HB-901", original: "HB-900", fields: ["balcony", "comfort", "utilities"], texts: false }] });
    expect(dev(check, DEV2)).toMatchObject({ align: { copies: 0, content: 0 }, toOriginal: [], unresolved: [] });
    await resync(true);
    expect(await row(O1)).toMatchObject({ comfort: null });
    await tick();
    for (const property of [O1, C1, C2]) expect(await row(property)).toMatchObject({ comfort: "1", balcony: true, utilities: ["Gaz", "Apă"], title: "Apartament" });
    expect((await audits(O1)).map((a) => [a.action, a.new_values["source"], a.new_values["copy_reference"]])).toEqual([["property.updated_from_copy", "development_resync", "HB-901"]]);
    expect(await audits(C1)).toEqual([]);
    expect((await db.query("select * from property_copy_sync_queue")).rows).toEqual([]);
    expect(dev(await resync(false))).toMatchObject({ align: { copies: 0 }, toOriginal: [], unresolved: [] });
  });

  it("copii cu valori diferite: câmpul rămâne neschimbat peste tot și apare ca nerezolvat", async () => {
    await quietly(`update properties set comfort='1' where id='${C1}'; update properties set comfort='2' where id='${C2}'`);
    const before = await everything();
    const check = await resync(false);
    expect(dev(check)).toMatchObject({ align: { copies: 0, content: 0 }, toOriginal: [], unresolved: [{ copy: "HB-901", original: "HB-900", fields: ["comfort"], texts: false, denied: false }] });
    expect(dev(check, DEV2)).toMatchObject({ unresolved: [{ copy: "HB-902", original: "HB-900", fields: ["comfort"] }] });
    await resync(true);
    await tick();
    expect(await everything()).toEqual(before);
  });

  it("aceeași listă în altă ordine nu este o valoare diferită", async () => {
    await quietly(`update properties set utilities='{Gaz,Apă}' where id='${C1}'; update properties set utilities='{Apă,Gaz}' where id='${C2}'`);
    expect(dev(await resync(false))).toMatchObject({ toOriginal: [{ fields: ["utilities"] }], unresolved: [] });
    await resync(true);
    await tick();
    const kept = (await row(O1))["utilities"];
    expect([...(kept as string[])].sort()).toEqual(["Apă", "Gaz"]);
    for (const property of [C1, C2]) expect((await row(property))["utilities"]).toEqual(kept);
  });

  it("ambele completate: câștigă originalul; o valoare completată nu este înlocuită cu una goală", async () => {
    await quietly(`update properties set title='Titlu vechi pe copie', comfort='1', description=null where id='${C1}'`);
    expect(dev(await resync(false))).toMatchObject({ align: { copies: 1, content: 1 }, toOriginal: [{ fields: ["comfort"] }] });
    await resync(true);
    await tick();
    expect(await row(C1)).toMatchObject({ title: "Apartament", description: "Descriere", comfort: "1" });
    expect(await row(O1)).toMatchObject({ title: "Apartament", description: "Descriere", comfort: "1" });
    const sync = (await audits(C1)).find((a) => a.new_values["mode"] === "resync");
    expect(Object.keys(sync!.new_values["fields"] as Row).sort()).toEqual(["description", "title"]);
  });

  it("fără drept pe original: valoarea copiei rămâne, originalul nu se schimbă, iar cazul apare ca nerezolvat", async () => {
    await quietly(`update properties set comfort='1', title='Titlu vechi' where id='${C3}'`);
    const check = await resync(false);
    expect(dev(check)).toMatchObject({ align: { copies: 1, content: 1 }, toOriginal: [], unresolved: [{ copy: "HB-911", original: "HB-910", fields: ["comfort"], denied: true }] });
    await resync(true);
    await tick();
    expect(await row(C3)).toMatchObject({ comfort: "1", title: "Casă" });
    expect(await row(O2)).toMatchObject({ comfort: null, title: "Casă" });
  });

  it("textele per portal: textul aflat numai pe copie trece în original; texte diferite pe copii rămân neatinse", async () => {
    await quietly(`insert into property_portal_texts(organization_id, property_id, portal_key, title) values
      ('${ORG}', '${C1}', 'homezz', 'Numai pe copie'), ('${ORG}', '${C1}', 'olx', 'Varianta A'), ('${ORG}', '${C2}', 'olx', 'Varianta B'), ('${ORG}', '${O1}', 'storia', 'Din original')`);
    const check = await resync(false);
    expect(dev(check)).toMatchObject({ align: { texts: 1 }, toOriginal: [{ copy: "HB-901", original: "HB-900", fields: ["homezz"], texts: true }], unresolved: [{ fields: ["olx"], texts: true, denied: false }] });
    await resync(true);
    await tick();
    expect(await texts(O1)).toMatchObject([{ portal_key: "homezz", title: "Numai pe copie" }, { portal_key: "storia", title: "Din original" }]);
    expect(await texts(C1)).toMatchObject([{ portal_key: "homezz", title: "Numai pe copie" }, { portal_key: "olx", title: "Varianta A" }, { portal_key: "storia", title: "Din original" }]);
    expect(await texts(C2)).toMatchObject([{ portal_key: "homezz", title: "Numai pe copie" }, { portal_key: "olx", title: "Varianta B" }, { portal_key: "storia", title: "Din original" }]);
  });
});

describe("recuperarea", () => {
  it("pune înapoi numai în câmpurile goale, apoi în original, iar a doua rulare nu mai schimbă nimic", async () => {
    // Sincronizarea a golit copia; agentul a completat din nou o parte, cu alte valori.
    await quietly(`update properties set bedrooms=null, description=null where id='${O1}';
      update properties set bedrooms=null, description=null, comfort=null, balcony=false, utilities='{Curent electric}', storia_auto_renew=null where id='${C1}';
      update properties set bedrooms=null, description=null where id='${C2}'`);
    const audit = id(700);
    await db.query(`insert into audit_logs(id, organization_id, action, entity, entity_id, old_values, new_values) values ($1,$2,'property.synced_from_original','property',$3,$4,'{}')`,
      [audit, ORG, C1, JSON.stringify({ bedrooms: 3, comfort: "1", balcony: true, utilities: ["Gaz", "Apă"], storia_auto_renew: false, city: "Alt oraș", reference: "HB-000", description: "" })]);
    const run = () => db.query<{ r: { copy: Row; original: Row } }>("select property_copy_recover_from_audit($1,'HB-901','HB-900') r", [audit]);
    const first = (await run()).rows[0]!.r;
    expect(Object.keys(first.copy).sort()).toEqual(["balcony", "bedrooms", "comfort", "storia_auto_renew"]);
    // Ce a completat agentul între timp rămâne; câmpurile proprii copiei nu se ating.
    expect(await row(C1)).toMatchObject({ bedrooms: 3, comfort: "1", balcony: true, utilities: ["Curent electric"], storia_auto_renew: false, description: null, city: "Florești", reference: "HB-901" });
    // Originalul primește, numai în câmpurile lui goale, ce are acum copia.
    expect(await row(O1)).toMatchObject({ bedrooms: 3, comfort: "1", balcony: true, utilities: ["Curent electric"], storia_auto_renew: false, description: null, title: "Apartament", price: "100000" });
    expect((await audits(C1)).filter((a) => a.action === "property.recovered_after_sync")).toHaveLength(1);
    expect((await audits(O1)).filter((a) => a.action === "property.recovered_after_sync")).toMatchObject([{ new_values: { source: "sv2_recovery", copy_reference: "HB-901", original_reference: "HB-900" } }]);
    const after = await everything();
    expect((await run()).rows[0]!.r).toEqual({ copy: {}, original: {} });
    expect(await everything()).toEqual(after);
  });

  it("referința greșită sau un rând de jurnal de alt fel nu schimbă nimic", async () => {
    const audit = id(701);
    await db.query(`insert into audit_logs(id, organization_id, action, entity, entity_id, old_values) values ($1,$2,'property.synced_from_original','property',$3,'{"comfort":"1"}')`, [audit, ORG, C1]);
    const before = await everything();
    expect((await db.query<{ r: Row }>("select property_copy_recover_from_audit($1,'HB-999','HB-900') r", [audit])).rows[0]!.r).toEqual({ skipped: "copia lipsește" });
    expect((await db.query<{ r: Row }>("select property_copy_recover_from_audit($1,'HB-901','HB-910') r", [audit])).rows[0]!.r).toEqual({ skipped: "originalul lipsește" });
    expect(await everything()).toEqual(before);
  });

  it("migrarea rulează recuperarea numai pentru cele două perechi și apoi șterge funcția", () => {
    const tail = sv2Sql().slice(sv2Sql().indexOf(SV2_RECOVERY_MARK));
    const calls = [...tail.matchAll(/property_copy_recover_from_audit\('([0-9a-f-]+)'::uuid, '(HB-\d+)', '(HB-\d+)'\)/g)].map((m) => [m[2], m[3]]);
    expect(calls).toEqual([["HB-3660", "HB-3636"], ["HB-3661", "HB-3635"]]);
    expect(tail).toContain("DROP FUNCTION public.property_copy_recover_from_audit(uuid, text, text);");
    expect(tail).not.toMatch(/development_resync|UPDATE|DELETE/);
  });
});

describe("durata", () => {
  it("original cu 15 copii: salvarea unei copii durează cât salvarea originalului", async () => {
    await system();
    const values = Array.from({ length: 14 }, (_, i) => `('${id(800 + i)}', '${ORG}', 'HB-8${String(i).padStart(2, "0")}', 'Apartament', 'Descriere', 100000, 2, 'Florești', '${AGENT}', 'active', 'published', '${DEV}', 'primary', '${O1}')`).join(",");
    await quietly(`insert into properties(id, organization_id, reference, title, description, price, bedrooms, city, assigned_to, status, publish_status, development_id, market, cloned_from_property_id) values ${values};
      update properties set cloned_from_property_id='${O1}', development_id='${DEV}' where id='${C3}'`);
    const copies = (await db.query<{ n: number }>("select count(*)::int n from properties where cloned_from_property_id=$1", [O1])).rows[0]!.n;
    expect(copies).toBe(17);
    const timed = async (sql: string, params: unknown[]) => { await as(AGENT); const start = performance.now(); await db.query(sql, params); const ms = performance.now() - start; await system(); return ms; };
    const original = await timed("update properties set bedrooms=3, comfort='1', utilities='{Gaz}' where id=$1", [O1]);
    const copy = await timed("update properties set bedrooms=4, comfort='2', utilities='{Gaz,Apă}' where id=$1", [C1]);
    expect((await db.query<{ n: number }>("select count(*)::int n from properties where bedrooms=4 and comfort='2'")).rows[0]!.n).toBe(18);
    console.info(`SV2 durată, 17 copii: salvarea originalului ${original.toFixed(0)} ms, salvarea unei copii ${copy.toFixed(0)} ms`);
    expect(copy).toBeLessThan(2000);
    expect(copy).toBeLessThan(original * 3 + 200);
  }, 30000);
});
