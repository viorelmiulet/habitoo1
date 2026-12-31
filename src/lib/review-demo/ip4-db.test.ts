import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { REVIEW_DEMO_MESSAGES } from "@/lib/review-demo";
import { DEMO, DEMO_ADMIN, DEMO_AGENT, OTHER, PLATFORM, REAL, REAL_ADMIN, REAL_AGENT, openDemoDb, seedWorld } from "./db-fixture";

// IP4 — regulile agenției demonstrative, pe migrarea reală, într-o bază de probă cu date inventate.
// Nimic real nu este atins: nicio agenție, niciun portal, niciun e-mail.
let db: PGlite;
const as = (uid: string | null) => db.exec(`SELECT set_config('test.uid', '${uid ?? ""}', false)`);
const rows = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows;
const one = async <T = unknown>(sql: string, params: unknown[] = []) => Object.values((await rows<Record<string, T>>(sql, params))[0] ?? {})[0] as T;
const refusal = (run: Promise<unknown>) => run.then(() => "a trecut", (e: { code?: string; message?: string }) => `${e.code}: ${e.message}`);
const refused = (kind: keyof typeof REVIEW_DEMO_MESSAGES) => `42501: ${REVIEW_DEMO_MESSAGES[kind]}`;
const property = (org: string) => one<string>("SELECT id FROM properties WHERE organization_id = $1 ORDER BY reference LIMIT 1", [org]);
const reset = (org = DEMO, agent = DEMO_AGENT, actor: string | null = PLATFORM) =>
  one<Record<string, unknown>>("SELECT review_demo_reset($1, $2, $3)", [org, agent, actor]);

/** Aceleași scrieri pentru orice agenție: publicare, programare, activare, colaborare, oferte către clienți. */
const attempts = (org: string, partner: string): Record<string, () => Promise<unknown>> => ({
  "bifă nouă pe portal": async () => db.query("INSERT INTO portal_publications(organization_id, property_id, portal_key, enabled) VALUES ($1, $2, 'portal-exemplu', true)", [org, await property(org)]),
  "promovare nouă": async () => db.query("INSERT INTO portal_publications(organization_id, property_id, portal_key, enabled, promoted) VALUES ($1, $2, 'portal-model', false, true)", [org, await property(org)]),
  "programare": async () => db.query("INSERT INTO portal_publish_schedules(organization_id, property_id, portal_key, scheduled_at) VALUES ($1, $2, 'portal-exemplu', now() + interval '1 day')", [org, await property(org)]),
  "activarea unui portal": () => db.query("INSERT INTO portal_connections(organization_id, portal, activated) VALUES ($1, 'portal-exemplu', true)", [org]),
  "activarea unei integrări": () => db.query("INSERT INTO portal_integrations(organization_id, portal_key, enabled) VALUES ($1, 'portal-exemplu', true)", [org]),
  "intrarea în API-ul de partener": () => db.query("INSERT INTO partner_api_agency_state(portal, organization_id, active) VALUES ('portal-exemplu', $1, true)", [org]),
  "cererea de activare": () => db.query("INSERT INTO portal_activation_requests(organization_id, portal) VALUES ($1, 'portal-exemplu')", [org]),
  "cheia de feed": () => db.query("INSERT INTO portal_api_keys(organization_id, portal) VALUES ($1, 'portal-exemplu')", [org]),
  "ansamblul pe portal": async () => {
    const id = await one<string>("INSERT INTO developments(id, organization_id) VALUES (gen_random_uuid(), $1) RETURNING id", [org]);
    await db.query("INSERT INTO development_portal_selections(development_id, portal_key, enabled) VALUES ($1, 'portal-exemplu', true)", [id]);
    return db.query("INSERT INTO development_portal_jobs(organization_id, development_id, portal_key, enabled) VALUES ($1, $2, 'portal-exemplu', true)", [org, id]);
  },
  "propunerea către altă agenție": () => db.query("INSERT INTO collaboration_proposals(owner_organization_id, requester_organization_id) VALUES ($1, $2)", [partner, org]),
  "propunerea primită de la altă agenție": () => db.query("INSERT INTO collaboration_proposals(owner_organization_id, requester_organization_id) VALUES ($1, $2)", [org, partner]),
  "importul unei oferte": () => db.query("INSERT INTO collaboration_imports(organization_id, source_organization_id) VALUES ($1, $2)", [org, partner]),
  "importul ofertei ei de către altă agenție": () => db.query("INSERT INTO collaboration_imports(organization_id, source_organization_id) VALUES ($1, $2)", [partner, org]),
  "linkul pentru colaborator": () => db.query("INSERT INTO neutral_offer_links(organization_id) VALUES ($1)", [org]),
  "oferta trimisă unui colaborator": () => db.query("INSERT INTO collaborator_offer_deliveries(organization_id) VALUES ($1)", [org]),
  "oferta trimisă unui client": () => db.query("INSERT INTO offer_client_deliveries(organization_id, channel) VALUES ($1, 'email')", [org]),
});
const EXPECTED: Record<string, keyof typeof REVIEW_DEMO_MESSAGES> = {
  "bifă nouă pe portal": "publish", "promovare nouă": "publish", "programare": "publish", "ansamblul pe portal": "publish",
  "activarea unui portal": "activation", "activarea unei integrări": "activation", "intrarea în API-ul de partener": "activation",
  "cererea de activare": "activation", "cheia de feed": "activation",
  "propunerea către altă agenție": "collaboration", "propunerea primită de la altă agenție": "collaboration", "importul unei oferte": "collaboration",
  "importul ofertei ei de către altă agenție": "collaboration", "linkul pentru colaborator": "collaboration", "oferta trimisă unui colaborator": "collaboration",
  "oferta trimisă unui client": "message",
};

