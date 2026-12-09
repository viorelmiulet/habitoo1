import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { PROMOTION_CATALOGS, STATIC_PORTALS } from "@/lib/portals/registry";
import { isBuiltinPortal } from "./portal-delete";
import { deletePartnerPortalCore, partnerPortalDeletionSummaryCore, type PortalDeleteDb } from "./portal-delete.server";

const admin = "00000000-0000-4000-8000-000000000001";
const org = "00000000-0000-4000-8000-0000000000a1";
const property = "00000000-0000-4000-8000-0000000000b1";
const SLUG = "test-portal-sa1";
const OTHER = "alt-portal-sa1";

// Minimal copies of the real tables: only the columns the delete function reads or filters on.
const PORTAL_TABLES = ["portal_api_keys", "partner_api_webhook_deliveries", "partner_api_events", "partner_api_idempotency", "partner_api_listing_state", "partner_api_agency_state", "partner_api_agent_state", "partner_api_development_state", "partner_api_publications", "partner_api_statistics", "partner_api_sandbox_data", "partner_api_lead_receipts", "development_portal_publications", "portal_operation_locks", "portal_oauth_states", "portal_listing_versions", "portal_listings", "portal_agent_contacts", "portal_agent_links", "portal_activation_requests", "portal_index_state", "partner_api_request_logs"];
const KEY_TABLES = ["property_portal_texts", "agent_portal_preferences", "portal_slot_allocations", "portal_slot_limits", "portal_operation_logs"];
const JOB_TABLES = ["development_portal_jobs", "portal_publish_schedules", "portal_publish_jobs", "portal_bulk_items", "portal_status_withdraw_items"];

let sql: PGlite;
const count = async (table: string, column: string, slug = SLUG) =>
  Number((await sql.query<{ n: number }>(`SELECT count(*)::int n FROM public.${table} WHERE ${column}=$1`, [slug])).rows[0]!.n);

async function seed(slug: string) {
  await sql.exec(`
    INSERT INTO public.dynamic_feed_portals(slug,display_name,website,logo_path) VALUES('${slug}','Portal de test','https://example.org','${slug}/logo.png');
    INSERT INTO public.portal_index_keys(portal,key_type,status) VALUES('${slug}','api','active'),('${slug}','api','revoked'),('${slug}','index','active');
    INSERT INTO public.partner_api_webhooks(portal) VALUES('${slug}');
    INSERT INTO public.portal_connections(portal,organization_id,activated) VALUES('${slug}','${org}',true);
    INSERT INTO public.portal_publications(portal_key,property_id,enabled) VALUES('${slug}','${property}',true);
    INSERT INTO public.development_portal_selections(portal_key,development_id) VALUES('${slug}',gen_random_uuid());
    INSERT INTO public.agent_development_permissions(user_id,organization_id,allowed_portals) VALUES('${admin}','${org}',ARRAY['${slug}','storia']) ON CONFLICT DO NOTHING;
    INSERT INTO public.leads(source,source_portal) VALUES('Portal de test','${slug}');
    ${[...PORTAL_TABLES].map(t => `INSERT INTO public.${t}(portal) VALUES('${slug}');`).join("")}
    ${[...KEY_TABLES].map(t => `INSERT INTO public.${t}(portal_key) VALUES('${slug}');`).join("")}
    ${JOB_TABLES.map(t => `INSERT INTO public.${t}(portal_key,finished_at) VALUES('${slug}',null),('${slug}',now());`).join("")}
  `);
}

