/**
 * MP4: operațiile telefonului primesc lista completă de portaluri (și cele adăugate din SuperAdmin), ca funcțiile de
 * server ale site-ului. Ruta reală, pornită ca într-un proces nou al serverului: registrul începe gol și îl umple
 * numai pasul comun al cererii (`withRequestPortalCatalog`, chemat de `src/start.ts`). Date inventate, fără rețea.
 */
import { readdirSync, readFileSync } from "node:fs";

import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown>;
const catalog = vi.hoisted(() => ({ dynamic: [] as unknown[], loads: 0 }));
const state = vi.hoisted(() => ({ tables: {} as Record<string, Row[]>, rpc: [] as { name: string; args: Record<string, unknown> }[], superadmin: false }));

function from(table: string) {
  const filters: ((row: Row) => boolean)[] = [];
  let head = false;
  const rows = () => (state.tables[table] ?? []).filter((row) => filters.every((filter) => filter(row)));
  const query: Record<string, unknown> = {
    select: (_columns?: string, options?: { head?: boolean }) => { head = options?.head === true; return query; },
    eq: (column: string, value: unknown) => { filters.push((row) => row[column] === value); return query; },
    neq: (column: string, value: unknown) => { filters.push((row) => row[column] !== value); return query; },
    in: (column: string, values: unknown[]) => { filters.push((row) => values.includes(row[column])); return query; },
    is: (column: string, value: unknown) => { filters.push((row) => (row[column] ?? null) === value); return query; },
    maybeSingle: () => Promise.resolve({ data: rows()[0] ?? null, error: null }),
    single: () => Promise.resolve({ data: rows()[0] ?? null, error: null }),
    then: (resolve: (result: unknown) => unknown) =>
      Promise.resolve(head ? { data: null, count: rows().length, error: null } : { data: rows(), error: null }).then(resolve),
  };
  for (const name of ["not", "or", "gte", "lte", "gt", "lt", "order", "range", "limit"]) query[name] = () => query;
  return query;
}

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: (table: string) => from(table),
    rpc: (name: string, args: Record<string, unknown>) => {
      state.rpc.push({ name, args });
      const jobs = (args?.["_jobs"] ?? []) as { portal_key: string }[];
      return Promise.resolve({ data: name === "start_portal_publish_jobs_detailed" ? { queued: jobs.map((job) => job.portal_key) } : null, error: null });
    },
  },
}));
// Portalurile adăugate din SuperAdmin: citite din baza de date, nu din cod.
vi.mock("@/lib/dynamic-feed-portals.server", () => ({ dynamicRegistryDefinitions: async () => { catalog.loads += 1; return catalog.dynamic; } }));
vi.mock("@/lib/site-feed/mapper", () => ({ isPropertyFeedEligible: (row: Row) => row["status"] === "active" }));
vi.mock("@/lib/mobile-api.server", async (original) => ({ ...(await original<Record<string, unknown>>()), assertMobileOrgActive: async () => undefined, audit: async () => undefined }));
vi.mock("@/lib/mobile-portals.server", () => ({
  loadMobilePortalContext: async () => ({ scheduled: new Set<string>(), busy: new Set<string>(), latestFailed: new Set<string>(), slots: new Map() }),
  loadMobileExtrasState: async () => ({
    facebook: { enabled: false, reason: null, canEdit: false },
    site: { available: false, displayName: "", enabled: false },
    collaboration: { participating: false, enabled: false, commissionPercent: null, defaultCommissionPercent: null, terms: null, offerable: false, imported: false },
    canManage: true,
  }),
  mobileExtraSavers: () => ({}),
}));
vi.mock("@/lib/property-completeness.server", () => ({ loadPropertyCompleteness: async () => ({ message: null }), publishPropertyCheckedCore: async () => undefined }));
vi.mock("@/lib/portals/requirements.server", () => ({ loadRequirementSubjects: async () => new Map() }));
vi.mock("@/lib/portals/housera/listing.server", () => ({ loadHouseraComplexNames: async () => new Map() }));
vi.mock("@/lib/portals/feed-pickup.server", () => ({ loadIndexFeedPickups: async () => ({}) }));
vi.mock("@/lib/review-demo.server", () => ({ reviewDemoRefusal: async () => null }));
vi.mock("@/lib/portals/slots.server", () => ({ ensurePortalSlotAvailable: async () => ({ ok: true }) }));
vi.mock("@/lib/portals/publish-schedule.server", () => ({ cancelActiveSchedules: async () => undefined }));

