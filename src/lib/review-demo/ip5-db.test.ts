import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { REVIEW_DEMO_MESSAGES } from "@/lib/review-demo";
import { DEMO, DEMO_ADMIN, DEMO_AGENT, OTHER, PLATFORM, REAL, REAL_ADMIN, REAL_AGENT, openDemoDb, seedWorld } from "./db-fixture";

// IP5 — agențiile demonstrative colaborează numai între ele, pe migrările reale, într-o bază de probă cu date inventate.
// Nimic real nu este atins: nicio agenție, niciun portal, niciun e-mail.
let db: PGlite;
const as = (uid: string | null) => db.exec(`SELECT set_config('test.uid', '${uid ?? ""}', false)`);
const rows = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows;
const one = async <T = unknown>(sql: string, params: unknown[] = []) => Object.values((await rows<Record<string, T>>(sql, params))[0] ?? {})[0] as T;
const refusal = (run: Promise<unknown>) => run.then(() => "a trecut", (e: { code?: string; message?: string }) => `${e.code}: ${e.message}`);
const refused = (kind: keyof typeof REVIEW_DEMO_MESSAGES) => `42501: ${REVIEW_DEMO_MESSAGES[kind]}`;
const resetAll = (org = DEMO, agent = DEMO_AGENT, actor: string | null = PLATFORM) => one<Record<string, unknown>>("SELECT review_demo_reset_all($1, $2, $3)", [org, agent, actor]);
const partnerOf = (org = DEMO) => one<string>("SELECT id FROM organizations WHERE review_demo_partner_of = $1", [org]);
const propose = (owner: string, requester: string) => db.query("INSERT INTO collaboration_proposals(owner_organization_id, requester_organization_id) VALUES ($1, $2) RETURNING id", [owner, requester]);
const message = (proposal: string, sender: string) => db.query("INSERT INTO collaboration_messages(proposal_id, sender_organization_id, body) VALUES ($1, $2, 'Mesaj inventat')", [proposal, sender]);
/** Starea unei agenții nemarcate și a tot ce nu ține de agențiile demonstrative. */
const outside = async (demoIds: string[]) => JSON.stringify({
  orgs: await rows("SELECT * FROM organizations WHERE NOT (id = ANY ($1)) ORDER BY id", [demoIds]),
  profiles: await rows("SELECT * FROM profiles WHERE organization_id IS NULL OR NOT (organization_id = ANY ($1)) ORDER BY id", [demoIds]),
  properties: await rows("SELECT * FROM properties WHERE NOT (organization_id = ANY ($1)) ORDER BY id", [demoIds]),
  proposals: await rows("SELECT * FROM collaboration_proposals WHERE NOT (owner_organization_id = ANY ($1)) OR NOT (requester_organization_id = ANY ($1)) ORDER BY id", [demoIds]),
  messages: await rows("SELECT m.* FROM collaboration_messages m JOIN collaboration_proposals p ON p.id = m.proposal_id WHERE NOT (p.owner_organization_id = ANY ($1)) OR NOT (p.requester_organization_id = ANY ($1)) ORDER BY m.id", [demoIds]),
  blocks: await rows("SELECT * FROM collaboration_blocks WHERE NOT (blocker_organization_id = ANY ($1)) OR NOT (blocked_organization_id = ANY ($1)) ORDER BY id", [demoIds]),
  roles: await rows("SELECT * FROM user_roles ORDER BY user_id, role"),
});

beforeAll(async () => {
  db = await openDemoDb();
}, 30000);
afterAll(async () => {
  await db.close();
});
beforeEach(async () => {
  await seedWorld(db);
});

