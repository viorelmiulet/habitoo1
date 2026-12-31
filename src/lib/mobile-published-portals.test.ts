/**
 * MP1: fișa și lista de pe telefon arată portalurile pe care anunțul este publicat cu regula site-ului
 * (`computeOrgPortalStates` → `portalStateBucket`), nu cu `status = 'synced'`. Date inventate, fără rețea.
 */
import { readFileSync } from "node:fs";

import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown>;
const catalog = vi.hoisted(() => ({ dynamic: [] as unknown[] }));
const state = vi.hoisted(() => ({ tables: {} as Record<string, Row[]>, reads: [] as string[], org: "org-mea" }));

function from(table: string) {
  const filters: ((row: Row) => boolean)[] = [];
  state.reads.push(table);
  const rows = () => (state.tables[table] ?? []).filter((row) => filters.every((filter) => filter(row)));
  const query = {
    select: () => query,
    eq: (column: string, value: unknown) => { filters.push((row) => row[column] === value); return query; },
    neq: (column: string, value: unknown) => { filters.push((row) => row[column] !== value); return query; },
    in: (column: string, values: unknown[]) => { filters.push((row) => values.includes(row[column])); return query; },
    is: (column: string, value: unknown) => { filters.push((row) => (row[column] ?? null) === value); return query; },
    or: () => query,
    lte: () => query,
    order: () => query,
    range: () => query,
    limit: () => query,
    maybeSingle: () => Promise.resolve({ data: rows()[0] ?? null, error: null }),
    then: (resolve: (result: unknown) => unknown) => Promise.resolve({ data: rows(), error: null }).then(resolve),
  };
  return query;
}

vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { from: (table: string) => from(table) } }));
// Operațiile telefonului nu primesc lista portalurilor adăugate din SuperAdmin de la `src/start.ts`: o încarcă singure.
vi.mock("@/lib/dynamic-feed-portals.server", () => ({ dynamicRegistryDefinitions: async () => catalog.dynamic }));
vi.mock("@/lib/site-feed/mapper", () => ({ isPropertyFeedEligible: (row: Row) => row["status"] === "active" }));

import { API_CONTRACT } from "@/lib/api-route";
import { withFeedDefinitions } from "@/lib/feed-registry-scope.server";
import { publishedPortalNames } from "@/lib/mobile-published-portals";
import { loadPublishedPortals } from "@/lib/mobile-published-portals.server";
import { computeOrgPortalStates } from "@/lib/portals.functions";
import { portalStateBucket } from "@/lib/portals/portal-state";
import type { PortalDefinition } from "@/lib/portals/registry";
import { Route as ListRoute } from "@/routes/api/public/mobile/properties";
import { Route as DetailRoute } from "@/routes/api/public/mobile/properties.$id";

const ORG = "org-mea";
const P1 = "11111111-1111-4111-8111-111111111111";
const P2 = "22222222-2222-4222-8222-222222222222";
const P3 = "33333333-3333-4333-8333-333333333333";
const FOREIGN = "44444444-4444-4444-8444-444444444444";

/** Portaluri Partner API inventate, ca DealAlert: fără trimitere directă, starea vine din răspunsul portalului. */
const api = (id: string, name: string): PortalDefinition => ({
  id: id as PortalDefinition["id"], dynamic_feed: true, integration_mode: "api", display_name: name, description: "", logo: "X", status: "available",
  directions: ["habitoo_to_portal"], authentication: ["query_parameter"], capabilities: ["feed_pull"], configuration_schema: { fields: [] },
} as PortalDefinition);
const DYNAMIC = [api("api-publicat", "Portal API Fictiv"), api("api-respins", "Portal Respins Fictiv"), api("api-verificare", "Portal În Verificare Fictiv")];
catalog.dynamic = DYNAMIC;

const property = (id: string, organization_id: string, over: Row = {}): Row => ({
  id, organization_id, title: `Apartament fictiv ${id.slice(0, 2)}`, description: "", district: null, city: "Orașul Fictiv", address: null, street: null, street_number: null,
  transaction_kind: "sale", price: 100000, currency: "EUR", rooms: 2, usable_surface: 50, surface: 55, status: "active", publish_status: "published", deleted_at: null,
  reference: `HB-TEST-${id.slice(0, 2)}`, floor: 1, floor_label: null, building_floors: 4, build_year: 2020, owner_contact_id: null, ...over,
});
const pub = (property_id: string, portal_key: string, enabled: boolean, status: string, organization_id = ORG): Row => ({ property_id, organization_id, portal_key, enabled, status });
const listing = (property_id: string, portal: string, status: string): Row => ({ property_id, organization_id: ORG, portal, status });

