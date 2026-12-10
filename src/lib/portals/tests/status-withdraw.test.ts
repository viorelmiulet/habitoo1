/**
 * Retragerea automată la Vândut / Închiriat / Arhivat — fără niciun apel real
 * către portaluri: retragerea este o funcție simulată.
 */
import { describe, expect, it, vi } from "vitest";
import {
  enqueueStatusWithdrawals,
  runStatusWithdrawTick,
  withdrawReasonForStatus,
  isManualWithdrawPortal,
  type ProcessDeps,
} from "@/lib/portals/status-withdraw.server";
import { FEED_PUBLIC_STATUSES, isPropertyFeedEligible } from "@/lib/site-feed/mapper";

type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

function fakeDb(seed: Record<string, Row[]>) {
  const tables: Record<string, Row[]> = { ...seed };
  let seq = 0;
  const t = (name: string) => (tables[name] ??= []);
  const from = (name: string) => {
    const filters: ((r: Row) => boolean)[] = [];
    let patch: Row | null = null;
    const q: Row = {};
    const rows = () => t(name).filter((r) => filters.every((f) => f(r)));
    q["select"] = () => q;
    q["eq"] = (c: string, v: unknown) => (filters.push((r) => r[c] === v), q);
    q["in"] = (c: string, v: unknown[]) => (filters.push((r) => v.includes(r[c])), q);
    q["or"] = () => q;
    q["order"] = () => q;
    q["limit"] = () => q;
    q["range"] = () => q;
    q["insert"] = async (row: Row | Row[]) => {
      for (const r of Array.isArray(row) ? row : [row])
        t(name).push({ id: `id-${++seq}`, attempts: 0, max_attempts: 5, created_at: new Date().toISOString(), ...r });
      return { data: null, error: null };
    };
    q["update"] = (p: Row) => ((patch = p), q);
    q["maybeSingle"] = async () => ({ data: rows()[0] ?? null, error: null });
    q["then"] = (resolve: (v: unknown) => unknown) => {
      if (patch) for (const r of rows()) Object.assign(r, patch);
      return resolve({ data: rows(), error: null });
    };
    return q;
  };
  const rpc = async (name: string, params: Row) => {
    if (name === "start_status_withdrawals") {
      const items = t("portal_status_withdraw_items");
      for (const m of (params["_manual"] ?? []) as Row[]) {
        for (const p of t("portal_publications")) if (p["property_id"] === m["property_id"] && p["portal_key"] === m["portal_key"]) Object.assign(p, { enabled: false, status: "disabled", withdraw_reason: params["_reason"] });
        items.push({ id: `w-${items.length}`, organization_id: params["_org"], property_id: m["property_id"], portal_key: m["portal_key"], reason: params["_reason"], status: "manual_required", message: m["message"], attempts: 0, max_attempts: 5 });
      }
      for (const q of (params["_queued"] ?? []) as Row[]) {
        if (items.some((r) => r["property_id"] === q["property_id"] && r["portal_key"] === q["portal_key"] && ["queued", "running"].includes(r["status"]))) continue;
        items.push({ id: `w-${items.length}`, organization_id: params["_org"], property_id: q["property_id"], portal_key: q["portal_key"], reason: params["_reason"], status: "queued", requested_by: params["_actor"], attempts: 0, max_attempts: 5 });
      }
      return { data: {}, error: null };
    }
    if (name === "claim_portal_status_withdraw_item") {
      const item = t("portal_status_withdraw_items").find(
        (r) => r["id"] === params["_item_id"] && ["queued", "running"].includes(r["status"]),
      );
      if (!item) return { data: [], error: null };
      item["status"] = "running";
      return { data: [{ ...item }], error: null };
    }
    return { data: null, error: null };
  };
  return { admin: { from, rpc }, tables };
}

const ORG = "org-1";
const prop = (id: string, status = "sold") => ({ id, organization_id: ORG, status, assigned_to: "agent-1", reference: id.toUpperCase(), title: id });
const pub = (property_id: string, portal_key: string) => ({ organization_id: ORG, property_id, portal_key, enabled: true });

const enqueueDeps = { logOperation: vi.fn(async () => {}) };

