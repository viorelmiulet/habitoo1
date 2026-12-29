// CT1 — ștergerea contactelor, pe baza de probă cu migrarea reală: drepturi, ce rămâne după ștergere, contractele
// nefinalizate care o opresc, jurnalul fără date personale și operațiile pentru telefon. Numai date inventate.
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { CONTACT_DELETE_ADMIN_ONLY } from "@/lib/contact-delete";
import { mobileContactDeletionPreview, mobileDeleteContacts } from "@/lib/mobile-contact-delete.server";
import { openCt1Db, type Ct1Db } from "./ct1-db";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const ORG_A = id(900), ORG_B = id(901);
const ADMIN_A = id(10), AGENT_A = id(11), ADMIN_B = id(20), SUPER = id(30);
const ANA = id(60), ION = id(61), MARA = id(62), DAN = id(63), OTHER_AGENCY = id(69);
const P_OWNED = id(50), P_DELETED = id(51), P_UNIT = id(52);
const LEAD_BLANK = id(70), LEAD_OWN = id(71), LEAD_DELETED = id(72);
const K_SIGNED = id(80), K_SENT = id(81), K_DRAFT = id(82), K_CANCELLED = id(83), K_REMOVED = id(84);
const PERSONAL = ["Ana-Maria", "Exemplu", "0700000060", "ana@exemplu.test", "2901011234519", "Firma Anei"];

let db: Ct1Db;
beforeAll(async () => { db = await openCt1Db(); }, 60_000);

type Result = { deleted: string[]; skipped: { id: string; contractId: string; contractTitle: string; contractStatus: string }[]; missing: number };
const remove = async (uid: string, ids: string[], confirm?: number) => {
  const { data, error } = await db.client(uid).rpc("delete_contacts", { _ids: ids, ...(confirm === undefined ? {} : { _confirm_count: confirm }) });
  if (error) throw Object.assign(new Error(error.message), { code: error.code });
  return data as Result;
};
const preview = async (uid: string, ids: string[]) => {
  const { data, error } = await db.client(uid).rpc("contact_delete_preview", { _ids: ids });
  if (error) throw Object.assign(new Error(error.message), { code: error.code });
  return data as Record<string, unknown>[];
};
const contacts = async () => (await db.sql<{ id: string }>("select id from contacts order by id")).map((row) => row.id);
const one = async <T>(text: string, params: unknown[] = []) => (await db.sql<T>(text, params))[0]!;

