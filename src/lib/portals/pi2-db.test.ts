// PI2 — regulile din baza de date, rulate din migrarea reală pe o bază de test (PGlite): portal ascuns, cerere cu
// acord și CUI, activare numai cu cerere aprobată, respingere cu motiv, fără cereri dublate. Date inventate.
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const ORG = "11111111-1111-4111-8111-111111111111", NO_CUI = "22222222-2222-4222-8222-222222222222", TEST_ORG = "33333333-3333-4333-8333-333333333333";
const ADMIN = "44444444-4444-4444-8444-444444444444";
const CONSENT = "Am cont de agenție pe imox.ro, am cerut verificarea firmei și sunt de acord ca Habitoo să trimită acolo anunțurile pe care le aleg.";
let pg: PGlite;

const one = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => (await pg.query<T>(sql, params)).rows[0] as T;
const all = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => (await pg.query<T>(sql, params)).rows;
const request = (org: string, portal: string, over: { consent?: boolean; status?: string } = {}) =>
  pg.query<{ id: string }>(
    `INSERT INTO portal_activation_requests(organization_id, portal, status, requested_by, consent_text, consent_accepted_at, consent_accepted_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
    [org, portal, over.status ?? "pending", ADMIN, over.consent === false ? null : CONSENT, over.consent === false ? null : "2027-01-01T13:20:00Z", over.consent === false ? null : ADMIN],
  ).then((r) => r.rows[0]!.id);
const activate = (org: string, portal: string) =>
  pg.query(`INSERT INTO portal_connections(organization_id, portal, activated) VALUES ($1, $2, true) ON CONFLICT (organization_id, portal) DO UPDATE SET activated = true`, [org, portal]);
/** Agențiile pe care Partner API le vede la un portal: conexiunile activate (regula din sincronizare). */
const partnerAgencies = async (portal: string) => (await all<{ organization_id: string }>(`SELECT organization_id FROM portal_connections WHERE portal = $1 AND activated`, [portal])).map((r) => r.organization_id);
const visibleTo = async (role: "anon" | "authenticated", superadmin = false) => {
  await pg.exec(`SET test.superadmin = '${superadmin ? "yes" : "no"}'; SET ROLE ${role};`);
  try { return (await all<{ slug: string }>(`SELECT slug FROM dynamic_feed_portals ORDER BY slug`)).map((r) => r.slug); }
  finally { await pg.exec(`RESET ROLE; SET test.superadmin = 'no';`); }
};

beforeAll(async () => {
  pg = new PGlite();
  // Structura de dinainte de PI2, cu politicile și indexul unic existente.
  await pg.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
    CREATE FUNCTION public.is_superadmin() RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT coalesce(current_setting('test.superadmin', true), '') = 'yes' $$;
    CREATE TABLE organizations(id uuid PRIMARY KEY, name text, cui text);
    CREATE TABLE partner_api_test_agencies(organization_id uuid PRIMARY KEY);
    CREATE TABLE dynamic_feed_portals(slug text PRIMARY KEY, display_name text NOT NULL, website text, active boolean NOT NULL DEFAULT true, show_public boolean NOT NULL DEFAULT false, integration_mode text NOT NULL DEFAULT 'feed');
    GRANT SELECT ON dynamic_feed_portals TO anon, authenticated;
    ALTER TABLE dynamic_feed_portals ENABLE ROW LEVEL SECURITY;
    CREATE POLICY dynamic_feed_portals_public ON dynamic_feed_portals FOR SELECT TO anon USING (active AND show_public);
    CREATE POLICY dynamic_feed_portals_members ON dynamic_feed_portals FOR SELECT TO authenticated USING (active OR public.is_superadmin());
    CREATE TABLE portal_activation_requests(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid NOT NULL REFERENCES organizations(id), portal text NOT NULL,
      status text NOT NULL DEFAULT 'pending' CONSTRAINT portal_activation_requests_status_check CHECK (status = ANY (ARRAY['pending'::text, 'approved'::text, 'rejected'::text])),
      requested_at timestamptz NOT NULL DEFAULT now(), requested_by uuid, resolved_at timestamptz, resolved_by uuid, rejection_reason text, note text);
    CREATE UNIQUE INDEX portal_activation_requests_pending_uniq ON portal_activation_requests(organization_id, portal) WHERE status = 'pending';
    CREATE TABLE portal_connections(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid NOT NULL, portal text NOT NULL, activated boolean NOT NULL DEFAULT false, UNIQUE(organization_id, portal));
    INSERT INTO organizations VALUES ('${ORG}', 'Agenția Exemplu', '12345678'), ('${NO_CUI}', 'Agenția Fără CUI', '  '), ('${TEST_ORG}', 'Agenția de test', NULL);
    INSERT INTO partner_api_test_agencies VALUES ('${TEST_ORG}');
    INSERT INTO dynamic_feed_portals(slug, display_name, website, show_public, integration_mode) VALUES
      ('imox', 'imox.ro', 'https://imox.ro', false, 'api'), ('dealalert', 'DealAlert', 'https://dealalert.ro', true, 'api'), ('propertybook-ro', 'PropertyBook.ro', 'https://propertybook.ro', true, 'both');
    INSERT INTO portal_connections(organization_id, portal, activated) VALUES ('${ORG}', 'dealalert', true);
  `);
  await pg.exec(readFileSync("drizzle/migrations/0492_pi2_portal_confirmation.sql", "utf8"));
});
afterAll(async () => { await pg.close(); });

