import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { FACEBOOK_CATALOG_PORTAL_KEY as FB, type FacebookListingReason } from "@/lib/facebook-catalog-status";
import {
  BULK_CATALOG_ALREADY_IN,
  BULK_CATALOG_ALREADY_OUT,
  BULK_CATALOG_NOT_CONNECTED,
  applyBulkSelections,
  bulkCatalogSkippedNote,
  bulkCellTickable,
  catalogBulkCell,
  catalogIneligibleMessage,
  catalogIneligibleSummary,
  planCatalogBulk,
  splitBulkItems,
  withCatalogCells,
} from "./bulk-catalog";

const DENIED = "Doar managerul agenției poate adăuga anunțuri în Catalog Facebook.";
const NOT_OWN = "Nu ești agentul responsabil.";
const item = (propertyId: string, enabled = true) => ({ propertyId, portalId: FB, enabled });
const base = {
  connected: true,
  canEdit: true,
  deniedMessage: DENIED,
  notOwnedMessage: NOT_OWN,
  known: new Set(["a", "b", "c"]),
  owned: null as Set<string> | null,
  enabledIds: new Set<string>(),
  reasons: new Map<string, FacebookListingReason | null>(),
};

/** Catalogul în memorie: aceeași semantică de „câte s-au schimbat” ca setFacebookCatalogEnabled. */
function fakeCatalog(reasons: Record<string, FacebookListingReason | null> = {}) {
  const ticked = new Set<string>();
  const setCatalog = vi.fn(async (input: { propertyId: string; enabled: boolean }) => {
    const before = ticked.has(input.propertyId);
    if (input.enabled) ticked.add(input.propertyId); else ticked.delete(input.propertyId);
    return before === input.enabled ? 0 : 1;
  });
  const applyPortals = vi.fn(async (input: { selections: { portalId: string }[] }) => input.selections.map((s) => ({ portalId: s.portalId, ok: true, message: null })));
  const deps = { applyPortals, setCatalog, catalogReason: vi.fn(async (_org: string, id: string) => reasons[id] ?? null) };
  return { ticked, deps, setCatalog, applyPortals };
}
const run = (deps: ReturnType<typeof fakeCatalog>["deps"], propertyId: string, selections: { portalId: string; enabled: boolean }[]) =>
  applyBulkSelections(deps, { organizationId: "org", actorId: "u", propertyId, selections });