beforeAll(async () => {
  sql = new PGlite();
  await sql.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role; CREATE SCHEMA auth;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT '${admin}'::uuid $$;
    CREATE FUNCTION public.is_superadmin() RETURNS boolean LANGUAGE sql AS $$ SELECT current_setting('test.admin',true)='true' $$;
    CREATE TABLE public.dynamic_feed_portals(slug text PRIMARY KEY,display_name text,website text,logo_path text,active boolean DEFAULT true,show_public boolean DEFAULT false,integration_mode text DEFAULT 'both',created_at timestamptz DEFAULT now());
    CREATE TABLE public.portal_index_keys(portal text,key_type text,status text,revoked_at timestamptz);
    CREATE TABLE public.partner_api_webhooks(portal text REFERENCES public.dynamic_feed_portals(slug));
    CREATE TABLE public.portal_connections(portal text,organization_id uuid,activated boolean);
    CREATE TABLE public.portal_publications(portal_key text,property_id uuid,enabled boolean);
    CREATE TABLE public.development_portal_selections(portal_key text,development_id uuid,enabled boolean DEFAULT true);
    CREATE TABLE public.profiles(id uuid,organization_id uuid);
    CREATE TABLE public.agent_development_permissions(user_id uuid PRIMARY KEY,organization_id uuid,allowed_portals text[]);
    CREATE TABLE public.audit_logs(actor_id uuid,action text,entity text,old_values jsonb,new_values jsonb,created_by uuid);
    CREATE TABLE public.leads(source text,source_portal text);
    ${PORTAL_TABLES.map(t => `CREATE TABLE public.${t}(portal text);`).join("")}
    ${KEY_TABLES.map(t => `CREATE TABLE public.${t}(portal_key text);`).join("")}
    ${JOB_TABLES.map(t => `CREATE TABLE public.${t}(portal_key text,finished_at timestamptz);`).join("")}
    INSERT INTO public.profiles VALUES('${admin}','${org}');
  `);
  await sql.exec(readFileSync("drizzle/migrations/0389_partner_portal_delete.sql", "utf8"));
  await sql.exec(readFileSync("drizzle/migrations/0390_partner_portal_delete_fix.sql", "utf8"));
  // The real trigger: without the delete bypass it needs an editable development and queues portal work.
  await sql.exec("CREATE TRIGGER development_portal_selection_changed AFTER INSERT OR UPDATE OR DELETE ON public.development_portal_selections FOR EACH ROW EXECUTE FUNCTION public.development_portal_selection_changed()");
  await sql.exec("ALTER TABLE public.development_portal_selections DISABLE TRIGGER development_portal_selection_changed");
  await seed(SLUG);
  await seed(OTHER);
  await sql.exec("ALTER TABLE public.development_portal_selections ENABLE TRIGGER development_portal_selection_changed");
}, 60000);
afterAll(async () => { await sql.close(); });

/** The database refuses exactly as in production; the test only relays the call. */
const db: PortalDeleteDb = {
  async rpc(name, args) {
    try {
      const keys = Object.keys(args);
      const result = await sql.query<Record<string, unknown>>(`SELECT public.${name}(${keys.map((_, i) => `$${i + 1}`).join(",")}) AS value`, keys.map(k => args[k]));
      return { data: result.rows[0]!["value"], error: null };
    } catch (error) {
      const failure = error as { code?: string; message?: string };
      return { data: null, error: { code: failure.code, message: failure.message } };
    }
  },
};
const logos = () => ({ list: vi.fn(async () => ({ data: [{ name: "logo.png" }, { name: "vechi.webp" }], error: null })), remove: vi.fn(async () => ({ error: null })) });

describe("ștergerea definitivă a unui portal partener", () => {
  it("portalurile integrate în cod nu pot fi șterse, nici din aplicație, nici din baza de date", async () => {
    await sql.exec("SET test.admin='true'");
    const builtin = [...STATIC_PORTALS, ...PROMOTION_CATALOGS].map(p => p.id);
    expect(builtin).toContain("imospot");
    expect(builtin).toContain("mvaimobiliare");
    for (const id of builtin) {
      expect(isBuiltinPortal(id)).toBe(true);
      expect((await sql.query<{ b: boolean }>("SELECT public.partner_portal_is_builtin($1) b", [id])).rows[0]!.b, id).toBe(true);
    }
    expect(isBuiltinPortal(SLUG)).toBe(false);
    const store = logos(), rpc = vi.fn();
    await expect(deletePartnerPortalCore({ rpc }, store, { slug: "imospot", confirmation: "imospot" })).rejects.toThrow("integrate în cod");
    await expect(partnerPortalDeletionSummaryCore({ rpc }, "vdi")).rejects.toThrow("integrate în cod");
    expect(rpc).not.toHaveBeenCalled();
    await expect(sql.query("SELECT public.delete_partner_portal('mvaimobiliare','mvaimobiliare')")).rejects.toThrow("integrate în cod");
  });

  it("refuză ștergerea fără identificatorul tastat exact", async () => {
    await sql.exec("SET test.admin='true'");
    const store = logos(), rpc = vi.fn();
    for (const confirmation of ["", "test-portal", `${SLUG} `, SLUG.toUpperCase()]) {
      await expect(deletePartnerPortalCore({ rpc }, store, { slug: SLUG, confirmation })).rejects.toThrow("Identificatorul tastat nu corespunde");
      await expect(sql.query("SELECT public.delete_partner_portal($1,$2)", [SLUG, confirmation])).rejects.toThrow("Identificatorul tastat nu corespunde");
    }
    expect(rpc).not.toHaveBeenCalled();
    expect(store.remove).not.toHaveBeenCalled();
    expect(await count("dynamic_feed_portals", "slug")).toBe(1);
    expect(await count("portal_index_keys", "portal")).toBe(3);
  });

  it("refuză un utilizator care nu este SuperAdmin", async () => {
    await sql.exec("SET test.admin='false'");
    const store = logos();
    await expect(deletePartnerPortalCore(db, store, { slug: SLUG, confirmation: SLUG })).rejects.toThrow("Acces refuzat");
    await expect(partnerPortalDeletionSummaryCore(db, SLUG)).rejects.toThrow("Acces refuzat");
    expect(store.remove).not.toHaveBeenCalled();
    expect(await count("dynamic_feed_portals", "slug")).toBe(1);
    expect(await count("portal_connections", "portal")).toBe(1);
    expect(await count("audit_logs", "action", "partner_portal_deleted")).toBe(0);
  });

  it("șterge portalul din index, catalog și selecții, păstrând leadurile și jurnalele", async () => {
    await sql.exec("SET test.admin='true'");
    const expected = { api_keys: 2, index_keys: 1, webhooks: 1, agencies: 1, listings: 1 };
    expect(await partnerPortalDeletionSummaryCore(db, SLUG)).toEqual(expected);
    const store = logos();
    const result = await deletePartnerPortalCore(db, store, { slug: SLUG, confirmation: SLUG });
    expect(result).toEqual({ ok: true, deleted: expected, logo_removed: true });
    expect(store.list).toHaveBeenCalledWith(SLUG);
    expect(store.remove).toHaveBeenCalledWith([`${SLUG}/logo.png`, `${SLUG}/vechi.webp`]);

    // Catalog (dynamic_feed_portals), index (keys, activations, index state) and listing selections are gone.
    expect(await count("dynamic_feed_portals", "slug")).toBe(0);
    for (const table of ["portal_index_keys", "partner_api_webhooks", "portal_connections", ...PORTAL_TABLES.filter(t => t !== "partner_api_request_logs")]) expect(await count(table, "portal"), table).toBe(0);
    for (const table of ["portal_publications", "development_portal_selections", ...KEY_TABLES.filter(t => t !== "portal_operation_logs")]) expect(await count(table, "portal_key"), table).toBe(0);
    // Unfinished work is dropped; finished history stays.
    for (const table of JOB_TABLES) expect(await count(table, "portal_key"), table).toBe(1);
    expect((await sql.query("SELECT allowed_portals FROM public.agent_development_permissions")).rows).toEqual([{ allowed_portals: ["storia"] }]);

    // Leads with their source, the API request journal and the operation log are untouched.
    expect((await sql.query("SELECT source,source_portal FROM public.leads WHERE source_portal=$1", [SLUG])).rows).toEqual([{ source: "Portal de test", source_portal: SLUG }]);
    expect(await count("partner_api_request_logs", "portal")).toBe(1);
    expect(await count("portal_operation_logs", "portal_key")).toBe(1);

    const audit = (await sql.query<{ actor_id: string; entity: string; old_values: { slug: string }; new_values: { deleted: unknown; deleted_at: string } }>("SELECT actor_id,entity,old_values,new_values FROM public.audit_logs WHERE action='partner_portal_deleted'")).rows;
    expect(audit).toHaveLength(1);
    expect(audit[0]!.actor_id).toBe(admin);
    expect(audit[0]!.entity).toBe("dynamic_feed_portals");
    expect(audit[0]!.old_values.slug).toBe(SLUG);
    expect(audit[0]!.new_values.deleted).toEqual(expected);
    expect(audit[0]!.new_values.deleted_at).toBeTruthy();

    // Another portal keeps everything.
    expect(await count("dynamic_feed_portals", "slug", OTHER)).toBe(1);
    expect(await count("portal_index_keys", "portal", OTHER)).toBe(3);
    expect(await count("portal_publications", "portal_key", OTHER)).toBe(1);
    expect(await count("development_portal_selections", "portal_key", OTHER)).toBe(1);
    expect(await count("portal_publish_jobs", "portal_key", OTHER)).toBe(2);
  });

  it("un portal șters a doua oară nu mai există, iar identificatorul poate fi refolosit", async () => {
    await sql.exec("SET test.admin='true'");
    await expect(deletePartnerPortalCore(db, logos(), { slug: SLUG, confirmation: SLUG })).rejects.toThrow("Portalul nu există");
    await sql.exec(`INSERT INTO public.dynamic_feed_portals(slug,display_name,website) VALUES('${SLUG}','Portal nou','https://example.org'); INSERT INTO public.portal_index_keys(portal,key_type,status) VALUES('${SLUG}','index','active')`);
    expect(await partnerPortalDeletionSummaryCore(db, SLUG)).toEqual({ api_keys: 0, index_keys: 1, webhooks: 0, agencies: 0, listings: 0 });
    expect((await sql.query("SELECT display_name FROM public.dynamic_feed_portals WHERE slug=$1", [SLUG])).rows).toEqual([{ display_name: "Portal nou" }]);
  });

  it("portalul rămâne șters chiar dacă logo-ul nu poate fi eliminat din storage", async () => {
    await sql.exec("SET test.admin='true'");
    const store = { list: vi.fn(async () => ({ data: null, error: new Error("storage") })), remove: vi.fn(async () => ({ error: null })) };
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    const result = await deletePartnerPortalCore(db, store, { slug: SLUG, confirmation: SLUG });
    quiet.mockRestore();
    expect(result.logo_removed).toBe(false);
    expect(await count("dynamic_feed_portals", "slug")).toBe(0);
  });
  it("șterge un portal cu selecții de ansambluri fără să creeze joburi", async () => {
    const slug = "ansambluri-portal-sa2";
    await sql.exec("ALTER TABLE public.development_portal_selections DISABLE TRIGGER development_portal_selection_changed");
    await seed(slug);
    await sql.exec(`INSERT INTO public.development_portal_selections(portal_key,development_id) VALUES('${slug}',gen_random_uuid()),('${slug}',gen_random_uuid())`);
    await sql.exec("ALTER TABLE public.development_portal_selections ENABLE TRIGGER development_portal_selection_changed");
    const jobs = async () => (await sql.query<{ portal_key: string; n: number }>("SELECT portal_key,count(*)::int n FROM public.development_portal_jobs GROUP BY 1 ORDER BY 1")).rows;
    const before = await jobs();
    expect(await count("development_portal_selections", "portal_key", slug)).toBe(3);

    await sql.exec("SET test.admin='true'");
    await deletePartnerPortalCore(db, logos(), { slug, confirmation: slug });

    expect(await count("development_portal_selections", "portal_key", slug)).toBe(0);
    // Nothing was queued: the only change is the portal's own unfinished job, which is dropped.
    expect(await jobs()).toEqual(before.map(row => row.portal_key === slug ? { ...row, n: row.n - 1 } : row));
    expect(await count("development_portal_jobs", "portal_key", slug)).toBe(1);
  });

  it("în afara ștergerii unui portal, selecțiile ansamblurilor urmează regula de dinainte", async () => {
    // Same statements as before SA1, except the single bypass line.
    const body = (file: string) => {
      const text = readFileSync(file, "utf8");
      const start = text.indexOf("DECLARE did uuid", text.indexOf("FUNCTION public.development_portal_selection_changed()"));
      return text.slice(start, text.indexOf("RETURN coalesce(NEW,OLD);END", start)).split("\n").map(line => line.trim()).filter(Boolean);
    };
    const current = body("drizzle/migrations/0390_partner_portal_delete_fix.sql");
    const bypass = current.filter(line => line.includes("habitoo.portal_delete"));
    expect(bypass).toEqual(["IF TG_OP='DELETE' AND current_setting('habitoo.portal_delete',true)='on' AND public.is_superadmin() AND NOT public.partner_portal_is_builtin(OLD.portal_key) THEN RETURN OLD; END IF;"]);
    expect(current.filter(line => !bypass.includes(line))).toEqual(body("drizzle/migrations/0346_development_portal_batch.sql"));
    expect(current.join(" ")).not.toContain("xmin");

    // The ordinary rule refuses here because the test user cannot edit the development.
    await sql.exec("CREATE OR REPLACE FUNCTION public.can_access_development(uuid, boolean) RETURNS boolean LANGUAGE sql AS $$ SELECT false $$");
    await sql.exec("ALTER TABLE public.development_portal_selections DISABLE TRIGGER development_portal_selection_changed");
    await sql.exec("INSERT INTO public.development_portal_selections(portal_key,development_id) VALUES('storia',gen_random_uuid())");
    await sql.exec("ALTER TABLE public.development_portal_selections ENABLE TRIGGER development_portal_selection_changed");
    const refused = (key: string) => expect(sql.exec(`DELETE FROM public.development_portal_selections WHERE portal_key='${key}'`)).rejects.toThrow("Nu ai drepturi să editezi acest ansamblu.");
    try {
      await sql.exec("SET test.admin='true'");
      await refused(OTHER); // SuperAdmin, but not inside delete_partner_portal
      await sql.exec("SET habitoo.portal_delete='on'");
      await refused("storia"); // a portal integrated in code never takes the bypass
      await sql.exec("SET test.admin='false'");
      await refused(OTHER); // the setting alone, without SuperAdmin, changes nothing
    } finally {
      await sql.exec("RESET habitoo.portal_delete; SET test.admin='false'");
    }
    expect(await count("development_portal_selections", "portal_key", OTHER)).toBe(1);
    expect(await count("development_portal_selections", "portal_key", "storia")).toBe(1);
  });
});