beforeEach(async () => {
  await db.pg.exec(`truncate public.storia_queue_log, public.storia_development_units, public.offer_client_deliveries, public.whatsapp_messages, public.commissions,
    public.activities, public.contract_parties, public.contracts, public.leads, public.requests, public.properties, public.contact_identities, public.contacts,
    public.audit_logs, public.user_roles, public.profiles, public.organizations cascade;`);
  await db.pg.exec(`
    insert into organizations (id, name) values ('${ORG_A}', 'Agenția Fictivă Nord'), ('${ORG_B}', 'Demo Rezidențial');
    insert into profiles (id, organization_id, full_name) values ('${ADMIN_A}', '${ORG_A}', 'Adina Administrator'), ('${AGENT_A}', '${ORG_A}', 'Andrei Agent'),
      ('${ADMIN_B}', '${ORG_B}', 'Bogdan Altundeva'), ('${SUPER}', '${ORG_A}', 'Sorin Superadmin');
    insert into user_roles (user_id, organization_id, role) values ('${ADMIN_A}', '${ORG_A}', 'agency_admin'), ('${AGENT_A}', '${ORG_A}', 'agent'),
      ('${ADMIN_B}', '${ORG_B}', 'agency_admin'), ('${SUPER}', null, 'superadmin');
    insert into contacts (id, organization_id, first_name, last_name, phone, email, company) values
      ('${ANA}', '${ORG_A}', 'Ana-Maria', 'Exemplu', '0700000060', 'ana@exemplu.test', 'Firma Anei'),
      ('${ION}', '${ORG_A}', 'Ion', 'Fictiv', '0700000061', 'ion@exemplu.test', null),
      ('${MARA}', '${ORG_A}', 'Mara', 'Născocită', '0700000062', 'mara@exemplu.test', null),
      ('${DAN}', '${ORG_A}', 'Dan', 'Imaginar', null, null, null),
      ('${OTHER_AGENCY}', '${ORG_B}', 'Străin', 'Inventat', '0700000069', 'strain@exemplu.test', null);
    insert into contact_identities (contact_id, cnp_enc, full_name) values ('${ANA}', 'enc:2901011234519', 'Ana-Maria Exemplu');
    insert into properties (id, organization_id, title, owner_contact_id, deleted_at, development_id) values
      ('${P_OWNED}', '${ORG_A}', 'Apartament de probă', '${ANA}', null, null),
      ('${P_DELETED}', '${ORG_A}', 'Anunț șters de probă', '${ANA}', now(), null),
      ('${P_UNIT}', '${ORG_A}', 'Unitate de probă în ansamblu', '${ANA}', null, '${id(500)}');
    insert into storia_development_units (id, development_id, property_id) values ('${id(501)}', '${id(500)}', '${P_UNIT}');
    insert into requests (id, organization_id, title, contact_id) values ('${id(75)}', '${ORG_A}', 'Cerere de probă', '${ANA}');
    insert into leads (id, organization_id, contact_id, name, phone, email, deleted_at) values
      ('${LEAD_BLANK}', '${ORG_A}', '${ANA}', '', null, '  ', null),
      ('${LEAD_OWN}', '${ORG_A}', '${ANA}', 'Lead cu nume propriu', '0711111111', 'lead@exemplu.test', null),
      ('${LEAD_DELETED}', '${ORG_A}', '${ANA}', 'Lead șters de probă', null, null, now());
    insert into contracts (id, organization_id, title, status, contact_id, body, deleted_at) values
      ('${K_SIGNED}', '${ORG_A}', 'Contract de comision semnat', 'signed', '${ANA}', 'Între agenție și Ana-Maria Exemplu, CNP 2901011234519.', null),
      ('${K_CANCELLED}', '${ORG_A}', 'Contract anulat', 'cancelled', null, 'text', null),
      ('${K_REMOVED}', '${ORG_A}', 'Ciornă ștearsă', 'draft', null, 'text', now()),
      ('${K_SENT}', '${ORG_A}', 'Fișă de vizionare trimisă', 'pending_signature', null, 'text', null),
      ('${K_DRAFT}', '${ORG_A}', 'Contract de închiriere în lucru', 'draft', '${MARA}', 'text', null);
    insert into contract_parties (id, contract_id, organization_id, role, full_name, email, phone, address, cnp_enc, signed_at, contact_id) values
      ('${id(85)}', '${K_SIGNED}', '${ORG_A}', 'seller', 'Ana-Maria Exemplu', 'ana@exemplu.test', '0700000060', 'Str. Fictivă nr. 1', 'enc:2901011234519', now(), '${ANA}'),
      ('${id(86)}', '${K_CANCELLED}', '${ORG_A}', 'buyer', 'Ana-Maria Exemplu', null, null, null, null, null, '${ANA}'),
      ('${id(87)}', '${K_REMOVED}', '${ORG_A}', 'buyer', 'Ana-Maria Exemplu', null, null, null, null, null, '${ANA}'),
      ('${id(88)}', '${K_SENT}', '${ORG_A}', 'buyer', 'Ion Fictiv', 'ion@exemplu.test', null, null, null, null, '${ION}');
    insert into activities (id, organization_id, title, contact_id) values ('${id(90)}', '${ORG_A}', 'Apel de probă', '${ANA}'), ('${id(91)}', '${ORG_A}', 'Vizionare de probă', '${ANA}');
    insert into commissions (id, organization_id, amount, contact_id) values ('${id(92)}', '${ORG_A}', 1500, '${ANA}');
    insert into whatsapp_messages (id, organization_id, body, contact_id) values ('${id(93)}', '${ORG_A}', 'Mesaj de probă', '${ANA}');`);
  // Trimiterea ofertei este scrisă de agentul ei, ca în aplicație (regula reală nu primește altă scriere).
  await db.pg.transaction(async (tx) => {
    await tx.query("select set_config('test.uid', $1, true)", [AGENT_A]);
    await tx.exec(`insert into offer_client_deliveries (id, organization_id, agent_id, property_id, contact_id, lead_id, channel, recipient, status, sent_at) values
      ('${id(94)}', '${ORG_A}', '${AGENT_A}', '${P_OWNED}', '${ANA}', '${LEAD_OWN}', 'email', 'ana@exemplu.test', 'sent', now());`);
  });
});