describe("FB1 — Catalog Facebook în publicarea în bloc", () => {
  it("lot mixt: catalogul ajunge la bifa lui, portalurile la fluxul lor", async () => {
    const { deps, setCatalog, applyPortals, ticked } = fakeCatalog();
    const out = await run(deps, "a", [{ portalId: FB, enabled: true }, { portalId: "storia", enabled: true }, { portalId: "vdi", enabled: false }]);
    expect(setCatalog).toHaveBeenCalledTimes(1);
    expect(setCatalog).toHaveBeenCalledWith({ organizationId: "org", propertyId: "a", enabled: true, actorId: "u" });
    expect(applyPortals).toHaveBeenCalledTimes(1);
    expect(applyPortals.mock.calls[0]?.[0].selections.map((s) => s.portalId)).toEqual(["storia", "vdi"]);
    expect(out.map((o) => [o.portalId, o.ok])).toEqual([[FB, true], ["storia", true], ["vdi", true]]);
    expect(ticked.has("a")).toBe(true);
  });

  it("doar catalog: fluxul portalurilor nu este chemat deloc", async () => {
    const { deps, applyPortals } = fakeCatalog();
    await run(deps, "a", [{ portalId: FB, enabled: true }]);
    expect(applyPortals).not.toHaveBeenCalled();
  });

  it("anunț neeligibil: omis cu motiv, celelalte se publică", () => {
    const plan = planCatalogBulk({ ...base, items: [item("a"), item("b"), item("c")], reasons: new Map([["b", "no_images"]]) });
    expect(plan.accepted.map((i) => i.propertyId)).toEqual(["a", "c"]);
    expect(plan.skipped).toEqual([{ item: item("b"), message: "Neeligibil pentru Catalog Facebook: Fără poze." }]);
  });

  it("neeligibil devenit între timp: workerul nu scrie bifa și dă motivul", async () => {
    const { deps, setCatalog } = fakeCatalog({ a: "no_price" });
    const out = await run(deps, "a", [{ portalId: FB, enabled: true }]);
    expect(setCatalog).not.toHaveBeenCalled();
    expect(out).toEqual([{ portalId: FB, ok: false, message: catalogIneligibleMessage("no_price") }]);
  });

  it("retragere în bloc: bifele se scot și la anunțuri neeligibile", async () => {
    const plan = planCatalogBulk({ ...base, items: [item("a", false), item("b", false)], enabledIds: new Set(["a", "b"]), reasons: new Map([["b", "no_images"]]) });
    expect(plan.accepted.map((i) => i.propertyId)).toEqual(["a", "b"]);
    expect(plan.skipped).toEqual([]);
    const { deps, setCatalog, ticked } = fakeCatalog({ b: "no_images" });
    ticked.add("b");
    const out = await run(deps, "b", [{ portalId: FB, enabled: false }]);
    expect(deps.catalogReason).not.toHaveBeenCalled();
    expect(setCatalog).toHaveBeenCalledTimes(1);
    expect(out[0]?.ok).toBe(true);
    expect(ticked.has("b")).toBe(false);
  });

  it("agent fără drept: refuzat pe server, nimic acceptat", () => {
    const plan = planCatalogBulk({ ...base, canEdit: false, owned: new Set(["a"]), items: [item("a"), item("b", false)] });
    expect(plan.accepted).toEqual([]);
    expect(plan.skipped.map((s) => s.message)).toEqual([DENIED, DENIED]);
  });

  it("agent cu drept: doar anunțurile lui", () => {
    const plan = planCatalogBulk({ ...base, owned: new Set(["a"]), items: [item("a"), item("b")] });
    expect(plan.accepted.map((i) => i.propertyId)).toEqual(["a"]);
    expect(plan.skipped).toEqual([{ item: item("b"), message: NOT_OWN }]);
    // Fără stare trimisă de server pentru anunțul altui agent, celula catalogului nu apare.
    const cellsFor = withCatalogCells(() => [], { a: { enabled: false, reason: null } });
    expect(cellsFor("a").map((c) => c.portalId)).toEqual([FB]);
    expect(cellsFor("b")).toEqual([]);
  });

  it("agenție fără catalog conectat: refuzat, iar promovarea și anunțul străin la fel", () => {
    expect(planCatalogBulk({ ...base, connected: false, canEdit: false, items: [item("a")] }).skipped[0]?.message).toBe(BULK_CATALOG_NOT_CONNECTED);
    const plan = planCatalogBulk({ ...base, items: [{ ...item("a"), promoted: true }, item("zzz")] });
    expect(plan.accepted).toEqual([]);
    expect(plan.skipped).toHaveLength(2);
  });

  it("a doua rulare nu schimbă nimic", async () => {
    const again = planCatalogBulk({ ...base, items: [item("a"), item("b", false)], enabledIds: new Set(["a"]) });
    expect(again.accepted).toEqual([]);
    expect(again.skipped.map((s) => s.message)).toEqual([BULK_CATALOG_ALREADY_IN, BULK_CATALOG_ALREADY_OUT]);
    const { deps, ticked } = fakeCatalog();
    await run(deps, "a", [{ portalId: FB, enabled: true }]);
    const second = await run(deps, "a", [{ portalId: FB, enabled: true }]);
    expect(second).toEqual([{ portalId: FB, ok: true, message: BULK_CATALOG_ALREADY_IN }]);
    expect([...ticked]).toEqual(["a"]);
  });

  it("dialogul numără neeligibilele pe motiv, iar cel neeligibil nu se bifează în bloc", () => {
    const cells = [
      catalogBulkCell({ enabled: false, reason: "no_images" }),
      catalogBulkCell({ enabled: false, reason: "no_images" }),
      catalogBulkCell({ enabled: false, reason: "no_price" }),
      catalogBulkCell({ enabled: true, reason: "no_price" }),
      catalogBulkCell({ enabled: false, reason: null }),
    ];
    expect(catalogIneligibleSummary(cells)).toEqual({ total: 3, text: "Fără poze: 2, Fără preț: 1" });
    expect(cells.map(bulkCellTickable)).toEqual([false, false, false, true, true]);
    expect(bulkCellTickable(undefined)).toBe(true);
  });

  it("rezultatul numește anunțurile omise din catalog, nu și pe ale portalurilor", () => {
    const message = catalogIneligibleMessage("no_images");
    expect(bulkCatalogSkippedNote([
      { portal_key: FB, status: "skipped", message },
      { portal_key: FB, status: "skipped", message },
      { portal_key: FB, status: "ok", message: null },
      { portal_key: "storia", status: "skipped", message: "x" },
    ])).toBe(`Catalog Facebook: 2 anunțuri omise — ${message} (2)`);
    expect(bulkCatalogSkippedNote([{ portal_key: "storia", status: "skipped", message: "x" }])).toBeNull();
  });

  it("împărțirea lotului și legarea pe server", () => {
    expect(splitBulkItems([item("a"), { propertyId: "a", portalId: "storia", enabled: true }])).toEqual({
      catalog: [item("a")],
      portals: [{ propertyId: "a", portalId: "storia", enabled: true }],
    });
    const start = readFileSync("src/lib/portals/bulk.functions.ts", "utf8");
    // Catalogul nu trece prin verificările portalurilor și nu intră la locuri.
    expect(start).toContain("for (const item of split.portals)");
    expect(start).toContain("planCatalogBulk(");
    expect(start).toContain("limit.portal_key === FACEBOOK_CATALOG_PORTAL_KEY) continue");
    expect(start).toContain("catalog.connected && catalog.canEdit ?");
    const worker = readFileSync("src/lib/portals/bulk.server.ts", "utf8");
    expect(worker).toContain("setFacebookCatalogEnabled(supabaseAdmin");
    expect(worker).toContain("applyBulkSelections(");
  });
});