describe("IP5 — agenția pereche", () => {
  it("este demonstrativă, fără firmă și CUI, ascunsă de la public și legată de agenția verificatorului", async () => {
    await resetAll();
    expect(await rows("SELECT name, review_demo, review_demo_partner_of, status::text AS status, cui, legal_name, email, phone, collaboration_enabled, public_profile_enabled, public_partner_enabled, public_hidden_by_admin FROM organizations WHERE review_demo_partner_of IS NOT NULL"))
      .toEqual([{ name: "Agenția Model (demo)", review_demo: true, review_demo_partner_of: DEMO, status: "active", cui: null, legal_name: null, email: null, phone: null,
        collaboration_enabled: false, public_profile_enabled: false, public_partner_enabled: false, public_hidden_by_admin: true }]);
  });

  it("are un singur autor tehnic: adresă @example.com, inactiv, fără rol și fără cont de intrare", async () => {
    await resetAll();
    const partner = await partnerOf();
    const people = await rows<{ id: string; full_name: string; email: string; is_active: boolean }>("SELECT id, full_name, email, is_active FROM profiles WHERE organization_id = $1", [partner]);
    expect(people).toHaveLength(1);
    expect(people[0]).toMatchObject({ full_name: "Agent Model (demo)", email: "agent.model@example.com", is_active: false });
    expect(await one("SELECT count(*)::int FROM user_roles WHERE user_id = $1 OR organization_id = $2", [people[0]!.id, partner])).toBe(0);
    // Funcția nu scrie nimic în conturile de intrare: în baza de probă nici nu există un asemenea tabel.
    expect(await one("SELECT count(*)::int FROM information_schema.tables WHERE table_schema = 'auth' AND table_name = 'users'")).toBe(0);
  });

  it("marcajul și legătura de pereche le schimbă numai platforma; o pereche rămâne mereu demonstrativă", async () => {
    await resetAll();
    const partner = await partnerOf();
    await as(DEMO_ADMIN);
    expect(await refusal(db.query("UPDATE organizations SET review_demo_partner_of = NULL WHERE id = $1", [partner]))).toContain("doar de platformă");
    expect(await refusal(db.query("UPDATE organizations SET review_demo_partner_of = $2 WHERE id = $1", [REAL, DEMO]))).toContain("doar de platformă");
    await as(PLATFORM);
    await db.query("UPDATE organizations SET review_demo = false, collaboration_enabled = true, public_hidden_by_admin = false WHERE id = $1", [partner]);
    expect(await rows("SELECT review_demo, collaboration_enabled, public_hidden_by_admin FROM organizations WHERE id = $1", [partner]))
      .toEqual([{ review_demo: true, collaboration_enabled: false, public_hidden_by_admin: true }]);
    await as(null);
  });
});