import { API_CONTRACT } from "@/lib/api-route";
import { PropertyPortals } from "@/lib/api-schemas/mobile";
import { loadPublishedPortals } from "@/lib/mobile-published-portals.server";
import { MOBILE_API_PREFIX, portalCatalogScope } from "@/lib/portal-catalog-scope";
import { withRequestPortalCatalog } from "@/lib/portal-catalog.server";
import { PORTALS, type PortalDefinition } from "@/lib/portals/registry";
import { Route as PortalsRoute } from "@/routes/api/public/mobile/properties.$id.portals";

const ORG = "org-mea";
const USER = "agent-fictiv";
const P1 = "11111111-1111-4111-8111-111111111111";
const PATH = `/api/public/mobile/properties/${P1}/portals`;

/** Portaluri inventate, adăugate din SuperAdmin: fără trimitere directă, anunțurile se preiau singure. */
const dynamic = (id: string, name: string, logo = true): PortalDefinition => ({
  id: id as PortalDefinition["id"], dynamic_feed: true, integration_mode: "api", display_name: name, description: "", logo: name.slice(0, 2).toUpperCase(), status: "available",
  directions: ["habitoo_to_portal"], authentication: ["none"], capabilities: ["feed_pull", "update_listing", "withdraw_listing", "sync"], configuration_schema: { fields: [] },
  ...(logo ? { logo_url: `/api/public/feed/${id}/logo` } : {}),
} as PortalDefinition);
catalog.dynamic = [dynamic("portal-activat", "Portal Activat Fictiv"), dynamic("portal-bifat", "Portal Bifat Fictiv"), dynamic("portal-neactivat", "Portal Neactivat Fictiv"), dynamic("portal-tarziu", "Portal Apărut Târziu Fictiv", false)];

const pub = (portal_key: string, enabled: boolean): Row => ({ property_id: P1, organization_id: ORG, portal_key, enabled, status: enabled ? "pending" : "disabled" });

beforeEach(() => {
  catalog.loads = 0;
  state.rpc = [];
  state.superadmin = false;
  state.tables = {
    profiles: [{ id: USER, organization_id: ORG, full_name: "Agent Fictiv", email: "agent@exemplu.test", phone: "0712345678", avatar_url: null }],
    organizations: [{ id: ORG }],
    properties: [{ id: P1, organization_id: ORG, status: "active", publish_status: "published", deleted_at: null, assigned_to: USER }],
    portal_connections: [
      { organization_id: ORG, portal: "homedirect", status: "connected", activated: true },
      ...["portal-activat", "portal-bifat", "portal-tarziu"].map((portal) => ({ organization_id: ORG, portal, status: "pending", activated: true })),
      { organization_id: ORG, portal: "portal-neactivat", status: "pending", activated: false },
    ],
    portal_api_keys: ["portal-activat", "portal-bifat", "portal-tarziu"].map((portal) => ({ organization_id: ORG, portal, status: "active" })),
    portal_publications: [pub("homedirect", true), pub("portal-bifat", true), pub("portal-tarziu", true)],
    portal_listings: [{ property_id: P1, organization_id: ORG, portal: "homedirect", status: "published", public_url: "https://homedirect.exemplu.test/anunt-1" }],
    partner_api_publications: [{ property_id: P1, organization_id: ORG, portal: "portal-bifat", status: "published", url: "https://portal-bifat.exemplu.test/anunt-1", reasons: [], occurred_at: "2026-12-30T10:00:00+00:00" }],
  };
});

/** Clientul apelantului, ca prin drepturile lui: administratorul agenției inventate. */
const caller = () => ({
  from: (table: string) => from(table),
  rpc: (name: string) => Promise.resolve({ data: name === "is_superadmin" ? state.superadmin : name === "is_org_admin", error: null }),
});

type Operation = { name: string; handler: (ctx: Record<string, unknown>) => Promise<unknown> };
const operation = (name: string): Operation => {
  const handlers = (PortalsRoute as unknown as { options: { server: { handlers: Record<symbol, { operation: Operation }[]> } } }).options.server.handlers;
  const found = handlers[API_CONTRACT]?.find((entry) => entry.operation.name === name)?.operation;
  if (!found) throw new Error(`operația ${name} lipsește`);
  return found;
};
/** O cerere a telefonului, cum o primește serverul: pasul comun al cererii, apoi operația. */
const phone = <T,>(name: string, input: Record<string, unknown>) =>
  withRequestPortalCatalog(PATH, () => operation(name).handler({ input, supabase: caller(), userId: USER, request: new Request(`https://crm.exemplu.test${PATH}`) })) as Promise<T>;
