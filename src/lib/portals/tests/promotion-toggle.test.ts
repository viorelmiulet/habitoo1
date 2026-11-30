import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/portals/publish-schedule.server", () => ({ cancelActiveSchedules: async () => undefined }));
vi.mock("../slots.server", () => ({ ensurePortalSlotAvailable: async () => ({ ok: true }) }));

import { enqueuePublishJobsForOrg } from "../publish-enqueue.server";
import { promotionToggleFailure, sendPromotionToggle } from "../promotion-toggle";

const queued = (portalId: string) => vi.fn(async () => ({ results: [{ portalId, queued: true, message: null }] }));

describe("promovare trimisă direct din bifă", () => {
  it("bifarea trimite promovarea cu o singură cerere, doar pentru acel portal", async () => {
    const enqueue = queued("romimo");
    const out = await sendPromotionToggle(enqueue, { propertyId: "p1", portalName: "Romimo", selection: { portalId: "romimo", enabled: true, promotionToggle: true, promoted: true } });
    expect(out).toEqual({ queued: true });
    expect(enqueue).toHaveBeenCalledTimes(1);
    expect(enqueue).toHaveBeenCalledWith({ data: { propertyId: "p1", selections: [{ portalId: "romimo", enabled: true, promotionToggle: true, promoted: true }], syncExisting: true } });
  });

  it("debifarea retrage promovarea cu o singură cerere", async () => {
    const enqueue = queued("imopedia");
    await sendPromotionToggle(enqueue, { organizationId: "org", propertyId: "p1", portalName: "Imopedia", selection: { portalId: "imopedia", enabled: true, promotionToggle: true, promoted: false } });
    expect(enqueue).toHaveBeenCalledTimes(1);
    expect(enqueue).toHaveBeenCalledWith({ data: { organizationId: "org", propertyId: "p1", selections: [{ portalId: "imopedia", enabled: true, promotionToggle: true, promoted: false }], syncExisting: true } });
  });

  it("o promovare Imobiliare.ro pleacă singură, doar cu diferența bifată", async () => {
    const enqueue = queued("imobiliare_ro");
    await sendPromotionToggle(enqueue, { propertyId: "p1", portalName: "Imobiliare.ro", selection: { portalId: "imobiliare_ro", enabled: true, promotionToggle: true, imobiliareMode: "combined", imobiliarePromotions: { tl: false } } });
    expect(enqueue).toHaveBeenCalledTimes(1);
    expect(enqueue.mock.calls[0]).toEqual([{ data: { propertyId: "p1", selections: [{ portalId: "imobiliare_ro", enabled: true, promotionToggle: true, imobiliareMode: "combined", imobiliarePromotions: { tl: false } }], syncExisting: true } }]);
  });

  it("refuzul sau eroarea se întorc drept mesaj, fără a doua încercare", async () => {
    const refused = vi.fn(async () => ({ results: [{ portalId: "ofera", queued: false, message: "Ofera: se sincronizează deja." }] }));
    expect(await sendPromotionToggle(refused, { propertyId: "p1", portalName: "Ofera", selection: { portalId: "ofera", enabled: true, promotionToggle: true, promoted: true } }))
      .toEqual({ queued: false, message: "Ofera: se sincronizează deja." });
    expect(refused).toHaveBeenCalledTimes(1);
    const thrown = vi.fn(async () => { throw new Error("Acces refuzat"); });
    expect(await sendPromotionToggle(thrown, { propertyId: "p1", portalName: "Ofera", selection: { portalId: "ofera", enabled: true, promotionToggle: true, promoted: true } }))
      .toEqual({ queued: false, message: "Acces refuzat" });
    expect(thrown).toHaveBeenCalledTimes(1);
  });

  it("după cerere: eșecul și refuzul promovării dau mesajul exact al portalului, succesul nu dă nimic", () => {
    expect(promotionToggleFailure({ ok: false, message: "Romimo: Pachetul nu include promovare." }, "Romimo")).toBe("Romimo: Pachetul nu include promovare.");
    expect(promotionToggleFailure({ ok: false, message: null }, "Romimo")).toBe("Romimo: promovarea nu a fost confirmată.");
    expect(promotionToggleFailure({ ok: true, message: "Romimo: actualizat." }, "Romimo")).toBeNull();
    expect(promotionToggleFailure({ ok: true, message: null }, "Romimo")).toBeNull();
    expect(promotionToggleFailure({ ok: true, message: "Romimo: actualizat. Avertisment: 2 fotografii omise" }, "Romimo")).toBeNull();
    expect(promotionToggleFailure({ ok: true, message: "Imobiliare.ro: actualizat. Nu există sloturi libere Top Listă; Bonus refuzat Avertisment: o fotografie omisă" }, "Imobiliare.ro"))
      .toBe("Nu există sloturi libere Top Listă; Bonus refuzat");
  });
});