describe("PI2 — migrarea", () => {
  it("numai imox primește modul cu confirmare și devine ascuns; celelalte portaluri rămân neschimbate", async () => {
    const rows = await all<{ slug: string; activation_mode: string; agency_visible: boolean; activation_config: Record<string, unknown>; show_public: boolean; active: boolean }>(
      `SELECT slug, activation_mode, agency_visible, activation_config, show_public, active FROM dynamic_feed_portals ORDER BY slug`);
    expect(rows.map((r) => [r.slug, r.activation_mode, r.agency_visible, r.show_public, r.active])).toEqual([
      ["dealalert", "approval", true, true, true], ["imox", "portal_confirmation", false, false, true], ["propertybook-ro", "approval", true, true, true],
    ]);
    expect(rows.find((r) => r.slug === "dealalert")!.activation_config).toEqual({});
    expect(rows.find((r) => r.slug === "imox")!.activation_config).toMatchObject({ account_url: "https://imox.ro/autentificare?next=/cont/agentie&mesaj=agentie", listing_limit: 60, sector_required: true });
    expect(await partnerAgencies("dealalert")).toEqual([ORG]);
    expect(await partnerAgencies("imox")).toEqual([]);
  });
  it("funcțiile de verificare nu pot fi chemate de vizitatori sau utilizatori", async () => {
    const grants = await all<{ fn: string; anon: boolean; authenticated: boolean; service: boolean }>(
      `SELECT p.proname AS fn, has_function_privilege('anon', p.oid, 'EXECUTE') AS anon, has_function_privilege('authenticated', p.oid, 'EXECUTE') AS authenticated,
              has_function_privilege('service_role', p.oid, 'EXECUTE') AS service
         FROM pg_proc p WHERE p.proname LIKE 'portal_confirmation_%' ORDER BY 1`);
    expect(grants).toEqual([
      { fn: "portal_confirmation_connection_guard", anon: false, authenticated: false, service: true },
      { fn: "portal_confirmation_request_guard", anon: false, authenticated: false, service: true },
    ]);
  });
});

describe("PI2 — portalul ascuns", () => {
  it("agențiile și vizitatorii nu îl pot citi; SuperAdmin da", async () => {
    expect(await visibleTo("authenticated")).toEqual(["dealalert", "propertybook-ro"]);
    expect(await visibleTo("anon")).toEqual(["dealalert", "propertybook-ro"]);
    expect(await visibleTo("authenticated", true)).toEqual(["dealalert", "imox", "propertybook-ro"]);
    // Nici bifat „Afișează public” nu apare pe site cât este ascuns.
    await pg.exec(`UPDATE dynamic_feed_portals SET show_public = true WHERE slug = 'imox'`);
    expect(await visibleTo("anon")).toEqual(["dealalert", "propertybook-ro"]);
    await pg.exec(`UPDATE dynamic_feed_portals SET show_public = false WHERE slug = 'imox'`);
  });
  it("cât este ascuns, nu primește cereri și nu poate fi activat", async () => {
    await expect(request(ORG, "imox")).rejects.toThrow("PORTAL_CONFIRMATION_UNAVAILABLE");
    await expect(activate(ORG, "imox")).rejects.toThrow("PORTAL_CONFIRMATION_REQUIRED");
    expect(await one(`SELECT count(*)::int AS n FROM portal_activation_requests`)).toEqual({ n: 0 });
  });
});