describe("Cine poate șterge", () => {
  it("administratorul agenției șterge un contact din agenția lui", async () => {
    expect(await remove(ADMIN_A, [DAN])).toEqual({ deleted: [DAN], skipped: [], missing: 0 });
    expect(await contacts()).not.toContain(DAN);
  });

  it("agentul este refuzat, la ștergere și la citirea legăturilor, și nimic nu se schimbă", async () => {
    await expect(remove(AGENT_A, [DAN])).rejects.toMatchObject({ code: "42501", message: CONTACT_DELETE_ADMIN_ONLY });
    await expect(preview(AGENT_A, [DAN])).rejects.toMatchObject({ code: "42501", message: CONTACT_DELETE_ADMIN_ONLY });
    expect(await contacts()).toContain(DAN);
    expect(await db.sql("select 1 from audit_logs")).toEqual([]);
  });

  it("agentul nu poate șterge nici prin cerere directă către baza de date", async () => {
    await db.as(AGENT_A, "delete from contacts where id = $1", [DAN]);
    expect(await contacts()).toContain(DAN);
  });

  it("altă agenție: contactul nu este găsit, nu este șters și nu i se văd legăturile", async () => {
    expect(await remove(ADMIN_B, [ANA, DAN])).toEqual({ deleted: [], skipped: [], missing: 2 });
    expect(await preview(ADMIN_B, [ANA])).toEqual([]);
    expect(await contacts()).toEqual([ANA, ION, MARA, DAN, OTHER_AGENCY].sort());
    expect(await remove(ADMIN_A, [OTHER_AGENCY])).toEqual({ deleted: [], skipped: [], missing: 1 });
    expect(await contacts()).toContain(OTHER_AGENCY);
  });

  it("superadministratorul fără rol de administrator al agenției este refuzat", async () => {
    await expect(remove(SUPER, [DAN])).rejects.toMatchObject({ code: "42501", message: CONTACT_DELETE_ADMIN_ONLY });
  });

  it("fără utilizator autentificat: refuzat", async () => {
    await expect(db.sql("select public.delete_contacts($1::uuid[], null)", [`{${DAN}}`])).rejects.toThrow("Neautentificat.");
  });
});

describe("Fereastra dinaintea ștergerii", () => {
  it("numără lead-urile, proprietățile, cererile, contractele și activitățile contactului, fără rândurile șterse", async () => {
    expect(await preview(ADMIN_A, [ANA])).toEqual([{ contact_id: ANA, leads: 2, properties: 2, requests: 1, contracts: 2, activities: 2, blocking_contract_id: null, blocking_contract_title: null, blocking_contract_status: null }]);
  });

  it("arată contractul nefinalizat care oprește ștergerea: trimis la semnat sau în ciornă", async () => {
    const rows = await preview(ADMIN_A, [ION, MARA, DAN]);
    const by = (contact: string) => rows.find((row) => row["contact_id"] === contact)!;
    expect(by(ION)).toMatchObject({ contracts: 1, blocking_contract_id: K_SENT, blocking_contract_title: "Fișă de vizionare trimisă", blocking_contract_status: "pending_signature" });
    expect(by(MARA)).toMatchObject({ contracts: 1, blocking_contract_id: K_DRAFT, blocking_contract_status: "draft" });
    expect(by(DAN)).toMatchObject({ leads: 0, properties: 0, requests: 0, contracts: 0, activities: 0, blocking_contract_id: null });
  });

  it("citirea nu șterge și nu scrie nimic", async () => {
    await preview(ADMIN_A, [ANA, ION, MARA, DAN]);
    expect(await contacts()).toHaveLength(5);
    expect(await db.sql("select 1 from audit_logs")).toEqual([]);
  });
});