describe("limita Habitoo la bifa „Promovat”", () => {
  const admin = (saved: Record<string, unknown>[], jobs: Record<string, unknown>[]) => ({
    from: () => {
      const chain = { select: () => chain, eq: () => chain, then: (resolve: (result: unknown) => unknown) => resolve({ data: saved }) };
      return chain;
    },
    rpc: async (_name: string, args: { _jobs: Record<string, unknown>[] }) => { jobs.push(...args._jobs); return { data: args._jobs.map((j) => j["portal_key"]), error: null }; },
  });
  const run = (saved: Record<string, unknown>[], jobs: Record<string, unknown>[], selection: { portalId: string; enabled: boolean; promoted?: boolean; promotionToggle?: boolean }, check: (input: { portalKey: string; portalName: string }) => Promise<string | null>) =>
    enqueuePublishJobsForOrg({
      organizationId: "org", actorId: "actor", superadmin: false,
      data: { propertyId: "property", selections: [selection], syncExisting: true },
      loadAdmin: async () => admin(saved, jobs), activatedPortalIds: async () => new Set(["imopedia"]), checkPromotedLimit: check,
    });
  const limit = "Agentul Ana Pop a folosit toate promovările Promovat alocate pe Imopedia.ro.";

  it("limita atinsă blochează bifarea: nimic nu intră în coadă și mesajul e cel al limitei", async () => {
    const jobs: Record<string, unknown>[] = [];
    const check = vi.fn(async () => limit);
    const out = await run([{ portal_key: "imopedia", enabled: true, promoted: false }], jobs, { portalId: "imopedia", enabled: true, promoted: true, promotionToggle: true }, check);
    expect(out.results).toEqual([{ portalId: "imopedia", portalName: "Imopedia.ro", queued: false, message: limit }]);
    expect(jobs).toEqual([]);
    expect(check).toHaveBeenCalledTimes(1);
    expect(check).toHaveBeenCalledWith({ organizationId: "org", propertyId: "property", portalKey: "imopedia", portalName: "Imopedia.ro" });
  });

  it("sub limită, bifarea intră în coadă o singură dată; debifarea nu verifică limita", async () => {
    const jobs: Record<string, unknown>[] = [];
    const check = vi.fn(async () => null);
    const on = await run([{ portal_key: "imopedia", enabled: true, promoted: false }], jobs, { portalId: "imopedia", enabled: true, promoted: true, promotionToggle: true }, check);
    expect(on.results[0]?.queued).toBe(true);
    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({ portal_key: "imopedia", enabled: true, promoted: true });
    const off = await run([{ portal_key: "imopedia", enabled: true, promoted: true }], jobs, { portalId: "imopedia", enabled: true, promoted: false, promotionToggle: true }, check);
    expect(off.results[0]?.queued).toBe(true);
    expect(jobs[1]).toMatchObject({ portal_key: "imopedia", promoted: false });
    expect(check).toHaveBeenCalledTimes(1);
  });

  it("publicarea obișnuită nu este blocată de limită înainte de coadă", async () => {
    const jobs: Record<string, unknown>[] = [];
    const check = vi.fn(async () => limit);
    const out = await run([{ portal_key: "imopedia", enabled: true, promoted: false }], jobs, { portalId: "imopedia", enabled: true, promoted: true }, check);
    expect(out.results[0]?.queued).toBe(true);
    expect(check).not.toHaveBeenCalled();
  });
});