beforeAll(async () => {
  db = await openDemoDb();
}, 30000);
afterAll(async () => {
  await db.close();
});
beforeEach(async () => {
  await seedWorld(db);
});

describe("IP4 — marcajul agenției demonstrative", () => {
  it("îl schimbă numai platforma, iar agenția marcată iese din Colaborare și nu are profil public", async () => {
    expect(await rows("SELECT collaboration_enabled, collaboration_auto_enabled, public_profile_enabled, public_partner_enabled, public_hidden_by_admin FROM organizations WHERE id = $1", [DEMO]))
      .toEqual([{ collaboration_enabled: false, collaboration_auto_enabled: false, public_profile_enabled: false, public_partner_enabled: false, public_hidden_by_admin: true }]);
    await as(DEMO_ADMIN);
    expect(await refusal(db.query("UPDATE organizations SET review_demo = false WHERE id = $1", [DEMO]))).toBe("42501: Marcajul de agenție demonstrativă poate fi schimbat doar de platformă.");
    await as(REAL_ADMIN);
    expect(await refusal(db.query("UPDATE organizations SET review_demo = true WHERE id = $1", [REAL]))).toBe("42501: Marcajul de agenție demonstrativă poate fi schimbat doar de platformă.");
    // Administratorul agenției demonstrative nu poate reporni colaborarea sau profilul public.
    await as(DEMO_ADMIN);
    await db.query("UPDATE organizations SET collaboration_enabled = true, public_profile_enabled = true, public_hidden_by_admin = false WHERE id = $1", [DEMO]);
    expect(await rows("SELECT collaboration_enabled, public_profile_enabled, public_hidden_by_admin FROM organizations WHERE id = $1", [DEMO]))
      .toEqual([{ collaboration_enabled: false, public_profile_enabled: false, public_hidden_by_admin: true }]);
    await as(PLATFORM);
    await db.query("UPDATE organizations SET review_demo = true WHERE id = $1", [OTHER]);
    expect(await one("SELECT org_is_review_demo($1)", [OTHER])).toBe(true);
  });

  it("o agenție nemarcată își păstrează setările de colaborare și de profil public", async () => {
    await as(REAL_ADMIN);
    await db.query("UPDATE organizations SET name = 'Agenția Exemplu SRL' WHERE id = $1", [REAL]);
    expect(await rows("SELECT review_demo, collaboration_enabled, collaboration_auto_enabled, public_profile_enabled, public_partner_enabled, public_hidden_by_admin FROM organizations WHERE id = $1", [REAL]))
      .toEqual([{ review_demo: false, collaboration_enabled: true, collaboration_auto_enabled: true, public_profile_enabled: true, public_partner_enabled: true, public_hidden_by_admin: false }]);
    expect(await one("SELECT org_is_review_demo($1)", [REAL])).toBe(false);
    expect(await one("SELECT org_is_review_demo(NULL)")).toBe(false);
  });

  it("propozițiile bazei de date sunt cele din aplicație", async () => {
    for (const [kind, text] of Object.entries(REVIEW_DEMO_MESSAGES)) expect(await one("SELECT review_demo_message($1)", [kind])).toBe(text);
  });
});