describe("Ce rămâne după ștergere", () => {
  it("contactul și datele lui de identitate dispar definitiv", async () => {
    expect(await remove(ADMIN_A, [ANA])).toEqual({ deleted: [ANA], skipped: [], missing: 0 });
    expect(await db.sql("select 1 from contacts where id = $1", [ANA])).toEqual([]);
    expect(await db.sql("select 1 from contact_identities where contact_id = $1", [ANA])).toEqual([]);
  });

  it("lead-ul fără nume, telefon și email proprii le primește de la contact; cel cu date proprii le păstrează", async () => {
    await remove(ADMIN_A, [ANA]);
    expect(await one("select contact_id, name, phone, email from leads where id = $1", [LEAD_BLANK])).toEqual({ contact_id: null, name: "Ana-Maria Exemplu", phone: "0700000060", email: "ana@exemplu.test" });
    expect(await one("select contact_id, name, phone, email from leads where id = $1", [LEAD_OWN])).toEqual({ contact_id: null, name: "Lead cu nume propriu", phone: "0711111111", email: "lead@exemplu.test" });
  });

  it("lead-ul fără nume al unui contact fără nume de persoană ia numele firmei", async () => {
    await db.pg.exec(`update contacts set first_name = '', last_name = ' ', company = 'Firma Inventată SRL' where id = '${DAN}';
      insert into leads (id, organization_id, contact_id, name) values ('${id(73)}', '${ORG_A}', '${DAN}', ' ');`);
    await remove(ADMIN_A, [DAN]);
    expect(await one("select name, phone, email, contact_id from leads where id = $1", [id(73)])).toEqual({ name: "Firma Inventată SRL", phone: null, email: null, contact_id: null });
  });

  it("proprietatea, cererea, activitățile, comisionul și mesajul rămân, fără legătura cu contactul", async () => {
    await remove(ADMIN_A, [ANA]);
    expect(await one("select title, owner_contact_id, deleted_at from properties where id = $1", [P_OWNED])).toEqual({ title: "Apartament de probă", owner_contact_id: null, deleted_at: null });
    expect(await one("select title, contact_id from requests where id = $1", [id(75)])).toEqual({ title: "Cerere de probă", contact_id: null });
    expect(await db.sql("select title, contact_id from activities order by title")).toEqual([{ title: "Apel de probă", contact_id: null }, { title: "Vizionare de probă", contact_id: null }]);
    expect(await one("select amount::int as amount, contact_id from commissions")).toEqual({ amount: 1500, contact_id: null });
    expect(await one("select body, contact_id from whatsapp_messages")).toEqual({ body: "Mesaj de probă", contact_id: null });
  });

  it("contractul finalizat își păstrează textul și datele părților exact cum erau", async () => {
    const before = await one("select * from contract_parties where id = $1", [id(85)]);
    await remove(ADMIN_A, [ANA]);
    expect(await one("select title, status, body, contact_id from contracts where id = $1", [K_SIGNED]))
      .toEqual({ title: "Contract de comision semnat", status: "signed", body: "Între agenție și Ana-Maria Exemplu, CNP 2901011234519.", contact_id: null });
    expect(await one("select * from contract_parties where id = $1", [id(85)])).toEqual({ ...(before as object), contact_id: null });
  });

  it("oferta trimisă nu mai blochează ștergerea și își păstrează destinatarul, canalul, lead-ul și agentul", async () => {
    await remove(ADMIN_A, [ANA]);
    expect(await one("select contact_id, recipient, channel, status, lead_id, agent_id, property_id from offer_client_deliveries"))
      .toEqual({ contact_id: null, recipient: "ana@exemplu.test", channel: "email", status: "sent", lead_id: LEAD_OWN, agent_id: AGENT_A, property_id: P_OWNED });
  });

  it("istoricul unei oferte trimise rămâne neschimbabil în rest, și pentru administrator", async () => {
    await expect(db.as(ADMIN_A, "update offer_client_deliveries set contact_id = null")).rejects.toThrow("Acces refuzat");
    await expect(db.as(AGENT_A, "update offer_client_deliveries set recipient = 'altcineva@exemplu.test'")).rejects.toThrow("Destinatarul trimiterii nu se poate schimba");
    // Nici agentul trimiterii nu îi poate goli singur contactul: se întâmplă numai la ștergerea contactului.
    await expect(db.as(AGENT_A, "update offer_client_deliveries set contact_id = null")).rejects.toThrow(/Lead indisponibil|Destinatarul trimiterii nu se poate schimba/);
    expect(await one("select contact_id, recipient from offer_client_deliveries")).toEqual({ contact_id: ANA, recipient: "ana@exemplu.test" });
  });

  it("anunțul și lead-ul șterse (recuperabile) pierd doar legătura; rămân șterse și neschimbate în rest", async () => {
    await remove(ADMIN_A, [ANA]);
    expect(await one("select title, owner_contact_id, deleted_at is not null as deleted from properties where id = $1", [P_DELETED])).toEqual({ title: "Anunț șters de probă", owner_contact_id: null, deleted: true });
    expect(await one("select name, contact_id, deleted_at is not null as deleted from leads where id = $1", [LEAD_DELETED])).toEqual({ name: "Lead șters de probă", contact_id: null, deleted: true });
    // După ștergere, regulile obișnuite sunt din nou în vigoare.
    await expect(db.as(ADMIN_A, "update leads set name = 'altceva' where id = $1", [LEAD_DELETED])).rejects.toThrow("Lead-ul este șters și nu mai poate fi modificat.");
    await expect(db.as(ADMIN_A, "update properties set title = 'altceva' where id = $1", [P_DELETED])).rejects.toThrow("Anunțul este șters și nu mai poate fi modificat.");
  });

  it("golirea proprietarului nu cere nicio actualizare pe Storia pentru unitatea din ansamblu; o modificare obișnuită cere", async () => {
    await remove(ADMIN_A, [ANA]);
    expect(await one("select owner_contact_id from properties where id = $1", [P_UNIT])).toEqual({ owner_contact_id: null });
    expect(await db.sql("select 1 from storia_queue_log")).toEqual([]);
    await db.pg.query("update properties set title = 'Titlu nou de probă' where id = $1", [P_UNIT]);
    expect(await db.sql("select kind from storia_queue_log")).toEqual([{ kind: "unit" }]);
  });

  it("contractele anulate sau șterse nu opresc ștergerea", async () => {
    await db.pg.exec(`delete from contract_parties where id = '${id(85)}'; update contracts set contact_id = null where id = '${K_SIGNED}';`);
    expect((await preview(ADMIN_A, [ANA]))[0]).toMatchObject({ contracts: 1, blocking_contract_id: null });
    expect((await remove(ADMIN_A, [ANA])).deleted).toEqual([ANA]);
    expect(await db.sql("select full_name, contact_id from contract_parties where contract_id in ($1, $2) order by id", [K_CANCELLED, K_REMOVED]))
      .toEqual([{ full_name: "Ana-Maria Exemplu", contact_id: null }, { full_name: "Ana-Maria Exemplu", contact_id: null }]);
  });
});