beforeEach(() => {
  state.reads = [];
  state.org = ORG;
  state.tables = {
    properties: [property(P1, ORG), property(P2, ORG), property(P3, ORG, { status: "sold" }), property(FOREIGN, "alta-agentie")],
    portal_connections: [
      ...["homedirect", "romimo", "storia", "zonata", "housera", "imo24"].map((portal) => ({ organization_id: ORG, portal, status: "connected", activated: true })),
      ...["imove", "api-publicat", "api-respins", "api-verificare"].map((portal) => ({ organization_id: ORG, portal, status: "pending", activated: true })),
    ],
    portal_api_keys: ["imove", "api-publicat", "api-respins", "api-verificare"].map((portal) => ({ organization_id: ORG, portal, status: "active" })),
    portal_publications: [
      pub(P1, "homedirect", true, "synced"), // direct, publicat
      pub(P1, "romimo", true, "synced"), // direct, actualizat; numele perechii, ca pe site
      pub(P1, "imove", true, "pending"), // preluat prin feed
      pub(P1, "api-publicat", true, "pending"), // Partner API, răspuns „published”
      pub(P1, "api-respins", true, "pending"), // Partner API, răspuns „rejected”
      pub(P1, "api-verificare", true, "pending"), // Partner API, răspuns „pending_review”
      pub(P1, "storia", true, "error"), // eroare
      pub(P1, "zonata", true, "synced"), // expirat pe portal, deși rândul a rămas „synced”
      pub(P1, "housera", false, "disabled"), // debifat și retras
      pub(P1, "imo24", true, "pending"), // bifat, încă netrimis
      pub(P1, "facebook_catalog", true, "synced"), // catalog, nu portal
      pub(P3, "imove", true, "pending"), // bifat în feed, dar anunțul vândut nu mai intră în feed
      pub(FOREIGN, "homedirect", true, "synced", "alta-agentie"),
    ],
    portal_listings: [
      listing(P1, "homedirect", "published"), listing(P1, "romimo", "updated"), listing(P1, "storia", "error"),
      listing(P1, "zonata", "expired"), listing(P1, "housera", "withdrawn"),
      { property_id: FOREIGN, organization_id: "alta-agentie", portal: "homedirect", status: "published" },
    ],
    partner_api_publications: [
      { property_id: P1, organization_id: ORG, portal: "api-publicat", status: "published" },
      { property_id: P1, organization_id: ORG, portal: "api-respins", status: "rejected" },
      { property_id: P1, organization_id: ORG, portal: "api-verificare", status: "pending_review" },
    ],
    property_images: [],
    leads: [],
  };
});

const EXPECTED = ["HomeDirect.ro", "iMove.ro", "Portal API Fictiv", "Publi24.ro + Romimo.ro"];

/** Clientul apelantului: vede numai anunțurile agenției lui, ca prin RLS. */
const caller = () => ({
  from: (table: string) => {
    const query = from(table);
    return table === "properties" ? query.eq("organization_id", state.org) : query;
  },
  rpc: (name: string) => Promise.resolve({ data: name === "current_org" ? state.org : null, error: null }),
  storage: { from: () => ({ createSignedUrls: async () => ({ data: [], error: null }) }) },
});

type Operation = { name: string; handler: (ctx: Record<string, unknown>) => Promise<unknown> };
const operation = (route: unknown, name: string): Operation => {
  const handlers = (route as { options: { server: { handlers: Record<symbol, { operation: Operation }[]> } } }).options.server.handlers;
  const found = handlers[API_CONTRACT]?.find((entry) => entry.operation.name === name)?.operation;
  if (!found) throw new Error(`operația ${name} lipsește`);
  return found;
};
/** Ca o funcție de server a site-ului, unde lista completă este deja pusă. */
const run = <T,>(work: () => Promise<T>) => withFeedDefinitions(DYNAMIC, work);
/** Ca o operație a telefonului: fără nicio listă pusă dinainte. */
const phone = <T,>(work: () => Promise<T>) => work();