function processDeps(fail: Set<string> = new Set()) {
  const calls: { propertyId: string; portalId: string; reason: string }[] = [];
  let clock = Date.now();
  const deps: ProcessDeps = {
    withdraw: async (i) => {
      calls.push({ propertyId: i.propertyId, portalId: i.portalId, reason: i.reason });
      return fail.has(i.portalId) ? { ok: false, message: "eroare portal" } : { ok: true, message: "retrasă" };
    },
    now: () => clock,
  };
  return { deps, calls, advance: (ms: number) => (clock += ms) };
}

/** Rulează workerul până se golește coada (sărind peste pauzele dintre încercări). */
async function drain(admin: never, p: ReturnType<typeof processDeps>, tables: Record<string, Row[]>) {
  for (let i = 0; i < 10; i++) {
    for (const r of tables["portal_status_withdraw_items"] ?? []) r["next_attempt_at"] = null;
    await runStatusWithdrawTick(admin, p.deps, { maxItems: 50, budgetMs: 10_000 });
    p.advance(2 * 60 * 60_000);
  }
}

describe("retragerea automată la schimbarea statusului", () => {
  it("ZUP vândut folosește coada de retragere, nu ștergere",async()=>{
    const {admin,tables}=fakeDb({properties:[prop("zup-property","sold")],portal_publications:[pub("zup-property","zup")]});
    const out=await enqueueStatusWithdrawals(admin as never,{organizationId:ORG,propertyIds:["zup-property"],reason:"status_sold",actorId:"u1"},enqueueDeps);
    expect(out.queued.map(q=>q.portalId)).toEqual(["zup"]);expect(out.manual).toEqual([]);
    const p=processDeps();await drain(admin as never,p,tables);expect(p.calls).toEqual([{propertyId:"zup-property",portalId:"zup",reason:"status_sold"}]);
  });
  it("motivele corespund statusurilor", () => {
    expect(withdrawReasonForStatus("sold")).toBe("status_sold");
    expect(withdrawReasonForStatus("rented")).toBe("status_rented");
    expect(withdrawReasonForStatus("archived")).toBe("archived");
    expect(withdrawReasonForStatus("active")).toBeNull();
    expect(isManualWithdrawPortal("imobiliare_ro")).toBe(false);
    for (const feed of ["homepitch", "imove", "clickimob", "properstar"])
      expect(isManualWithdrawPortal(feed)).toBe(false);
  });

  it("Vândut → câte o retragere pentru fiecare portal publicat", async () => {
    const { admin, tables } = fakeDb({
      properties: [prop("p1")],
      portal_publications: [pub("p1", "imobiliare_ro"), pub("p1", "lacheie")],
    });
    const out = await enqueueStatusWithdrawals(admin as never, { organizationId: ORG, propertyIds: ["p1"], reason: "status_sold", actorId: "u1" }, enqueueDeps);
    expect(out.queued.map((q) => q.portalId).sort()).toEqual(["imobiliare_ro", "lacheie"]);
    expect(out.manual).toEqual([]);

    const p = processDeps();
    await drain(admin as never, p, tables);
    expect(p.calls.map((c) => c.portalId).sort()).toEqual(["imobiliare_ro", "lacheie"]);
    expect(p.calls.every((c) => c.reason === "status_sold")).toBe(true);
    const items = tables["portal_status_withdraw_items"]!;
    expect(items.filter((i) => i["status"] === "done")).toHaveLength(2);
    expect(tables["audit_logs"]!.some((a) => a["action"] === "portal_auto_withdraw_succeeded")).toBe(true);
  });

  it("eroare la un portal → reîncercări fără notificare duplicată la epuizare", async () => {
    const { admin, tables } = fakeDb({
      properties: [prop("p1", "rented")],
      portal_publications: [pub("p1", "imobiliare_ro"), pub("p1", "storia")],
    });
    await enqueueStatusWithdrawals(admin as never, { organizationId: ORG, propertyIds: ["p1"], reason: "status_rented", actorId: "u1" }, enqueueDeps);
    const p = processDeps(new Set(["storia"]));
    await drain(admin as never, p, tables);
    expect(p.calls.filter((c) => c.portalId === "storia")).toHaveLength(5);
    expect(p.calls.filter((c) => c.portalId === "imobiliare_ro")).toHaveLength(1);
    const items = tables["portal_status_withdraw_items"]!;
    expect(items.find((i) => i["portal_key"] === "storia")!["status"]).toBe("failed");
    expect(items.find((i) => i["portal_key"] === "imobiliare_ro")!["status"]).toBe("done");
    expect(tables["audit_logs"]!.some((a) => a["action"] === "portal_auto_withdraw_failed")).toBe(true);
  });

  it("revenire la Activ → nicio retragere rămasă și nicio republicare automată", async () => {
    const { admin, tables } = fakeDb({
      properties: [prop("p1", "sold")],
      portal_publications: [pub("p1", "imobiliare_ro")],
    });
    await enqueueStatusWithdrawals(admin as never, { organizationId: ORG, propertyIds: ["p1"], reason: "status_sold", actorId: "u1" }, enqueueDeps);
    tables["properties"]![0]!["status"] = "active";
    const p = processDeps();
    await drain(admin as never, p, tables);
    expect(p.calls).toHaveLength(0);
    expect(tables["portal_status_withdraw_items"]![0]!["status"]).toBe("cancelled");
    // Modulul nu are nicio cale de publicare: la revenire nu se trimite nimic.
    const src = await import("node:fs").then((fs) => fs.readFileSync("src/lib/portals/status-withdraw.server.ts", "utf8"));
    expect(src).not.toMatch(/action:\s*"publish"|publishListing/);
  });

  it("acțiune în masă pe 3 proprietăți → 3 seturi de retrageri", async () => {
    const ids = ["p1", "p2", "p3"];
    const { admin, tables } = fakeDb({
      properties: ids.map((id) => prop(id)),
      portal_publications: ids.flatMap((id) => [pub(id, "imobiliare_ro"), pub(id, "storia")]),
    });
    const out = await enqueueStatusWithdrawals(admin as never, { organizationId: ORG, propertyIds: ids, reason: "status_sold", actorId: "u1" }, enqueueDeps);
    expect(out.queued).toHaveLength(6);
    const p = processDeps();
    await drain(admin as never, p, tables);
    for (const id of ids)
      expect(p.calls.filter((c) => c.propertyId === id).map((c) => c.portalId).sort()).toEqual(["imobiliare_ro", "storia"]);
  });

  it("feedurile nu conțin proprietăți vândute sau închiriate", () => {
    expect(FEED_PUBLIC_STATUSES).not.toContain("sold");
    expect(FEED_PUBLIC_STATUSES).not.toContain("rented");
    expect(FEED_PUBLIC_STATUSES).not.toContain("archived");
    for (const status of ["sold", "rented", "archived"])
      expect(isPropertyFeedEligible({ publish_status: "published", deleted_at: null, status } as never)).toBe(false);
    expect(isPropertyFeedEligible({ publish_status: "published", deleted_at: null, status: "active" } as never)).toBe(true);
  });
});