type Screen = ReturnType<typeof PropertyPortals.parse>;
type Published = { results: { portalId: string; name: string; queued: boolean; message: string | null }[] };
const jobs = () => state.rpc.filter((call) => call.name === "start_portal_publish_jobs_detailed").flatMap((call) => call.args["_jobs"] as { portal_key: string; enabled: boolean }[]);

describe("ecranul „Publicare pe portaluri” de pe telefon", () => {
  it("registrul începe gol, ca într-un proces nou: fără pasul comun, portalurile din SuperAdmin lipsesc", async () => {
    expect(PORTALS.some((portal) => portal.id === "portal-activat")).toBe(false);
    const bare = (await operation("getMobilePropertyPortals").handler({ input: { id: P1 }, supabase: caller(), userId: USER, request: new Request(`https://crm.exemplu.test${PATH}`) })) as Screen;
    expect(bare.portals.map((portal) => portal.id)).toEqual(["homedirect"]);
  });

  it("portalul adăugat din SuperAdmin și activat apare cu nume, logo, stare, bifă și link; cel neactivat nu apare", async () => {
    const screen = PropertyPortals.parse(await phone<Screen>("getMobilePropertyPortals", { id: P1 }));
    const byId = new Map(screen.portals.map((portal) => [portal.id, portal]));
    expect([...byId.keys()].sort()).toEqual(["homedirect", "portal-activat", "portal-bifat", "portal-tarziu"]);
    expect(byId.has("portal-neactivat")).toBe(false);

    const free = byId.get("portal-activat")!;
    expect(free).toMatchObject({ name: "Portal Activat Fictiv", selected: false, state: "not_selected", configured: true, lock: null, publicUrl: null });
    // Adresă absolută de pe site, pe care aplicația o încarcă direct.
    expect(free.logos).toHaveLength(1);
    expect(free.logos[0]).toMatch(/^https:\/\/[^/]+\/api\/public\/feed\/portal-activat\/logo$/);

    const ticked = byId.get("portal-bifat")!;
    expect(ticked).toMatchObject({ name: "Portal Bifat Fictiv", selected: true, state: "published", stateTone: "published", lock: null });
    // Fără logo încărcat, aplicația arată inițialele numelui.
    expect(byId.get("portal-tarziu")!.logos).toEqual([]);
    expect(catalog.loads).toBe(1);
  });

  it("ordinea este cea a filei Publicare de pe site", async () => {
    const { sortPublishingPortals } = await import("@/lib/mobile-portals");
    const screen = await phone<Screen>("getMobilePropertyPortals", { id: P1 });
    const site = await withRequestPortalCatalog(PATH, async () =>
      sortPublishingPortals(PORTALS.filter((portal) => ["homedirect", "portal-activat", "portal-bifat", "portal-tarziu"].includes(portal.id)), (portal) => portal.id).map((portal) => portal.id));
    expect(screen.portals.map((portal) => portal.id)).toEqual(site);
  });

  it("apare și în „Publicat pe”, cu numele lui", async () => {
    const names = await withRequestPortalCatalog(`/api/public/mobile/properties/${P1}`, () => loadPublishedPortals(ORG, [P1]));
    // „portal-tarziu” este bifat și anunțul este eligibil în feed; „portal-activat” nu este bifat.
    expect(names.get(P1)).toEqual(["HomeDirect.ro", "Portal Apărut Târziu Fictiv", "Portal Bifat Fictiv"]);
    // Lista pusă de pasul comun este refolosită, fără o a doua citire.
    expect(catalog.loads).toBe(1);
  });
});