describe("IP4 — ce nu poate face agenția marcată", () => {
  it("nu publică, nu programează, nu promovează, nu activează portaluri, nu colaborează și nu trimite oferte", async () => {
    const tries = attempts(DEMO, REAL);
    expect(Object.keys(tries).sort()).toEqual(Object.keys(EXPECTED).sort());
    for (const [name, run] of Object.entries(tries)) expect(`${name} → ${await refusal(run())}`).toBe(`${name} → ${refused(EXPECTED[name]!)}`);
    for (const table of ["portal_publications", "portal_publish_schedules", "portal_connections", "portal_integrations", "partner_api_agency_state", "portal_activation_requests", "portal_api_keys",
      "development_portal_selections", "development_portal_jobs", "collaboration_proposals", "collaboration_imports", "neutral_offer_links", "collaborator_offer_deliveries", "offer_client_deliveries"]) {
      expect(`${table}: ${await one(`SELECT count(*)::int FROM ${table}`)}`).toBe(`${table}: 0`);
    }
  });

  it("o bifă veche nu se poate reaprinde sau promova, dar se poate stinge (retragere)", async () => {
    const id = await property(DEMO);
    // Bifa dinaintea marcajului: pusă cât agenția nu era marcată.
    await db.exec(`UPDATE organizations SET review_demo = false WHERE id = '${DEMO}'`);
    await db.query("INSERT INTO portal_publications(organization_id, property_id, portal_key, enabled, status) VALUES ($1, $2, 'portal-exemplu', true, 'synced')", [DEMO, id]);
    await db.exec(`UPDATE organizations SET review_demo = true WHERE id = '${DEMO}'`);
    // Starea ei se poate scrie în continuare, cât rămâne bifată.
    await db.query("UPDATE portal_publications SET status = 'error' WHERE property_id = $1", [id]);
    expect(await refusal(db.query("UPDATE portal_publications SET promoted = true WHERE property_id = $1", [id]))).toBe(refused("publish"));
    await db.query("UPDATE portal_publications SET enabled = false, status = 'disabled' WHERE property_id = $1", [id]);
    expect(await refusal(db.query("UPDATE portal_publications SET enabled = true WHERE property_id = $1", [id]))).toBe(refused("publish"));
    expect(await rows("SELECT enabled, promoted, status FROM portal_publications")).toEqual([{ enabled: false, promoted: null, status: "disabled" }]);
  });

  it("coada de publicare sare rândul ei fără să oprească lucrările altei agenții, iar retragerea ei trece", async () => {
    const [mine, theirs] = [await property(DEMO), await property(REAL)];
    await db.query(`INSERT INTO portal_publish_jobs(organization_id, property_id, portal_key, enabled, operation) VALUES
      ($1, $2, 'portal-exemplu', true, 'apply'), ($3, $4, 'portal-exemplu', true, 'apply'), ($1, $2, 'portal-model', true, 'update'), ($1, $2, 'portal-exemplu', false, 'apply')`, [DEMO, mine, REAL, theirs]);
    expect(await rows("SELECT organization_id, enabled, operation FROM portal_publish_jobs ORDER BY organization_id")).toEqual([
      { organization_id: DEMO, enabled: false, operation: "apply" },
      { organization_id: REAL, enabled: true, operation: "apply" },
    ]);
  });

  it("mesajele noi într-o propunere veche cu altă agenție sunt refuzate în ambele sensuri", async () => {
    await db.exec(`UPDATE organizations SET review_demo = false WHERE id = '${DEMO}'`);
    const old = await one<string>("INSERT INTO collaboration_proposals(owner_organization_id, requester_organization_id) VALUES ($1, $2) RETURNING id", [DEMO, REAL]);
    await db.query("INSERT INTO collaboration_messages(proposal_id, sender_organization_id, body) VALUES ($1, $2, 'Mesaj vechi, inventat')", [old, REAL]);
    await db.exec(`UPDATE organizations SET review_demo = true WHERE id = '${DEMO}'`);
    expect(await refusal(db.query("INSERT INTO collaboration_messages(proposal_id, sender_organization_id, body) VALUES ($1, $2, 'Mesaj nou')", [old, DEMO]))).toBe(refused("collaboration"));
    expect(await refusal(db.query("INSERT INTO collaboration_messages(proposal_id, sender_organization_id, body) VALUES ($1, $2, 'Mesaj nou')", [old, REAL]))).toBe(refused("collaboration"));
    // Istoricul rămâne.
    expect(await one("SELECT count(*)::int FROM collaboration_messages")).toBe(1);
  });

  it("chatul merge cu colegii și cu echipa platformei, nu cu agenți din alte agenții", async () => {
    await as(DEMO_AGENT);
    expect((await rows<{ user_id: string }>("SELECT user_id FROM chat_directory() ORDER BY user_id")).map((row) => row.user_id)).toEqual([DEMO_ADMIN, DEMO_AGENT, PLATFORM].sort());
    expect(await refusal(db.query("SELECT chat_open_conversation($1)", [REAL_AGENT]))).toBe(refused("chat"));
    const own = await one<string>("SELECT chat_open_conversation($1)", [DEMO_ADMIN]);
    await db.query("INSERT INTO chat_messages(conversation_id, sender_id, body) VALUES ($1, $2, 'Salut, coleg inventat')", [own, DEMO_AGENT]);
    expect(await one<string>("SELECT chat_open_conversation($1)", [PLATFORM])).toBeTruthy();
    // Nici celălalt sens: un agent al altei agenții nu îl vede și nu îi poate scrie.
    await as(REAL_AGENT);
    expect((await rows<{ user_id: string }>("SELECT user_id FROM chat_directory()")).map((row) => row.user_id)).not.toContain(DEMO_AGENT);
    expect(await refusal(db.query("SELECT chat_open_conversation($1)", [DEMO_AGENT]))).toBe(refused("chat"));
    // O conversație dinaintea marcajului nu mai primește mesaje.
    await as(null);
    const old = await one<string>("INSERT INTO chat_conversations(user_a, user_b) VALUES ($1, $2) RETURNING id", [DEMO_AGENT, REAL_AGENT]);
    expect(await refusal(db.query("INSERT INTO chat_messages(conversation_id, sender_id, body) VALUES ($1, $2, 'Mesaj')", [old, REAL_AGENT]))).toBe(refused("chat"));
  });
});