describe("Contracte nefinalizate", () => {
  it("contactul dintr-un contract trimis la semnat nu se șterge; răspunsul numește contractul", async () => {
    expect(await remove(ADMIN_A, [ION])).toEqual({ deleted: [], skipped: [{ id: ION, contractId: K_SENT, contractTitle: "Fișă de vizionare trimisă", contractStatus: "pending_signature" }], missing: 0 });
    expect(await contacts()).toContain(ION);
    expect(await one("select contact_id from contract_parties where id = $1", [id(88)])).toEqual({ contact_id: ION });
    expect(await db.sql("select 1 from audit_logs")).toEqual([]);
  });

  it("contactul dintr-un contract în ciornă nu se șterge", async () => {
    expect((await remove(ADMIN_A, [MARA])).skipped).toEqual([{ id: MARA, contractId: K_DRAFT, contractTitle: "Contract de închiriere în lucru", contractStatus: "draft" }]);
    expect(await contacts()).toContain(MARA);
  });

  it("într-o selecție, contactele oprite sunt sărite și restul se șterg", async () => {
    const result = await remove(ADMIN_A, [ANA, ION, MARA, DAN]);
    expect(result.deleted.sort()).toEqual([ANA, DAN].sort());
    expect(result.skipped.map((row) => row.id).sort()).toEqual([ION, MARA].sort());
    expect(result.missing).toBe(0);
    expect(await contacts()).toEqual([ION, MARA, OTHER_AGENCY].sort());
  });

  it("după semnarea contractului de către toate părțile, contactul se poate șterge", async () => {
    await db.pg.query("update contracts set status = 'signed' where id = $1", [K_SENT]);
    expect((await remove(ADMIN_A, [ION])).deleted).toEqual([ION]);
    expect(await one("select full_name, email, contact_id from contract_parties where id = $1", [id(88)])).toEqual({ full_name: "Ion Fictiv", email: "ion@exemplu.test", contact_id: null });
  });
});

