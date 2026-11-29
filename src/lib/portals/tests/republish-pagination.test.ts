import { describe, expect, it } from "vitest";
import { loadRepublishCandidates, refreshRepublishBatches } from "../republish.server";
import { readPortalRows } from "../paginated-read.server";
import { loadPortalSlotState } from "../slots.server";
import { collectLaCheieResendCandidates } from "../lacheie/resend.server";
import { paginatedAdmin, rowId, type Row } from "./portal-pagination.mock";

const input = { organizationId: "org", userId: "agent", scope: "all" as const, portalFilter: null, superadmin: false };
const property = (i: number): Row => ({ id: rowId(i), organization_id: "org", status: "active", deleted_at: null, assigned_to: "agent" });

function inventory() {
  const properties = Array.from({ length: 2775 }, (_, i) => property(i));
  return {
    properties,
    portal_listings: properties.map((p, i) => ({ id: rowId(i), organization_id: "org", property_id: p["id"], portal: "storia", status: "published", external_id: `S${i}` })),
    // First page has no pair in common with the first page of listings.
    portal_publications: Array.from({ length: 3748 }, (_, i) => ({ id: rowId(i), organization_id: "org", property_id: rowId((i + 1775) % 2775), portal_key: i < 2775 ? "storia" : "disabled-test", enabled: true, status: "synced" })),
    // Also prove connections do not stop at the first 1,000 rows.
    portal_connections: Array.from({ length: 2601 }, (_, i) => ({ id: rowId(i), organization_id: "org", portal: i === 2600 ? "storia" : `unused-${i}`, activated: true })),
  };
}

describe("complete republish inventories", () => {
  it("queues all 2,775 published pairs, including the second and third pages", async () => {
    const admin = paginatedAdmin(inventory());
    const result = await loadRepublishCandidates(admin, input);
    expect(result.queued).toHaveLength(2775);
    expect(new Set(result.queued.map(p => p.propertyId)).size).toBe(2775);
    expect(result.queued).toContainEqual({ propertyId: rowId(1500), portalId: "storia" });
    expect(result.queued).toContainEqual({ propertyId: rowId(2500), portalId: "storia" });
    expect(result.retry).toEqual([]);
    for (const table of ["properties", "portal_listings", "portal_publications", "portal_connections"]) {
      expect(admin.reads.filter(r => r.table === table).map(r => r.from)).toEqual(table === "portal_publications" ? [0, 1000, 2000, 3000] : [0, 1000, 2000]);
    }
    expect(admin.reads.every(r => r.to - r.from === 999 && r.orders.at(-1)?.column === "id")).toBe(true);
    expect(admin.updates).toEqual([]);
  });

  it("preserves agency, agent and portal filtering across every page", async () => {
    const tables = inventory();
    tables.properties.push({ ...property(9999), organization_id: "other" });
    const result = await loadRepublishCandidates(paginatedAdmin(tables), { ...input, scope: "mine", userId: "other-agent", portalFilter: ["storia"] });
    expect(result.queued).toEqual([]);
    expect(result.retry).toEqual([]);
  });

  it("reads logs beyond 5,000 and keeps newest-first local-block decisions", async () => {
    const admin = paginatedAdmin({
      properties: [property(0)],
      portal_listings: [],
      portal_publications: [{ id: "pub", organization_id: "org", property_id: rowId(0), portal_key: "homedirect", enabled: true, status: "error" }],
      portal_connections: [{ id: "conn", organization_id: "org", portal: "homedirect", activated: true }],
      portal_operation_logs: Array.from({ length: 6001 }, (_, i) => ({
        id: rowId(i), organization_id: "org", property_id: rowId(0), operation: "publish", created_at: rowId(6001 - i),
        portal: i === 6000 ? "homedirect" : "storia", success: false, error_code: "VALIDATION_ERROR", http_status: null,
      })),
    });
    expect((await loadRepublishCandidates(admin, input)).retry).toEqual([]);
    expect(admin.reads.filter(r => r.table === "portal_operation_logs").map(r => r.from)).toEqual([0, 1000, 2000, 3000, 4000, 5000, 6000]);
    expect(admin.reads.find(r => r.table === "portal_operation_logs")?.orders).toEqual([{ column: "created_at", ascending: false }, { column: "id", ascending: true }]);
  });

  it("a second-page error aborts instead of returning a partial selection", async () => {
    await expect(loadRepublishCandidates(paginatedAdmin(inventory(), { table: "portal_listings", from: 1000 }), input)).rejects.toThrow("Citirea paginii a eșuat.");
  });

  it("does not finish a batch when pending jobs are on page three", async () => {
    const admin = paginatedAdmin({
      portal_republish_batches: [{ id: "batch", status: "running", kind: "republish", skipped_items: [] }],
      portal_publish_jobs: Array.from({ length: 2601 }, (_, i) => ({ id: rowId(i), republish_batch_id: "batch", status: i === 2600 ? "queued" : "done", result_action: "republished", result_ok: true })),
    });
    await refreshRepublishBatches(admin);
    expect(admin.updates).toEqual([{ table: "portal_republish_batches", values: { succeeded: 2600, failed: 0, skipped: 0 } }]);
  });

  it("slot consumption includes all 2,775 selected properties", async () => {
    const tables = inventory();
    const state = await loadPortalSlotState(paginatedAdmin({ ...tables, portal_slot_limits: [], portal_slot_allocations: [] }) as never, "org", "storia");
    expect(state.usedByAgency).toBe(2775);
    expect(state.usedByAgent.get("agent")).toBe(2775);
  });

  it("La Cheie resend candidates include every publication page", async () => {
    const admin = paginatedAdmin({
      portal_publications: Array.from({ length: 2601 }, (_, i) => ({ id: rowId(i), organization_id: "org", property_id: rowId(i), portal_key: "lacheie", enabled: true, withdraw_reason: null })),
      portal_listings: [],
    });
    const candidates = await collectLaCheieResendCandidates(admin as never, "org");
    expect(candidates).toHaveLength(2601);
    expect(candidates.at(-1)?.propertyId).toBe(rowId(2600));
  });
});

describe("paged reader boundaries", () => {
  it("reads an empty final page for an exact multiple of 1,000", async () => {
    const admin = paginatedAdmin({ properties: Array.from({ length: 2000 }, (_, i) => property(i)) });
    expect((await readPortalRows(() => admin.from("properties").select("id"))).data).toHaveLength(2000);
    expect(admin.reads.map(r => r.from)).toEqual([0, 1000, 2000]);
  });

  it("preserves explicit portal caps while reading them in API-sized pages", async () => {
    const admin = paginatedAdmin({ properties: Array.from({ length: 3000 }, (_, i) => property(i)) });
    expect((await readPortalRows(() => admin.from("properties").select("id"), 2001)).data).toHaveLength(2001);
    expect(admin.reads.map(r => [r.from, r.to])).toEqual([[0, 999], [1000, 1999], [2000, 2000]]);
  });

  it("supports composite unique keys for tables without an id", async () => {
    const admin = paginatedAdmin({ vumsi_listings: [{ organization_id: "org", external_id: "B" }, { organization_id: "org", external_id: "A" }] });
    expect((await readPortalRows(() => admin.from("vumsi_listings").select("external_id"), Infinity, ["organization_id", "external_id"])).data.map(r => r["external_id"])).toEqual(["A", "B"]);
    expect(admin.reads[0]?.orders.map(o => o.column)).toEqual(["organization_id", "external_id"]);
  });
});