describe("IP4 — o agenție nemarcată merge exact ca înainte", () => {
  it("aceleași scrieri trec toate, iar chatul ei cu alte agenții merge", async () => {
    for (const [name, run] of Object.entries(attempts(REAL, OTHER))) expect(`${name} → ${await refusal(run())}`).toBe(`${name} → a trecut`);
    const proposal = await one<string>("SELECT id FROM collaboration_proposals WHERE requester_organization_id = $1", [REAL]);
    await db.query("INSERT INTO collaboration_messages(proposal_id, sender_organization_id, body) VALUES ($1, $2, 'Mesaj inventat')", [proposal, REAL]);
    await db.query("UPDATE portal_publications SET promoted = true, enabled = true WHERE organization_id = $1", [REAL]);
    await db.query("INSERT INTO portal_publish_jobs(organization_id, property_id, portal_key, enabled, operation) VALUES ($1, $2, 'portal-exemplu', true, 'apply')", [REAL, await property(REAL)]);
    expect(await one("SELECT count(*)::int FROM portal_publish_jobs")).toBe(1);
    await db.exec(`INSERT INTO profiles(id, organization_id, full_name) VALUES ('bbbbbbbb-0000-4000-8000-0000000000e9', '${OTHER}', 'Agent Model')`);
    await as(REAL_AGENT);
    const conversation = await one<string>("SELECT chat_open_conversation('bbbbbbbb-0000-4000-8000-0000000000e9')");
    await db.query("INSERT INTO chat_messages(conversation_id, sender_id, body) VALUES ($1, $2, 'Salut')", [conversation, REAL_AGENT]);
    expect((await rows<{ user_id: string }>("SELECT user_id FROM chat_directory()")).map((row) => row.user_id)).toContain("bbbbbbbb-0000-4000-8000-0000000000e9");
  });
});