describe("Mai multe contacte", () => {
  const many = Array.from({ length: 12 }, (_, n) => id(1000 + n));
  beforeEach(async () => {
    await db.pg.exec(many.map((contact, n) => `insert into contacts (id, organization_id, first_name, last_name) values ('${contact}', '${ORG_A}', 'Contact', 'Inventat ${n}');`).join("\n"));
  });

  it("până la 10 contacte se șterg fără număr scris", async () => {
    expect((await remove(ADMIN_A, many.slice(0, 10))).deleted).toHaveLength(10);
  });

  it("peste 10 contacte: fără numărul lor sau cu alt număr, nimic nu se șterge", async () => {
    for (const confirm of [undefined, 11, 13]) {
      await expect(remove(ADMIN_A, many, confirm)).rejects.toMatchObject({ code: "22023", message: "Scrie numărul contactelor alese (12) ca să confirmi ștergerea." });
    }
    expect(await contacts()).toHaveLength(17);
  });

  it("peste 10 contacte, cu numărul lor: se șterg toate; același contact trimis de două ori se numără o dată", async () => {
    const result = await remove(ADMIN_A, [...many, many[0]!], 12);
    expect(result.deleted).toHaveLength(12);
    expect(await contacts()).toHaveLength(5);
  });

  it("o cerere repetată nu șterge nimic în plus și nu dă eroare", async () => {
    await remove(ADMIN_A, [DAN]);
    expect(await remove(ADMIN_A, [DAN])).toEqual({ deleted: [], skipped: [], missing: 1 });
  });

  it("fără niciun contact ales sau cu peste 500: refuzat", async () => {
    await expect(remove(ADMIN_A, [])).rejects.toMatchObject({ code: "22023", message: "Alege cel puțin un contact." });
    const tooMany = Array.from({ length: 501 }, (_, n) => id(5000 + n));
    await expect(remove(ADMIN_A, tooMany, 501)).rejects.toMatchObject({ code: "22023", message: "Se pot șterge cel mult 500 de contacte o dată." });
  });
});

