// PB1: starea completă a portalurilor în publicarea și retragerea în grup. Doar date inventate.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { planBulkSelection, splitBulkLots } from "../bulk";
import { isPortalCovered, PORTALS } from "../registry";
import { paginatedAdmin, type Row } from "./portal-pagination.mock";

const holder = vi.hoisted(() => ({ admin: null as unknown }));
vi.mock("@/integrations/supabase/client.server", () => ({ get supabaseAdmin() { return holder.admin; } }));
vi.mock("@/lib/portals/requirements.server", () => ({ loadRequirementSubjects: async () => new Map() }));
vi.mock("@/lib/portals/housera/listing.server", () => ({ loadHouseraComplexNames: async () => new Map() }));
vi.mock("@/lib/portals/feed-pickup.server", () => ({ loadIndexFeedPickups: async () => ({}) }));
// Catalog Facebook neconectat în aceste scenarii (testat separat în bulk-catalog.test.ts).
vi.mock("@/lib/portals/bulk-catalog.server", () => ({ loadCatalogBulkAccess: async () => ({ connected: false, canEdit: false }), loadCatalogBulkState: async () => { throw new Error("nefolosit"); } }));
vi.mock("@/lib/review-demo.server", () => ({ assertReviewDemoAllows: async () => undefined }));

const ORG = "org-inventata";
const USER = "agent-inventat";
const portalIds = (count: number) => PORTALS.filter((portal) => !isPortalCovered(portal.id)).slice(0, count).map((portal) => portal.id);
const propertyId = (i: number) => `anunt-${String(i).padStart(4, "0")}`;
const properties = (count: number): Row[] => Array.from({ length: count }, (_, i) => ({ id: propertyId(i), organization_id: ORG, publish_status: "published", status: "active", deleted_at: null, assigned_to: USER }));
let serial = 0;
const publication = (property: string, portal: string, enabled = true): Row => ({ id: `pub-${String(serial++).padStart(6, "0")}`, organization_id: ORG, property_id: property, portal_key: portal, enabled, status: enabled ? "published" : "disabled", promoted: false });
const listing = (property: string, portal: string): Row => ({ id: `lst-${String(serial++).padStart(6, "0")}`, organization_id: ORG, property_id: property, portal, status: "published" });

type Rpc = { name: string; params: { _accepted: Row[]; _skipped: Row[] } };
function install(tables: Record<string, Row[]>, options: { failure?: { table: string; from: number }; failRpcAt?: number } = {}) {
  const admin = paginatedAdmin(tables, options.failure);
  const calls: Rpc[] = [];
  holder.admin = Object.assign(admin, {
    rpc: async (name: string, params: Rpc["params"]) => {
      // PB2: retragerile din feed pornesc pe loc, printr-un apel separat; aici se urmăresc numai pornirile de lot.
      if (name !== "start_portal_bulk_job") return { data: { processed: 0, withdrawn: 0 }, error: null };
      calls.push({ name, params });
      if (options.failRpcAt === calls.length) return { data: null, error: { message: "oprit" } };
      return { data: { job_id: `lot-${calls.length}` }, error: null };
    },
  });
  return { admin, calls };
}

function portfolio(propertyCount: number, portals: string[], enabledOf: (i: number, portal: string) => boolean = () => true) {
  const rows = properties(propertyCount);
  return {
    properties: rows,
    profiles: [{ id: USER, full_name: "Agent Inventat", email: "agent@exemplu.test", phone: "0700000000" }],
    portal_connections: portals.map((portal, i) => ({ id: `con-${i}`, organization_id: ORG, portal, status: "connected", activated: true })),
    portal_api_keys: [] as Row[],
    portal_slot_limits: [] as Row[],
    portal_bulk_items: [] as Row[],
    partner_api_publications: [] as Row[],
    site_feed_tokens: [] as Row[],
    portal_publications: rows.flatMap((row, i) => portals.map((portal) => publication(String(row["id"]), portal, enabledOf(i, portal)))),
    portal_listings: rows.flatMap((row) => portals.map((portal) => listing(String(row["id"]), portal))),
  };
}

beforeEach(() => { serial = 0; });