describe("aceeași cale ca debifarea", () => {
  it("workerul apelează applyPortalSelectionForOrg cu enabled:false și motivul", async () => {
    vi.resetModules();
    const apply = vi.fn(async () => ({ ok: true, results: [{ portalId: "storia", portalName: "Storia", action: "withdrawn", ok: true, message: "retrasă" }] }));
    vi.doMock("@/lib/portals.functions", () => ({ applyPortalSelectionForOrg: apply, performPortalWithdraw: vi.fn() }));
    const mod = await import("@/lib/portals/status-withdraw.server");
    const deps = await mod.realProcessDeps({ from: () => ({}), rpc: async () => ({}) } as never);
    const out = await deps.withdraw({ organizationId: ORG, propertyId: "p1", portalId: "storia", actorId: "u1", reason: "status_sold" });
    expect(out.ok).toBe(true);
    expect(apply).toHaveBeenCalledWith(expect.objectContaining({
      organizationId: ORG,
      withdrawReason: "status_sold",
      data: { propertyId: "p1", selections: [{ portalId: "storia", enabled: false }], syncExisting: false },
    }));
    vi.doUnmock("@/lib/portals.functions");
  });
});

describe("cererea „toate portalurile” pentru copiile din ansambluri (SY2)", () => {
  const fanout = (property_id: string, reason: string, extra: Row = {}) => ({
    id: `f-${property_id}`, organization_id: ORG, property_id, portal_key: "__all__", reason, status: "queued", requested_by: "u1", attempts: 0, max_attempts: 5, ...extra,
  });
  const withExpand = (admin: never, p: ReturnType<typeof processDeps>, fail = { times: 0 }) => {
    p.deps.expand = async (i) => {
      if (fail.times-- > 0) throw new Error("coadă indisponibilă");
      const out = await enqueueStatusWithdrawals(admin, { organizationId: i.organizationId, propertyIds: [i.propertyId], reason: i.reason, actorId: i.actorId }, enqueueDeps);
      return { queued: out.queued.length, manual: out.manual.length };
    };
    return p;
  };
  const plain = (items: Row[]) => items.filter((i) => i["portal_key"] !== "__all__").map((i) => [i["portal_key"], i["reason"], i["status"], i["requested_by"] ?? null]).sort();

  it("copia vândută prin sincronizare primește aceleași retrageri ca la schimbarea manuală", async () => {
    const pubs = () => [pub("p1", "imobiliare_ro"), pub("p1", "lacheie"), pub("p1", "storia")];
    const manual = fakeDb({ properties: [prop("p1")], portal_publications: pubs() });
    await enqueueStatusWithdrawals(manual.admin as never, { organizationId: ORG, propertyIds: ["p1"], reason: "status_sold", actorId: "u1" }, enqueueDeps);
    const manualRun = processDeps();
    await drain(manual.admin as never, manualRun, manual.tables);

    const synced = fakeDb({ properties: [prop("p1")], portal_publications: pubs(), portal_status_withdraw_items: [fanout("p1", "status_sold")] });
    const syncedRun = withExpand(synced.admin as never, processDeps());
    await drain(synced.admin as never, syncedRun, synced.tables);

    expect(plain(synced.tables["portal_status_withdraw_items"]!)).toEqual(plain(manual.tables["portal_status_withdraw_items"]!));
    expect(syncedRun.calls.sort((a, b) => a.portalId.localeCompare(b.portalId))).toEqual(manualRun.calls.sort((a, b) => a.portalId.localeCompare(b.portalId)));
    expect(synced.tables["portal_status_withdraw_items"]!.find((i) => i["portal_key"] === "__all__")).toMatchObject({ status: "done" });
    // Cererea nu ajunge niciodată la un portal și nu produce notificări sau audit de portal.
    expect(syncedRun.calls.some((c) => c.portalId === "__all__")).toBe(false);
    expect(synced.tables["audit_logs"]?.some((a) => (a["new_values"] as Row)?.["portal"] === "__all__") ?? false).toBe(false);
  });

  it("copia revenită pe activ înainte de rulare nu mai retrage nimic", async () => {
    const { admin, tables } = fakeDb({ properties: [prop("p1", "active")], portal_publications: [pub("p1", "storia")], portal_status_withdraw_items: [fanout("p1", "status_sold")] });
    const p = withExpand(admin as never, processDeps());
    await drain(admin as never, p, tables);
    expect(tables["portal_status_withdraw_items"]!.map((i) => [i["portal_key"], i["status"]])).toEqual([["__all__", "cancelled"]]);
    expect(p.calls).toEqual([]);
  });

  it("copia ștearsă prin sincronizare se retrage cu motivul „deleted”, iar un eșec la desfacere se reîncearcă", async () => {
    const { admin, tables } = fakeDb({ properties: [{ ...prop("p1", "active"), deleted_at: "2026-12-10T10:00:00Z" }], portal_publications: [pub("p1", "storia")], portal_status_withdraw_items: [fanout("p1", "deleted")] });
    const p = withExpand(admin as never, processDeps(), { times: 1 });
    await runStatusWithdrawTick(admin as never, p.deps, { maxItems: 50, budgetMs: 10_000 });
    expect(tables["portal_status_withdraw_items"]!.map((i) => [i["portal_key"], i["status"], i["last_error"]])).toEqual([["__all__", "queued", "coadă indisponibilă"]]);
    await drain(admin as never, p, tables);
    expect(p.calls).toEqual([{ propertyId: "p1", portalId: "storia", reason: "deleted" }]);
    expect(tables["portal_status_withdraw_items"]!.every((i) => i["status"] === "done")).toBe(true);
  });
});