describe("Jurnalul", () => {
  it("reține cine, când și câte legături au fost, fără nicio dată personală a contactului", async () => {
    await remove(ADMIN_A, [ANA, DAN]);
    const rows = await db.sql<{ organization_id: string; actor_id: string; action: string; entity: string; entity_id: string; old_values: unknown; new_values: unknown; created_at: string }>(
      "select organization_id, actor_id, action, entity, entity_id, old_values, new_values, created_at from audit_logs order by entity_id");
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({
      organization_id: ORG_A, actor_id: ADMIN_A, action: "contact.deleted", entity: "contacts", entity_id: ANA, old_values: null,
      new_values: { leads: 2, properties: 2, requests: 1, contracts: 2, activities: 2, commissions: 1, messages: 1, offers: 1, identity: true, batch: 2 },
    });
    expect(rows[1]).toMatchObject({ entity_id: DAN, new_values: { leads: 0, properties: 0, requests: 0, contracts: 0, activities: 0, identity: false, batch: 2 } });
    expect(new Date(rows[0]!.created_at).getTime()).toBeGreaterThan(Date.now() - 60_000);
    const written = JSON.stringify(await db.sql("select * from audit_logs"));
    for (const value of PERSONAL) expect(written, value).not.toContain(value);
  });

  it("fișa unui contact șters: „a fost șters” pentru agenția lui, nu pentru altă agenție și nu pentru un contact care nu a existat", async () => {
    const was = async (uid: string, contact: string) => (await db.client(uid).rpc("contact_was_deleted", { _id: contact })).data;
    expect(await was(AGENT_A, DAN)).toBe(false);
    await remove(ADMIN_A, [DAN]);
    expect(await was(ADMIN_A, DAN)).toBe(true);
    expect(await was(AGENT_A, DAN)).toBe(true);
    expect(await was(ADMIN_B, DAN)).toBe(false);
    expect(await was(ADMIN_A, id(4242))).toBe(false);
  });
});

describe("Operațiile pentru telefon", () => {
  const phone = (uid: string) => db.client(uid) as never;

  it("administratorul vede legăturile și contactele care nu se pot șterge, cu motivul", async () => {
    expect(await mobileContactDeletionPreview(phone(ADMIN_A), [ANA, ION])).toEqual({
      contacts: 2, deletable: 1,
      links: [{ label: "Lead-uri", count: 2 }, { label: "Proprietăți (ca proprietar)", count: 2 }, { label: "Cereri", count: 1 }, { label: "Contracte", count: 3 }, { label: "Activități", count: 2 }],
      blocked: [{ contactId: ION, contractId: K_SENT, reason: "Contactul este parte în contractul „Fișă de vizionare trimisă”, trimis la semnat și nefinalizat. Finalizează sau anulează contractul, apoi șterge contactul." }],
      confirmCount: null, confirmPrompt: null,
    });
  });

  it("administratorul șterge: cele oprite sunt sărite cu motiv, restul se șterg", async () => {
    expect(await mobileDeleteContacts(phone(ADMIN_A), [ANA, ION], undefined)).toEqual({
      deleted: [ANA],
      skipped: [{ contactId: ION, contractId: K_SENT, reason: "Contactul este parte în contractul „Fișă de vizionare trimisă”, trimis la semnat și nefinalizat. Finalizează sau anulează contractul, apoi șterge contactul." }],
      message: "A fost șters 1 contact. 1 contact a fost sărit: este parte într-un contract nefinalizat.",
    });
    expect(await contacts()).not.toContain(ANA);
  });

  it("agentul este refuzat cu 403 și mesajul în clar, la citire și la ștergere", async () => {
    await expect(mobileContactDeletionPreview(phone(AGENT_A), [DAN])).rejects.toMatchObject({ status: 403, message: CONTACT_DELETE_ADMIN_ONLY });
    await expect(mobileDeleteContacts(phone(AGENT_A), [DAN], undefined)).rejects.toMatchObject({ status: 403, message: CONTACT_DELETE_ADMIN_ONLY });
    expect(await contacts()).toContain(DAN);
  });

  it("peste 10 contacte fără numărul lor: 400 cu mesajul în clar", async () => {
    const many = Array.from({ length: 11 }, (_, n) => id(2000 + n));
    await db.pg.exec(many.map((contact) => `insert into contacts (id, organization_id, first_name) values ('${contact}', '${ORG_A}', 'Contact');`).join("\n"));
    expect(await mobileContactDeletionPreview(phone(ADMIN_A), many)).toMatchObject({ contacts: 11, deletable: 11, confirmCount: 11, confirmPrompt: "Scrie numărul contactelor alese (11) ca să confirmi ștergerea." });
    await expect(mobileDeleteContacts(phone(ADMIN_A), many, undefined)).rejects.toMatchObject({ status: 400, message: "Scrie numărul contactelor alese (11) ca să confirmi ștergerea." });
    expect((await mobileDeleteContacts(phone(ADMIN_A), many, 11)).deleted).toHaveLength(11);
  });
});