describe("PB1: matricea listei citește starea completă", () => {
  it("100 de anunțuri × 25 de portaluri: toate bifele sunt citite, nicio pereche nu apare nebifată", async () => {
    const portals = portalIds(25);
    expect(portals).toHaveLength(25);
    const { admin } = install(portfolio(100, portals));
    const { loadPropertiesPortalMatrix } = await import("@/lib/portals.functions");
    const matrix = await loadPropertiesPortalMatrix({ organizationId: ORG, superadmin: false, supabase: admin as never, propertyIds: properties(100).map((row) => String(row["id"])) });
    const cells = Object.values(matrix.properties).flat().filter((cell) => portals.includes(cell.portalId));
    expect(cells).toHaveLength(2500);
    expect(cells.filter((cell) => !cell.selected)).toEqual([]);
    // 2.500 de rânduri: trei pagini, cu ordine stabilă.
    expect(admin.reads.filter((read) => read.table === "portal_publications").map((read) => read.from)).toEqual([0, 1000, 2000]);
    expect(admin.reads.filter((read) => read.table === "portal_listings").map((read) => read.from)).toEqual([0, 1000, 2000]);
    expect(admin.reads.filter((read) => read.table.startsWith("portal_p") || read.table === "portal_listings").every((read) => read.orders.length > 0)).toBe(true);
  });

  it("o pagină care eșuează oprește matricea: nu întoarce anunțuri „nebifate”", async () => {
    for (const table of ["portal_publications", "portal_listings", "partner_api_publications"]) {
      const { admin } = install(portfolio(100, portalIds(25)), { failure: { table, from: table === "partner_api_publications" ? 0 : 1000 } });
      const { loadPropertiesPortalMatrix } = await import("@/lib/portals.functions");
      await expect(loadPropertiesPortalMatrix({ organizationId: ORG, superadmin: false, supabase: admin as never, propertyIds: properties(100).map((row) => String(row["id"])) }), table).rejects.toThrow();
    }
  });
});

describe("PB1: împărțirea în loturi și planul selecției", () => {
  it("2.244 de perechi se împart în loturi de cel mult 500, cu anunțuri întregi, fără pierderi", () => {
    const portals = portalIds(22);
    const entries = properties(102).flatMap((row) => portals.map((portalId) => ({ propertyId: String(row["id"]), portalId })));
    const lots = splitBulkLots(entries);
    expect(lots.map((lot) => lot.length)).toEqual([484, 484, 484, 484, 308]);
    expect(lots.flat()).toHaveLength(2244);
    expect(new Set(lots.flat().map((entry) => `${entry.propertyId}|${entry.portalId}`)).size).toBe(2244);
    const lotOf = new Map<string, number>();
    lots.forEach((lot, index) => lot.forEach((entry) => { expect(lotOf.get(entry.propertyId) ?? index).toBe(index); lotOf.set(entry.propertyId, index); }));
  });

  it("numără separat ce este deja în starea cerută și ce are deja cererea în coadă", () => {
    const plan = planBulkSelection({
      propertyIds: ["a", "b", "c", "a"], portals: [{ portalId: "x" }, { portalId: "y", promoted: true }], enabled: false,
      enabledPairs: new Set(["a|x", "a|y", "b|x", "c|y"]), pendingPairs: new Set(["c|y"]),
    });
    expect(plan.items.map((item) => `${item.propertyId}|${item.portalId}`)).toEqual(["a|x", "a|y", "b|x"]);
    expect(plan.items.every((item) => item.enabled === false && item.promoted === false)).toBe(true);
    expect({ already: plan.already, pending: plan.pending }).toEqual({ already: 2, pending: 1 });
  });
});