describe("„Publică” de pe telefon", () => {
  it("bifarea și debifarea unui portal din SuperAdmin ajung în coadă", async () => {
    const answer = await phone<Published>("publishMobileProperty", {
      id: P1,
      selections: [{ portalId: "homedirect", enabled: true }, { portalId: "portal-activat", enabled: true }, { portalId: "portal-bifat", enabled: false }],
    });
    expect(jobs().map((job) => [job.portal_key, job.enabled])).toEqual([["homedirect", true], ["portal-activat", true], ["portal-bifat", false]]);
    expect(answer.results).toEqual([
      { portalId: "homedirect", name: "HomeDirect.ro", queued: true, message: null },
      { portalId: "portal-activat", name: "Portal Activat Fictiv", queued: true, message: null },
      { portalId: "portal-bifat", name: "Portal Bifat Fictiv", queued: true, message: null },
    ]);
    // Debifarea se salvează în aceeași tranzacție cu retragerea: regula „ultima alegere câștigă”.
    expect(state.rpc[0]?.args["_deselect_now"]).toBe(true);
  });

  it("un portal pe care telefonul nu l-a trimis rămâne neatins: nici bifat, nici debifat, nici retrimis", async () => {
    // O aplicație deschisă dinainte: ecranul ei nu avea „portal-tarziu” (bifat pe site) și nici „portal-activat”.
    await phone<Published>("publishMobileProperty", { id: P1, selections: [{ portalId: "homedirect", enabled: true }, { portalId: "portal-bifat", enabled: true }] });
    expect(jobs().map((job) => job.portal_key)).toEqual(["homedirect", "portal-bifat"]);
  });

  it("un portal neactivat pentru agenție nu ajunge în coadă, chiar dacă telefonul îl trimite", async () => {
    const answer = await phone<Published>("publishMobileProperty", { id: P1, selections: [{ portalId: "portal-neactivat", enabled: true }, { portalId: "portal-inexistent", enabled: true }] });
    expect(jobs()).toEqual([]);
    expect(answer.results).toEqual([]);
  });
});

describe("protecția: nicio operație a telefonului nu rămâne fără lista completă", () => {
  const folder = "src/routes/api/public/mobile";
  const files = readdirSync(folder).filter((name) => name.endsWith(".ts"));
  const urlOf = (file: string) => readFileSync(`${folder}/${file}`, "utf8").match(/createFileRoute\("([^"]+)"\)/)?.[1];

  it("fiecare rută din folderul telefonului primește lista completă, după adresa ei", () => {
    expect(files.length).toBeGreaterThan(100);
    for (const file of files) {
      const url = urlOf(file);
      expect(url, file).toBeDefined();
      expect(url!.startsWith(MOBILE_API_PREFIX), file).toBe(true);
      expect(portalCatalogScope(url!.replace(/\$[A-Za-z]+/g, "11111111-1111-4111-8111-111111111111")), file).toBe("complete");
    }
  });

  it("serverul trece fiecare cerere prin pasul comun, fără o listă proprie de excepții", () => {
    const start = readFileSync("src/start.ts", "utf8");
    expect(start).toContain("withRequestPortalCatalog(new URL(request.url).pathname");
    const middleware = start.slice(start.indexOf("const feedRegistryMiddleware"), start.indexOf("export const startInstance"));
    expect(middleware).not.toMatch(/api\/public|startsWith|dynamicRegistryDefinitions/);
  });

  it("celelalte adrese își păstrează lista: funcțiile site-ului și lucrătorii completă, paginile publice pe cea publică, feedurile niciuna", () => {
    expect(portalCatalogScope("/_serverFn/abc")).toBe("complete");
    expect(portalCatalogScope("/api/public/cron/portal-publish")).toBe("complete");
    expect(portalCatalogScope("/api/public/cron/development-clone")).toBe("complete");
    expect(portalCatalogScope("/api/public/cron/chat-email")).toBe("none");
    expect(portalCatalogScope("/api/public/feed/portal-activat/logo")).toBe("none");
    expect(portalCatalogScope("/api/public/mobile")).toBe("none");
    expect(portalCatalogScope("/lovable/email/preview")).toBe("none");
    expect(portalCatalogScope("/integrari/dealalert")).toBe("public");
    expect(portalCatalogScope("/")).toBe("public");
  });

  it("rezumatul pe portaluri al ansamblului vede aceleași portaluri", async () => {
    const ids = await withRequestPortalCatalog("/api/public/mobile/developments/11111111-1111-4111-8111-111111111111/portals", async () => PORTALS.map((portal) => portal.id));
    expect(ids).toEqual(expect.arrayContaining(["portal-activat", "portal-bifat", "portal-neactivat", "portal-tarziu"]));
  });
});