describe("IP5 — cine cu cine poate colabora", () => {
  it("două agenții demonstrative își pot trimite propuneri și mesaje, în ambele sensuri", async () => {
    await resetAll();
    const partner = await partnerOf();
    const sent = ((await propose(partner, DEMO)).rows[0] as { id: string }).id;
    const received = ((await propose(DEMO, partner)).rows[0] as { id: string }).id;
    for (const [proposal, sender] of [[sent, DEMO], [sent, partner], [received, DEMO], [received, partner]] as const) await message(proposal, sender);
    expect(await one("SELECT count(*)::int FROM collaboration_messages WHERE proposal_id = ANY ($1)", [[sent, received]])).toBe(4);
  });

  it("o agenție demonstrativă nu poate scrie niciunei agenții nemarcate, și invers", async () => {
    await resetAll();
    const partner = await partnerOf();
    for (const demo of [DEMO, partner]) {
      for (const real of [REAL, OTHER]) {
        expect(await refusal(propose(real, demo)), "demo → reală").toBe(refused("collaboration"));
        expect(await refusal(propose(demo, real)), "reală → demo").toBe(refused("collaboration"));
      }
    }
    // O propunere veche, scrisă înainte de marcaj: nici mesaje noi, în niciun sens, nici de la a treia agenție.
    await db.query("UPDATE organizations SET review_demo = false WHERE id = $1", [DEMO]);
    const old = ((await propose(DEMO, REAL)).rows[0] as { id: string }).id;
    await db.query("UPDATE organizations SET review_demo = true WHERE id = $1", [DEMO]);
    expect(await refusal(message(old, DEMO))).toBe(refused("collaboration"));
    expect(await refusal(message(old, REAL))).toBe(refused("collaboration"));
    // Într-o propunere dintre două agenții demonstrative, o agenție nemarcată nu poate scrie.
    const ring = ((await propose(partner, DEMO)).rows[0] as { id: string }).id;
    expect(await refusal(message(ring, REAL))).toBe(refused("collaboration"));
    expect(await one("SELECT count(*)::int FROM collaboration_messages WHERE proposal_id = ANY ($1)", [[old, ring]])).toBe(0);
  });

  it("două agenții nemarcate colaborează exact ca înainte", async () => {
    await resetAll();
    const proposal = ((await propose(REAL, OTHER)).rows[0] as { id: string }).id;
    await message(proposal, OTHER);
    await message(proposal, REAL);
    await db.query("INSERT INTO collaboration_imports(organization_id, source_organization_id) VALUES ($1, $2)", [OTHER, REAL]);
    expect(await one("SELECT count(*)::int FROM collaboration_messages WHERE proposal_id = $1", [proposal])).toBe(2);
  });

  it("importul rămâne oprit pentru agențiile demonstrative, și între ele", async () => {
    await resetAll();
    const partner = await partnerOf();
    const attempt = (org: string, source: string) => refusal(db.query("INSERT INTO collaboration_imports(organization_id, source_organization_id) VALUES ($1, $2)", [org, source]));
    expect(await attempt(DEMO, partner)).toBe(refused("import"));
    expect(await attempt(partner, DEMO)).toBe(refused("import"));
    expect(await attempt(DEMO, REAL)).toBe(refused("collaboration"));
    expect(await attempt(REAL, DEMO)).toBe(refused("collaboration"));
    expect(await refusal(db.query("INSERT INTO neutral_offer_links(organization_id) VALUES ($1)", [partner]))).toBe(refused("collaboration"));
  });

  it("propozițiile bazei de date sunt cele din aplicație", async () => {
    for (const kind of Object.keys(REVIEW_DEMO_MESSAGES) as (keyof typeof REVIEW_DEMO_MESSAGES)[]) {
      expect(await one("SELECT review_demo_message($1)", [kind]), kind).toBe(REVIEW_DEMO_MESSAGES[kind]);
    }
    expect(await rows("SELECT review_demo_ring_allows($1, $2) AS demo_real, review_demo_ring_allows($2, $3) AS real_real, review_demo_ring_allows($1, $1) AS demo_demo", [DEMO, REAL, OTHER]))
      .toEqual([{ demo_real: false, real_real: true, demo_demo: true }]);
  });
});

