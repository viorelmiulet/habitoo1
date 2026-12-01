import { beforeEach, expect, it, vi } from "vitest";
import { paginatedAdmin, rowId } from "./portal-pagination.mock";

const state = vi.hoisted(() => ({ admin: null as unknown as ReturnType<typeof paginatedAdmin> & { rpc: ReturnType<typeof vi.fn> }, rpc: vi.fn() }));
vi.mock("@tanstack/react-start", async (importOriginal) => ({
  ...await importOriginal<typeof import("@tanstack/react-start")>(),
  createServerFn: () => {
    const builder = { middleware: () => builder, inputValidator: () => builder, handler: (fn: unknown) => fn };
    return builder;
  },
}));
vi.mock("@/integrations/supabase/client.server", () => ({ get supabaseAdmin() { return state.admin; } }));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/lib/org-access", () => ({ requireActiveOrgAuth: {} }));
vi.mock("@/lib/portals.functions", () => ({
  resolvePublishingOrg: async () => ({ organizationId: "org", superadmin: false, agentOnly: false }),
  assertPortalPropertyAccess: vi.fn(),
}));
vi.mock("@/lib/portals/slots.server", () => ({ requireSlotAdminOrg: async () => "org" }));

import { startImoradarBackfill } from "../imoradar.functions";
import { getRepublishPreview, startRepublish, getRepublishBatch } from "../republish.functions";
import { getPortalBulkOverview } from "../bulk.functions";

type HandlerArgs = { data: Record<string, unknown>; context: { userId: string; supabase: ReturnType<typeof paginatedAdmin> } };
function call<T>(fn: unknown, data: Record<string, unknown> = {}) {
  return (fn as (args: HandlerArgs) => Promise<T>)({ data, context: { userId: "agent", supabase: state.admin } });
}

function setInventory(count = 2775) {
  state.admin = Object.assign(paginatedAdmin({
    properties: Array.from({ length: count }, (_, i) => ({ id: rowId(i), organization_id: "org", status: "active", deleted_at: null, assigned_to: "agent" })),
    portal_listings: Array.from({ length: count }, (_, i) => ({ id: rowId(i), organization_id: "org", property_id: rowId(i), portal: "imobiliare_ro", status: "published", external_id: `REF${i}` })),
    portal_publications: Array.from({ length: count }, (_, i) => ({ id: rowId(i), organization_id: "org", property_id: rowId(i), portal_key: "imobiliare_ro", enabled: true, status: "synced", imoradar_opt_out: i === 2500 })),
    imobiliare_promotion_states: Array.from({ length: count }, (_, i) => ({ id: rowId(i), organization_id: "org", property_id: rowId(i), promotion_id: "promote_imoradar", value_boolean: i === 1500, manually_stopped: i === 2000 })),
    portal_connections: [{ id: "conn", organization_id: "org", portal: "imobiliare_ro", activated: true, status: "connected" }],
    portal_slot_limits: [], portal_api_keys: [], portal_republish_batches: [],
  }), { rpc: state.rpc });
}

beforeEach(() => {
  state.rpc.mockReset();
  state.rpc.mockImplementation(async (name: string, args: Record<string, unknown> = {}) => ({ data: name === "start_portal_republish_batch" ? { batch_id: "batch", queued: (args["_pairs"] as unknown[]).length, busy: 0 } : null, error: null }));
  setInventory();
});

it("the actual preview and start handlers retain all 2,775 pairs", async () => {
  expect(await call(getRepublishPreview, { scope: "all", portalKeys: null })).toMatchObject({ listings: 2775, portals: 1, perPortal: [{ portalId: "imobiliare_ro", queued: 2775 }] });
  expect(await call(startRepublish, { scope: "all", portalKeys: null })).toEqual({ batchId: "batch", listings: 2775, developments: 0 });
  const started = state.rpc.mock.calls.find(c => c[0] === "start_portal_republish_batch")?.[1] as Record<string, unknown> | undefined;
  expect((started?.["_pairs"] as unknown[])?.length).toBe(2775);
  expect(started?.["_pairs"]).toContainEqual(expect.objectContaining({ property_id: rowId(2500), portal_key: "imobiliare_ro" }));
});

it("Imoradar includes later pages and preserves opt-outs and manual stops", async () => {
  expect(await call(startImoradarBackfill)).toEqual({ batchId: "batch", queued: 2772, skipped: 3 });
  const started = state.rpc.mock.calls.find(c => c[0] === "start_portal_republish_batch")?.[1] as Record<string, unknown> | undefined;
  const pairs = started?.["_pairs"] as { property_id: string }[];
  expect(pairs).toHaveLength(2772);
  expect(pairs).toContainEqual(expect.objectContaining({ property_id: rowId(2600) }));
  expect(pairs.some(p => [1500, 2000, 2500].map(rowId).includes(p.property_id))).toBe(false);
  expect(started?.["_skipped_items"]).toHaveLength(3);
});

it("the bulk overview includes every enabled publication page", async () => {
  const overview = await call<{ portalId: string; used: number }[]>(getPortalBulkOverview);
  expect(overview.find(p => p.portalId === "imobiliare_ro")?.used).toBe(2775);
});

it("the batch report reads pending jobs and errors after page one", async () => {
  state.admin = Object.assign(paginatedAdmin({
    portal_republish_batches: [{ id: "batch", status: "running", total: 2601, succeeded: 2599, failed: 1, skipped_items: [] }],
    portal_publish_jobs: Array.from({ length: 2601 }, (_, i) => ({ id: rowId(i), republish_batch_id: "batch", property_id: rowId(i), portal_key: "imobiliare_ro", status: i === 2500 ? "error" : i === 2600 ? "queued" : "done", result_action: "republished", result_message: "Refuz portal" })),
    properties: [{ id: rowId(2500), reference: "HB-2500" }],
  }), { rpc: state.rpc });
  expect(await call(getRepublishBatch, { batchId: "batch" })).toMatchObject({ pending: 1, errors: [{ listing: "HB-2500", message: "Refuz portal" }] });
});

it("a read error prevents the actual start handler from starting a partial batch", async () => {
  state.admin = Object.assign(paginatedAdmin({ properties: Array.from({ length: 2601 }, (_, i) => ({ id: rowId(i), organization_id: "org", deleted_at: null })) }, { table: "properties", from: 1000 }), { rpc: state.rpc });
  await expect(call(startRepublish, { scope: "all", portalKeys: null })).rejects.toThrow("Citirea paginii a eșuat.");
  expect(state.rpc).not.toHaveBeenCalled();
});