describe("PB1: serverul hotărăște retragerea în grup", () => {
  const ids = properties(102).map((row) => String(row["id"]));
  const start = async (input: { enabled: boolean; portals: string[]; propertyIds?: string[] }) => {
    const { startPortalBulkSelectionCore } = await import("../bulk-start.server");
    return startPortalBulkSelectionCore({ organizationId: ORG, superadmin: false, agentOnly: false, userId: USER, propertyIds: input.propertyIds ?? ids, portals: input.portals.map((portalId) => ({ portalId })), enabled: input.enabled });
  };

  it("102 anunțuri × 22 de portaluri: toate cele 2.244 de perechi pleacă dintr-o singură acțiune, în 5 loturi", async () => {
    const portals = portalIds(22);
    const { calls } = install(portfolio(102, portals));
    const result = await start({ enabled: false, portals });
    expect(result).toEqual({ jobIds: ["lot-1", "lot-2", "lot-3", "lot-4", "lot-5"], queued: 2244, skipped: 0, already: 0, pending: 0 });
    expect(calls.every((call) => call.name === "start_portal_bulk_job")).toBe(true);
    expect(calls.map((call) => call.params._accepted.length)).toEqual([484, 484, 484, 484, 308]);
    const sent = calls.flatMap((call) => call.params._accepted);
    expect(new Set(sent.map((row) => `${row["property_id"]}|${row["portal_key"]}`)).size).toBe(2244);
    expect(sent.every((row) => row["enabled"] === false)).toBe(true);
  });

  it("starea se recitește pe server: clientul trimite doar selecția, iar perechile deja retrase se numără separat", async () => {
    const portals = portalIds(22);
    // Zece anunțuri sunt deja debifate pe primul portal, ca în incident.
    const { admin, calls } = install(portfolio(102, portals, (i, portal) => !(portal === portals[0] && i < 10)));
    const result = await start({ enabled: false, portals });
    expect(result.queued).toBe(2234);
    expect(result.already).toBe(10);
    expect(calls.flatMap((call) => call.params._accepted).filter((row) => row["portal_key"] === portals[0])).toHaveLength(92);
    // Bifele au fost citite din baza de date, complet, înainte de pornire.
    expect(admin.reads.filter((read) => read.table === "portal_publications").length).toBeGreaterThan(2);
  });

  it("totul este deja în starea cerută: nu pornește niciun lot și spune câte sunt", async () => {
    const portals = portalIds(3);
    const { calls } = install(portfolio(5, portals, () => false));
    const result = await start({ enabled: false, portals, propertyIds: ids.slice(0, 5) });
    expect(result).toEqual({ jobIds: [], queued: 0, skipped: 0, already: 15, pending: 0 });
    expect(calls).toEqual([]);
  });

  it("eroare la citirea stării: nicio afirmație și niciun lot", async () => {
    const portals = portalIds(22);
    const { calls } = install(portfolio(102, portals), { failure: { table: "portal_publications", from: 1000 } });
    await expect(start({ enabled: false, portals })).rejects.toThrow("Starea anunțurilor pe portaluri nu a putut fi citită. Nu am schimbat nimic.");
    expect(calls).toEqual([]);
    const { loadBulkSelectionState } = await import("../bulk-start.server");
    await expect(loadBulkSelectionState({ organizationId: ORG, agentOnly: false, userId: USER, propertyIds: ids, enabled: false })).rejects.toThrow("nu a putut fi citită");
  });

  it("o cerere aflată deja în coadă nu se trimite a doua oară", async () => {
    const portals = portalIds(2);
    const tables = portfolio(3, portals);
    tables.portal_bulk_items = [{ id: "item-1", property_id: propertyId(0), portal_key: portals[0], enabled: false, status: "queued", "portal_bulk_jobs.organization_id": ORG }];
    const { calls } = install(tables);
    const result = await start({ enabled: false, portals, propertyIds: ids.slice(0, 3) });
    expect(result.queued).toBe(5);
    expect(result.pending).toBe(1);
    expect(calls[0]?.params._accepted.some((row) => row["property_id"] === propertyId(0) && row["portal_key"] === portals[0])).toBe(false);
  });

  it("un lot care nu pornește este spus, nu pierdut", async () => {
    const portals = portalIds(22);
    install(portfolio(102, portals), { failRpcAt: 3 });
    await expect(start({ enabled: false, portals })).rejects.toThrow("Au pornit 2 din 5 loturi.");
  });

  it("numerele ferestrei vin din aceeași citire completă", async () => {
    const portals = portalIds(22);
    install(portfolio(102, portals, (i, portal) => !(portal === portals[0] && i < 10)));
    const { loadBulkSelectionState } = await import("../bulk-start.server");
    const state = await loadBulkSelectionState({ organizationId: ORG, agentOnly: false, userId: USER, propertyIds: ids, enabled: false });
    expect(state.total).toBe(102);
    expect(state.portals[portals[0] as string]).toMatchObject({ change: 92, already: 10, pending: 0 });
    expect(state.portals[portals[1] as string]).toMatchObject({ change: 102, already: 0 });
    expect(Object.keys(state.portals).length).toBeGreaterThanOrEqual(25);
  });
});