describe("IP5 — datele din Colaborare ale contului demo", () => {
  it("patru oferte ale agenției pereche, nepublicate, cu câte două fotografii generice din folderul ei", async () => {
    const result = (await resetAll())["collaboration"] as Record<string, unknown>;
    const partner = await partnerOf();
    expect(result).toEqual({ partnerId: partner, offers: 4, proposals: 2, messages: 7, blocksRemoved: 0 });
    const offers = await rows<{ id: string; reference: string; title: string; description: string; status: string; publish_status: string; collaboration: boolean }>(
      "SELECT id, reference, title, description, status, publish_status, collaboration FROM properties WHERE organization_id = $1 ORDER BY reference", [partner]);
    expect(offers.map((o) => o.reference)).toEqual(["DEMO-1", "DEMO-2", "DEMO-3", "DEMO-4"]);
    for (const offer of offers) {
      expect(offer).toMatchObject({ status: "active", publish_status: "unpublished", collaboration: true });
      expect(offer.title).toContain("exemplu");
      expect(offer.description).toContain("Ofertă de exemplu, pentru demonstrație.");
    }
    const photos = await rows<{ property_id: string; url: string; storage_path: string; position: number; is_primary: boolean; is_confidential: boolean; include_in_publish: boolean }>(
      "SELECT property_id, url, storage_path, position, is_primary, is_confidential, include_in_publish FROM property_images WHERE organization_id = $1 ORDER BY url", [partner]);
    expect(photos.map((p) => p.url)).toEqual([1, 2, 3, 4].flatMap((n) => ["a", "b"].map((letter) => `${partner}/demo/oferta-${n}-${letter}.jpg`)));
    for (const photo of photos) expect(photo).toMatchObject({ storage_path: photo.url, is_confidential: false, include_in_publish: true, is_primary: photo.position === 0 });
    for (const offer of offers) expect(photos.filter((p) => p.property_id === offer.id)).toHaveLength(2);
    // Nimic spre portaluri pentru agenția pereche.
    for (const table of ["portal_publications", "portal_publish_jobs", "portal_connections", "portal_listings"]) {
      expect(await one(`SELECT count(*)::int FROM ${table} WHERE organization_id = $1`, [partner]), table).toBe(0);
    }
  });

  it("o propunere trimisă de agentul demo și una primită, cu 4 și 3 mesaje marcate ca exemple", async () => {
    await resetAll();
    const partner = await partnerOf();
    const proposals = await rows<{ id: string; owner_organization_id: string; requester_organization_id: string; requester_user_id: string; client_label: string; status: string; property_org: string; assigned_to: string; n: number }>(
      `SELECT p.id, p.owner_organization_id, p.requester_organization_id, p.requester_user_id, p.client_label, p.status, x.organization_id AS property_org, x.assigned_to,
              (SELECT count(*)::int FROM collaboration_messages m WHERE m.proposal_id = p.id) AS n
         FROM collaboration_proposals p JOIN properties x ON x.id = p.property_id ORDER BY p.created_at`);
    expect(proposals).toHaveLength(2);
    const [sent, received] = proposals as [typeof proposals[0], typeof proposals[0]];
    expect(sent).toMatchObject({ owner_organization_id: partner, requester_organization_id: DEMO, requester_user_id: DEMO_AGENT, client_label: "Ioana Exemplu", status: "accepted", property_org: partner, n: 4 });
    expect(received).toMatchObject({ owner_organization_id: DEMO, requester_organization_id: partner, client_label: "Client Exemplu", status: "pending", property_org: DEMO, assigned_to: DEMO_AGENT, n: 3 });
    const tech = await one<string>("SELECT id FROM profiles WHERE organization_id = $1", [partner]);
    expect(received.requester_user_id).toBe(tech);
    const messages = await rows<{ body: string; sender_id: string; sender_organization_id: string }>("SELECT body, sender_id, sender_organization_id FROM collaboration_messages ORDER BY created_at");
    for (const m of messages) {
      expect(m.body).toContain("(mesaj de exemplu)");
      expect([[DEMO_AGENT, DEMO], [tech, partner]]).toContainEqual([m.sender_id, m.sender_organization_id]);
    }
    // Ambele părți au scris în fiecare propunere.
    for (const p of proposals) {
      expect(await one("SELECT count(DISTINCT sender_organization_id)::int FROM collaboration_messages WHERE proposal_id = $1", [p.id])).toBe(2);
    }
  });

  it("refacerea ridică blocarea dintre cele două agenții, șterge ce a scris verificatorul și readuce aceleași date", async () => {
    const first = await resetAll();
    const partner = await partnerOf();
    const ids = async () => JSON.stringify([
      await rows("SELECT id, status, client_label FROM collaboration_proposals ORDER BY id"),
      await rows("SELECT id, body FROM collaboration_messages ORDER BY id"),
      await rows("SELECT id, title, price FROM properties WHERE organization_id = $1 ORDER BY id", [partner]),
      await rows("SELECT id, url FROM property_images ORDER BY id"),
    ]);
    const before = await ids();
    // Ce poate face verificatorul: scrie, schimbă starea, propune din nou, iar administratorul blochează.
    const sent = await one<string>("SELECT id FROM collaboration_proposals WHERE requester_organization_id = $1", [DEMO]);
    await message(sent, DEMO);
    await db.query("UPDATE collaboration_proposals SET status = 'closed' WHERE id = $1", [sent]);
    await propose(partner, DEMO);
    await db.query("UPDATE properties SET title = 'Schimbat', price = 1 WHERE organization_id = $1 AND reference = 'DEMO-2'", [partner]);
    await db.query("INSERT INTO collaboration_blocks(blocker_organization_id, blocked_organization_id, created_by) VALUES ($1, $2, $3)", [DEMO, partner, DEMO_ADMIN]);
    // O blocare a altor agenții nu are voie să fie atinsă.
    await db.query("INSERT INTO collaboration_blocks(blocker_organization_id, blocked_organization_id, created_by) VALUES ($1, $2, $3)", [REAL, OTHER, REAL_ADMIN]);

    const second = await resetAll();
    expect(second["collaboration"]).toEqual({ ...(first["collaboration"] as object), blocksRemoved: 1 });
    expect(await ids()).toBe(before);
    expect(await rows("SELECT removed_at IS NOT NULL AS lifted, removed_by FROM collaboration_blocks WHERE blocker_organization_id = $1", [DEMO])).toEqual([{ lifted: true, removed_by: PLATFORM }]);
    expect(await rows("SELECT removed_at IS NOT NULL AS lifted FROM collaboration_blocks WHERE blocker_organization_id = $1", [REAL])).toEqual([{ lifted: false }]);
    expect(await one("SELECT count(*)::int FROM organizations WHERE review_demo")).toBe(2);
    expect(await one("SELECT count(*)::int FROM profiles WHERE organization_id = $1", [partner])).toBe(1);
  });

  it("refacerea nu atinge nicio agenție nemarcată și nimic din ce au ele", async () => {
    const mine = ((await propose(REAL, OTHER)).rows[0] as { id: string }).id;
    await message(mine, OTHER);
    await db.query("INSERT INTO collaboration_blocks(blocker_organization_id, blocked_organization_id, created_by) VALUES ($1, $2, $3)", [OTHER, REAL, REAL_ADMIN]);
    const partnerId = await one<string>("SELECT review_demo_id($1, 'partner-org')", [DEMO]);
    const before = await outside([DEMO, partnerId]);
    await resetAll();
    await resetAll();
    expect(await outside([DEMO, partnerId])).toBe(before);
    expect(await partnerOf()).toBe(partnerId);
    for (const table of ["portal_publications", "portal_publish_jobs", "portal_publish_schedules", "portal_connections", "offer_client_deliveries", "chat_messages", "neutral_offer_links", "collaborator_offer_deliveries", "collaboration_imports"]) {
      expect(await one(`SELECT count(*)::int FROM ${table}`), table).toBe(0);
    }
    expect(await one("SELECT count(*)::int FROM active_match_queue")).toBe(0);
  });

  it("se pornește numai de server, numai pentru agenția verificatorului: nu pentru o agenție nemarcată și nu pentru pereche", async () => {
    await resetAll();
    const partner = await partnerOf();
    expect(await refusal(db.query("SELECT review_demo_reset_all($1, $2, $3)", [REAL, REAL_AGENT, PLATFORM]))).toContain("numai pentru o agenție marcată");
    expect(await refusal(db.query("SELECT review_demo_collab_reset($1, $2, $3)", [REAL, REAL_AGENT, PLATFORM]))).toContain("numai pentru o agenție marcată");
    expect(await refusal(db.query("SELECT review_demo_reset_all($1, $2, $3)", [partner, DEMO_AGENT, PLATFORM]))).toContain("nu din agenția ei pereche");
    expect(await refusal(db.query("SELECT review_demo_collab_reset($1, $2, $3)", [partner, DEMO_AGENT, PLATFORM]))).toContain("numai pentru o agenție marcată");
    expect(await refusal(db.query("SELECT review_demo_collab_reset($1, $2, $3)", [DEMO, REAL_AGENT, PLATFORM]))).toContain("nu face parte");
    expect(await rows("SELECT has_function_privilege('authenticated', 'review_demo_reset_all(uuid, uuid, uuid)', 'EXECUTE') AS all_auth, has_function_privilege('anon', 'review_demo_collab_reset(uuid, uuid, uuid)', 'EXECUTE') AS collab_anon, has_function_privilege('service_role', 'review_demo_reset_all(uuid, uuid, uuid)', 'EXECUTE') AS all_service"))
      .toEqual([{ all_auth: false, collab_anon: false, all_service: true }]);
  });
});