describe("IP4 — „Refă datele demo”", () => {
  it("refuză o agenție nemarcată, un agent din altă agenție și orice apel care nu vine de la server", async () => {
    expect(await refusal(reset(REAL, REAL_AGENT))).toBe("42501: Datele demo se refac numai pentru o agenție marcată ca demonstrativă.");
    expect(await refusal(reset(DEMO, REAL_AGENT))).toBe("42501: Agentul demo nu face parte din agenția demonstrativă.");
    expect(await one<boolean>("SELECT has_function_privilege('authenticated', 'review_demo_reset(uuid, uuid, uuid)', 'EXECUTE')")).toBe(false);
    expect(await one<boolean>("SELECT has_function_privilege('anon', 'review_demo_reset(uuid, uuid, uuid)', 'EXECUTE')")).toBe(false);
    expect(await one<boolean>("SELECT has_function_privilege('service_role', 'review_demo_reset(uuid, uuid, uuid)', 'EXECUTE')")).toBe(true);
    for (const table of ["contacts", "leads", "requests", "activities", "contracts"]) expect(await one(`SELECT count(*)::int FROM ${table}`)).toBe(0);
  });

  it("scrie datele cerute: 10 anunțuri pe agent, 12 lead-uri în etape diferite, 8 contacte, 5 cereri, 2 contracte", async () => {
    const result = await reset();
    expect(result).toMatchObject({ properties: 10, propertiesMoved: 10, contacts: 8, requests: 5, leads: 12, contracts: 2, cancelledDeletionUsers: [] });
    expect(await one("SELECT count(*)::int FROM properties WHERE organization_id = $1 AND assigned_to = $2", [DEMO, DEMO_AGENT])).toBe(10);
    expect(await one("SELECT count(DISTINCT stage)::int FROM leads")).toBeGreaterThanOrEqual(8);
    expect(await rows("SELECT status, count(*)::int AS n FROM contracts GROUP BY status ORDER BY status")).toEqual([{ status: "draft", n: 1 }, { status: "signed", n: 1 }]);
    // Fiecare cerere se potrivește cu un anunț al agentului: același tip, aceeași tranzacție, prețul în buget.
    expect(await one(`SELECT count(*)::int FROM requests r WHERE EXISTS (SELECT 1 FROM properties p WHERE p.assigned_to = $1 AND p.property_type = r.property_type
      AND p.price BETWEEN r.budget_min AND r.budget_max AND (p.transaction_kind = 'rent') = (r.kind = 'rent') AND p.city = ANY (r.cities))`, [DEMO_AGENT])).toBe(5);
    // Activități și notițe legate de lead-uri.
    expect(await one("SELECT count(*)::int FROM activities WHERE kind = 'note' AND lead_id IS NOT NULL")).toBe(5);
    expect(await one("SELECT count(*)::int FROM activities WHERE kind IN ('call', 'meeting', 'task', 'followup')")).toBe(10);
    expect(await one("SELECT count(*)::int FROM lead_events")).toBeGreaterThanOrEqual(12);
  });

  it("are cel puțin o vizionare în fiecare zi din următoarele 45 de zile", async () => {
    await reset();
    const days = await rows<{ day: string; n: number }>(`SELECT to_char((starts_at AT TIME ZONE 'Europe/Bucharest')::date, 'YYYY-MM-DD') AS day, count(*)::int AS n
      FROM activities WHERE kind = 'viewing' AND status = 'planned' AND assigned_to = $1 GROUP BY 1 ORDER BY 1`, [DEMO_AGENT]);
    const today = await one<string>("SELECT to_char((now() AT TIME ZONE 'Europe/Bucharest')::date, 'YYYY-MM-DD')");
    const last = await one<string>("SELECT to_char((now() AT TIME ZONE 'Europe/Bucharest')::date + 45, 'YYYY-MM-DD')");
    expect(days).toHaveLength(46);
    expect(days[0]!.day).toBe(today);
    expect(days.at(-1)!.day).toBe(last);
    expect(days.every((row) => row.n >= 1)).toBe(true);
    // Fiecare vizionare are lead, anunț și un titlu cu numele persoanei inventate.
    expect(await one("SELECT count(*)::int FROM activities WHERE kind = 'viewing' AND (lead_id IS NULL OR property_id IS NULL OR title !~ '^Vizionare cu ')")).toBe(0);
  });

  it("persoanele se văd inventate: adrese @example.com, telefoane rezervate, fără acte și fără acord de marketing", async () => {
    await reset();
    expect(await one("SELECT count(*)::int FROM contacts WHERE email !~ '@example\\.com$' OR phone !~ '^\\+1 202 555 01[0-9]{2}$' OR gdpr_consent OR NOT ('exemplu' = ANY (tags))")).toBe(0);
    expect(await one("SELECT count(*)::int FROM leads WHERE email !~ '@example\\.com$' OR phone !~ '^\\+1 202 555 01[0-9]{2}$' OR notes !~ '^Exemplu: '")).toBe(0);
    expect((await rows<{ last_name: string }>("SELECT last_name FROM contacts ORDER BY last_name")).map((row) => row.last_name))
      .toEqual(["Demonstrativ", "Exemplu", "Fictiv", "Model", "Mostră", "Probă", "Specimen", "Test"]);
    // Contractele: mențiunea „Exemplu”, fără CNP, fără acte și fără nicio adresă de e-mail la care ar putea pleca ceva.
    expect(await one("SELECT count(*)::int FROM contracts WHERE title !~ '^Exemplu — ' OR body !~ 'exemplu' OR body ~ '[0-9]{13}' OR (data->>'reviewDemo') <> 'true'")).toBe(0);
    expect(await one("SELECT count(*)::int FROM contract_parties WHERE cnp_enc IS NOT NULL OR id_series_enc IS NOT NULL OR id_number_enc IS NOT NULL OR email IS NOT NULL OR full_name !~ '\\(exemplu\\)$'")).toBe(0);
    expect(await rows("SELECT c.status, count(p.signed_at)::int AS signed, count(p.signature_path)::int AS images FROM contracts c JOIN contract_parties p ON p.contract_id = c.id GROUP BY c.status ORDER BY c.status"))
      .toEqual([{ status: "draft", signed: 0, images: 0 }, { status: "signed", signed: 2, images: 2 }]);
  });

  it("nu lasă nicio alertă de potrivire în așteptare și nu scrie nimic spre portaluri", async () => {
    await reset();
    expect(await one("SELECT count(*)::int FROM active_match_queue")).toBe(0);
    for (const table of ["portal_publications", "portal_publish_jobs", "portal_publish_schedules", "portal_connections", "collaboration_proposals", "offer_client_deliveries", "chat_messages"]) {
      expect(`${table}: ${await one(`SELECT count(*)::int FROM ${table}`)}`).toBe(`${table}: 0`);
    }
  });

  it("alege numai anunțuri fără nicio legătură cu un portal și nepublicate", async () => {
    const all = (await rows<{ id: string }>("SELECT id FROM properties WHERE organization_id = $1 ORDER BY reference", [DEMO])).map((row) => row.id);
    await db.exec(`UPDATE organizations SET review_demo = false WHERE id = '${DEMO}'`);
    await db.query("INSERT INTO portal_publications(organization_id, property_id, portal_key, enabled) VALUES ($1, $2, 'portal-exemplu', false)", [DEMO, all[0]]);
    await db.query("INSERT INTO portal_listings(organization_id, property_id, portal) VALUES ($1, $2, 'portal-exemplu')", [DEMO, all[1]]);
    await db.query("UPDATE properties SET publish_status = 'published' WHERE id = $1", [all[2]]);
    await db.query("UPDATE properties SET deleted_at = now() WHERE id = $1", [all[3]]);
    await db.exec(`UPDATE organizations SET review_demo = true WHERE id = '${DEMO}'`);
    expect(await reset()).toMatchObject({ properties: 10, propertiesMoved: 10 });
    expect(await one("SELECT count(*)::int FROM properties WHERE assigned_to = $1 AND id = ANY ($2)", [DEMO_AGENT, all.slice(0, 4)])).toBe(0);
  });

  it("a doua refacere readuce aceleași date, fără dubluri, și repară ce a fost schimbat între timp", async () => {
    await reset();
    await db.query("UPDATE leads SET stage = 'lost', name = 'Schimbat' WHERE organization_id = $1", [DEMO]);
    await db.query("DELETE FROM activities WHERE kind = 'viewing' AND organization_id = $1", [DEMO]);
    await db.query("UPDATE contracts SET status = 'cancelled' WHERE organization_id = $1", [DEMO]);
    // Ce a adăugat altcineva între timp în agenția demonstrativă rămâne.
    await db.query("INSERT INTO leads(organization_id, name, assigned_to) VALUES ($1, 'Lead adăugat de mână', $2)", [DEMO, DEMO_ADMIN]);
    const second = await reset();
    expect(second).toMatchObject({ properties: 10, propertiesMoved: 0, contacts: 8, requests: 5, leads: 12, contracts: 2 });
    expect(await one("SELECT count(*)::int FROM leads WHERE organization_id = $1", [DEMO])).toBe(13);
    expect(await one("SELECT count(*)::int FROM leads WHERE name = 'Schimbat'")).toBe(0);
    expect(await one("SELECT count(*)::int FROM leads WHERE name = 'Lead adăugat de mână'")).toBe(1);
    expect(await one("SELECT count(*)::int FROM contacts")).toBe(8);
    expect(await one("SELECT count(*)::int FROM contracts")).toBe(2);
    expect(await one("SELECT count(*)::int FROM contract_parties")).toBe(4);
    expect(await one("SELECT count(*)::int FROM activities WHERE kind = 'viewing' AND status = 'planned'")).toBe(second["viewings"]);
    expect(await one("SELECT count(*)::int FROM audit_logs WHERE action = 'review_demo.reset' AND organization_id = $1 AND actor_id = $2", [DEMO, PLATFORM])).toBe(2);
  });

  it("nu atinge nicio altă agenție", async () => {
    // Altă agenție are propriile date, cu aceleași feluri de rânduri, și o cerere de ștergere a contului.
    await db.query("INSERT INTO contacts(organization_id, first_name, last_name, email) VALUES ($1, 'Client', 'Inventat', 'client.inventat@example.com')", [REAL]);
    await db.query("INSERT INTO leads(organization_id, name, stage, assigned_to) VALUES ($1, 'Lead inventat al altei agenții', 'offer', $2)", [REAL, REAL_AGENT]);
    await db.query("INSERT INTO requests(organization_id, title, status) VALUES ($1, 'Cerere inventată', 'active')", [REAL]);
    await db.query("INSERT INTO activities(organization_id, kind, title) VALUES ($1, 'viewing', 'Vizionare inventată')", [REAL]);
    await db.query("INSERT INTO contracts(organization_id, kind, title, status) VALUES ($1, 'rent_agreement', 'Contract inventat', 'draft')", [REAL]);
    await db.query("INSERT INTO account_deletion_requests(user_id, organization_id, kind, status) VALUES ($1, $2, 'agent', 'pending')", [REAL_AGENT, REAL]);
    await db.query("UPDATE profiles SET is_active = false WHERE id = $1", [REAL_AGENT]);
    const snapshot = async () => JSON.stringify({
      organizations: await rows("SELECT * FROM organizations WHERE id <> $1 ORDER BY id", [DEMO]),
      profiles: await rows("SELECT id, organization_id, is_active FROM profiles WHERE organization_id IS DISTINCT FROM $1 ORDER BY id", [DEMO]),
      properties: await rows("SELECT * FROM properties WHERE organization_id <> $1 ORDER BY reference", [DEMO]),
      contacts: await rows("SELECT * FROM contacts WHERE organization_id <> $1 ORDER BY id", [DEMO]),
      leads: await rows("SELECT * FROM leads WHERE organization_id <> $1 ORDER BY id", [DEMO]),
      requests: await rows("SELECT * FROM requests WHERE organization_id <> $1 ORDER BY id", [DEMO]),
      queue: await rows("SELECT organization_id, request_id FROM active_match_queue WHERE organization_id <> $1 ORDER BY request_id", [DEMO]),
      activities: await rows("SELECT * FROM activities WHERE organization_id <> $1 ORDER BY id", [DEMO]),
      contracts: await rows("SELECT * FROM contracts WHERE organization_id <> $1 ORDER BY id", [DEMO]),
      deletions: await rows("SELECT * FROM account_deletion_requests WHERE organization_id <> $1 ORDER BY id", [DEMO]),
      audit: await rows("SELECT * FROM audit_logs WHERE organization_id IS DISTINCT FROM $1", [DEMO]),
    });
    const before = await snapshot();
    await reset();
    await reset();
    expect(await snapshot()).toBe(before);
    // Rândul pus în așteptare de cererea celeilalte agenții a rămas.
    expect(await one("SELECT count(*)::int FROM active_match_queue WHERE organization_id = $1", [REAL])).toBe(1);
  });

  it("anulează cererea de ștergere a contului din agenția demonstrativă și redeschide contul", async () => {
    await db.query("INSERT INTO account_deletion_requests(user_id, organization_id, kind, status) VALUES ($1, $2, 'agent', 'pending')", [DEMO_AGENT, DEMO]);
    await db.query("UPDATE profiles SET is_active = false WHERE id = $1", [DEMO_AGENT]);
    const result = await reset();
    expect(result["cancelledDeletionUsers"]).toEqual([DEMO_AGENT]);
    expect(await rows("SELECT status, cancelled_by, cancel_note FROM account_deletion_requests WHERE organization_id = $1", [DEMO]))
      .toEqual([{ status: "cancelled", cancelled_by: PLATFORM, cancel_note: "Refă datele demo" }]);
    expect(await one("SELECT is_active FROM profiles WHERE id = $1", [DEMO_AGENT])).toBe(true);
    // O ștergere deja începută nu este întoarsă.
    await db.query("INSERT INTO account_deletion_requests(user_id, organization_id, kind, status) VALUES ($1, $2, 'agent', 'executing')", [DEMO_ADMIN, DEMO]);
    expect((await reset())["cancelledDeletionUsers"]).toEqual([]);
    expect(await one("SELECT status FROM account_deletion_requests WHERE user_id = $1", [DEMO_ADMIN])).toBe("executing");
  });
});