describe("regula comună", () => {
  it("un portal este publicat exact când grupa stării de pe site este „Publicate”", async () => {
    await run(async () => {
      const cells = (await computeOrgPortalStates(ORG, { propertyIds: [P1] })).get(P1) ?? [];
      const bySite = cells.filter((cell) => portalStateBucket(cell.state) === "published").map((cell) => cell.portalId).sort();
      expect(bySite).toEqual(["api-publicat", "homedirect", "imove", "romimo"]);
      expect(Object.fromEntries(cells.filter((cell) => cell.selected || cell.portalId === "housera").map((cell) => [cell.portalId, cell.state]))).toEqual({
        homedirect: "published", romimo: "published", imove: "in_feed", "api-publicat": "published", "api-respins": "error",
        "api-verificare": "syncing", storia: "error", zonata: "expired", housera: "withdrawn", imo24: "selected",
      });
      expect(publishedPortalNames(cells)).toEqual(EXPECTED);
    });
  });

  it("numele apare o singură dată și numai pentru stările publicate", () => {
    expect(publishedPortalNames([
      { portalId: "romimo", state: "published" }, { portalId: "romimo", state: "in_feed" }, { portalId: "storia", state: "error" },
      { portalId: "zonata", state: "expired" }, { portalId: "housera", state: "withdrawn" }, { portalId: "imo24", state: "syncing" },
      { portalId: "vdi", state: "selected" }, { portalId: "zup", state: "not_selected" }, { portalId: "ofera", state: "needs_packet" },
    ])).toEqual(["Publi24.ro + Romimo.ro"]);
  });

  it("citește în lot, numai în agenția dată", async () => {
    await run(async () => {
      const published = await loadPublishedPortals(ORG, [P1, P2, P3, FOREIGN]);
      expect([...published.keys()].sort()).toEqual([P1, P2, P3]);
      expect(published.get(P1)).toEqual(EXPECTED);
      expect(published.get(P2)).toEqual([]);
      expect(published.get(P3)).toEqual([]);
      // O singură citire pe tabel pentru toată pagina, nu câte una pe anunț.
      for (const table of ["properties", "portal_publications", "portal_listings", "partner_api_publications"]) {
        expect(state.reads.filter((read) => read === table)).toHaveLength(1);
      }
    });
    expect(await loadPublishedPortals(ORG, [])).toEqual(new Map());
    // Fără lista pusă dinainte (telefon), portalul adăugat din SuperAdmin apare tot.
    expect((await phone(() => loadPublishedPortals(ORG, [P1]))).get(P1)).toEqual(EXPECTED);
  });
});

describe("fișa proprietății pe telefon", () => {
  it("„Publicat pe” conține portalurile publicate ca pe site, cu numele de pe site", async () => {
    const detail = (await phone(() => operation(DetailRoute, "getMobileProperty").handler({ input: { id: P1 }, supabase: caller(), userId: "agent" }))) as { portals: string[] };
    expect(detail.portals).toEqual(EXPECTED);
    expect(new Set(detail.portals).size).toBe(detail.portals.length);
  });

  it("un anunț fără portaluri publicate are lista goală, iar al altei agenții nu se deschide", async () => {
    const empty = (await phone(() => operation(DetailRoute, "getMobileProperty").handler({ input: { id: P3 }, supabase: caller(), userId: "agent" }))) as { portals: string[] };
    expect(empty.portals).toEqual([]);
    await expect(phone(() => operation(DetailRoute, "getMobileProperty").handler({ input: { id: FOREIGN }, supabase: caller(), userId: "agent" }))).rejects.toBeTruthy();
  });
});

describe("lista de proprietăți pe telefon", () => {
  it("numărul de portaluri al fiecărui rând urmează aceeași regulă, dintr-un singur lot", async () => {
    const page = (await phone(() => operation(ListRoute, "listMobileProperties").handler({ input: {}, supabase: caller(), userId: "agent" }))) as { properties: { id: string; portalCount: number }[] };
    expect(Object.fromEntries(page.properties.map((row) => [row.id, row.portalCount]))).toEqual({ [P1]: EXPECTED.length, [P2]: 0, [P3]: 0 });
    expect(state.reads.filter((read) => read === "portal_publications")).toHaveLength(1);
    expect(state.reads.filter((read) => read === "partner_api_publications")).toHaveLength(1);
  });

  it("agenția demonstrativă rămâne izolată: vede numai anunțurile ei", async () => {
    state.org = "alta-agentie";
    state.tables["portal_connections"]?.push({ organization_id: "alta-agentie", portal: "homedirect", status: "connected", activated: true });
    const page = (await phone(() => operation(ListRoute, "listMobileProperties").handler({ input: {}, supabase: caller(), userId: "demo" }))) as { properties: { id: string; portalCount: number }[] };
    expect(page.properties.map((row) => [row.id, row.portalCount])).toEqual([[FOREIGN, 1]]);
  });
});

describe("forma răspunsului", () => {
  it("cele două operații nu mai numără după `status = 'synced'` și păstrează câmpurile vechi", () => {
    const detail = readFileSync("src/routes/api/public/mobile/properties.$id.ts", "utf8");
    const list = readFileSync("src/routes/api/public/mobile/properties.ts", "utf8");
    expect(detail).not.toContain('"synced"');
    expect(list).not.toContain('"synced"');
    expect(detail).toContain("loadPublishedPortals(");
    expect(list).toContain("loadPublishedPortals(");
    const schemas = readFileSync("src/lib/api-schemas/mobile.ts", "utf8");
    expect(schemas).toContain("portalCount: z.number()");
    expect(schemas).toContain("portals: z.array(z.string())");
  });
});