describe("PI2 — după ce SuperAdmin îl face vizibil", () => {
  let first = "";
  beforeAll(async () => { await pg.exec(`UPDATE dynamic_feed_portals SET agency_visible = true WHERE slug = 'imox'`); });

  it("agențiile îl văd, vizitatorii încă nu", async () => {
    expect(await visibleTo("authenticated")).toEqual(["dealalert", "imox", "propertybook-ro"]);
    expect(await visibleTo("anon")).toEqual(["dealalert", "propertybook-ro"]);
  });
  it("cererea fără acord, fără CUI sau direct aprobată este refuzată", async () => {
    await expect(request(ORG, "imox", { consent: false })).rejects.toThrow("PORTAL_CONFIRMATION_CONSENT_REQUIRED");
    await expect(request(NO_CUI, "imox")).rejects.toThrow("PORTAL_CONFIRMATION_CUI_REQUIRED");
    await expect(request(ORG, "imox", { status: "approved" })).rejects.toThrow("PORTAL_CONFIRMATION_PENDING_ONLY");
    expect(await one(`SELECT count(*)::int AS n FROM portal_activation_requests`)).toEqual({ n: 0 });
  });
  it("cererea cu acord păstrează cine a acceptat, când și textul; a doua nu se dublează", async () => {
    first = await request(ORG, "imox");
    expect(await one(`SELECT status, consent_text, consent_accepted_by, consent_accepted_at = '2027-01-01T13:20:00Z'::timestamptz AS at_ok FROM portal_activation_requests WHERE id = $1`, [first]))
      .toEqual({ status: "pending", consent_text: CONSENT, consent_accepted_by: ADMIN, at_ok: true });
    await expect(request(ORG, "imox")).rejects.toThrow(/portal_activation_requests_pending_uniq/);
  });
  it("cât cererea este în așteptare, portalul nu poate fi activat pe nicio cale și agenția lipsește din Partner API", async () => {
    await expect(activate(ORG, "imox")).rejects.toThrow("PORTAL_CONFIRMATION_REQUIRED");
    await pg.query(`INSERT INTO portal_connections(organization_id, portal, activated) VALUES ($1, 'imox', false)`, [ORG]);
    await expect(pg.query(`UPDATE portal_connections SET activated = true WHERE organization_id = $1 AND portal = 'imox'`, [ORG])).rejects.toThrow("PORTAL_CONFIRMATION_REQUIRED");
    expect(await partnerAgencies("imox")).toEqual([]);
  });
  it("respingerea cere motiv; cu motiv trece, iar portalul rămâne neactivat", async () => {
    await expect(pg.query(`UPDATE portal_activation_requests SET status = 'rejected' WHERE id = $1`, [first])).rejects.toThrow("PORTAL_CONFIRMATION_REASON_REQUIRED");
    await expect(pg.query(`UPDATE portal_activation_requests SET status = 'rejected', rejection_reason = '  ' WHERE id = $1`, [first])).rejects.toThrow("PORTAL_CONFIRMATION_REASON_REQUIRED");
    await pg.query(`UPDATE portal_activation_requests SET status = 'rejected', rejection_reason = 'CUI-ul din contul imox.ro nu este același cu cel din Habitoo.' WHERE id = $1`, [first]);
    await expect(activate(ORG, "imox")).rejects.toThrow("PORTAL_CONFIRMATION_REQUIRED");
    expect(await partnerAgencies("imox")).toEqual([]);
  });
  it("cerere din nou, anulare, cerere din nou: mereu cel mult una în așteptare", async () => {
    const second = await request(ORG, "imox");
    await pg.query(`UPDATE portal_activation_requests SET status = 'cancelled' WHERE id = $1`, [second]);
    await expect(activate(ORG, "imox")).rejects.toThrow("PORTAL_CONFIRMATION_REQUIRED");
    const third = await request(ORG, "imox");
    expect(await all(`SELECT status FROM portal_activation_requests WHERE organization_id = $1 AND portal = 'imox' ORDER BY requested_at, status`, [ORG])).toHaveLength(3);
    expect(await one(`SELECT count(*)::int AS n FROM portal_activation_requests WHERE portal = 'imox' AND status = 'pending'`)).toEqual({ n: 1 });
    // Aprobarea: abia acum portalul se poate activa și agenția apare în Partner API.
    await pg.query(`UPDATE portal_activation_requests SET status = 'approved' WHERE id = $1`, [third]);
    await activate(ORG, "imox");
    expect(await partnerAgencies("imox")).toEqual([ORG]);
  });
  it("după dezactivare și închiderea cererii, reactivarea cere o aprobare nouă", async () => {
    await pg.query(`UPDATE portal_connections SET activated = false WHERE organization_id = $1 AND portal = 'imox'`, [ORG]);
    await pg.query(`UPDATE portal_activation_requests SET status = 'cancelled' WHERE organization_id = $1 AND portal = 'imox' AND status = 'approved'`, [ORG]);
    expect(await partnerAgencies("imox")).toEqual([]);
    await expect(activate(ORG, "imox")).rejects.toThrow("PORTAL_CONFIRMATION_REQUIRED");
  });
  it("agenția de test a Partner API nu are nevoie de cerere", async () => {
    await activate(TEST_ORG, "imox");
    expect(await partnerAgencies("imox")).toEqual([TEST_ORG]);
  });
  it("celelalte portaluri: cerere fără acord, respingere fără motiv și activare directă, ca înainte", async () => {
    const id = await request(NO_CUI, "propertybook-ro", { consent: false });
    await pg.query(`UPDATE portal_activation_requests SET status = 'rejected' WHERE id = $1`, [id]);
    await request(NO_CUI, "dealalert", { consent: false, status: "approved" });
    await activate(NO_CUI, "dealalert");
    await activate(NO_CUI, "propertybook-ro");
    await activate(NO_CUI, "storia");
    expect((await partnerAgencies("dealalert")).sort()).toEqual([ORG, NO_CUI]);
  });
});
