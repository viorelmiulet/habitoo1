import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";

const toastMock = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("@/components/ui/sonner", () => ({ toast: toastMock }));
vi.mock("@/lib/portals/bulk.functions", () => ({ getPortalBulkJob: vi.fn(), getPortalBulkActivity: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));

import { renderToStaticMarkup } from "react-dom/server";
import type { BulkProgressActivity } from "@/lib/portals/bulk-progress";
import {
  PortalBulkPanel,
  BULK_STARTED_MESSAGE,
  activePortalBulkJobs,
  finishPortalBulkJob,
  resetPortalBulkJobs,
  trackPortalBulkJob,
} from "./PortalBulkProgress";

const qc = () => ({ invalidateQueries: vi.fn(async () => {}) });

beforeEach(() => {
  resetPortalBulkJobs();
  toastMock.success.mockClear();
  toastMock.error.mockClear();
});

describe("publicare în masă în fundal", () => {
  it("fără panoul vechi „Publicare în curs”", () => {
    for (const f of ["src/components/app/PortalBulkProgress.tsx", "src/components/app/PropertyPublishView.tsx"]) {
      const s = readFileSync(f, "utf8");
      expect(s).not.toContain("<aside");
      expect(s).not.toContain("Publicare în curs");
    }
  });
  it("toast „rulează în fundal” o singură dată", () => {
    trackPortalBulkJob("a");
    trackPortalBulkJob("a");
    expect(toastMock.success).toHaveBeenCalledTimes(1);
    expect(toastMock.success).toHaveBeenCalledWith(BULK_STARTED_MESSAGE);
  });
  it("starea e globală (supraviețuiește navigării) și un singur toast final + invalidări", () => {
    trackPortalBulkJob("a");
    expect(activePortalBulkJobs()).toEqual(["a"]);
    const client = qc();
    finishPortalBulkJob("a", { done: 3, failed: 0 }, client);
    finishPortalBulkJob("a", { done: 3, failed: 0 }, client);
    expect(toastMock.success).toHaveBeenLastCalledWith("Publicare finalizată: 3 reușite.");
    expect(toastMock.success).toHaveBeenCalledTimes(2);
    expect(client.invalidateQueries.mock.calls.map((c) => ((c as unknown[])[0] as { queryKey: string[] }).queryKey[0])).toEqual([
      "property-portals-matrix", "portal-filter-options", "portal-bulk-overview",
    ]);
    expect(activePortalBulkJobs()).toEqual([]);
  });
  it("eșecuri → toast de eroare cu numerele corecte", () => {
    trackPortalBulkJob("b");
    finishPortalBulkJob("b", { done: 4, failed: 2 }, qc());
    expect(toastMock.error).toHaveBeenCalledWith(
      "Publicare finalizată: 4 reușite, 2 eșuate. Verifică ofertele marcate «Refuzat».",
    );
  });
  it("două joburi simultane, notificări separate", () => {
    trackPortalBulkJob("a");
    trackPortalBulkJob("b");
    expect(activePortalBulkJobs()).toEqual(["a", "b"]);
    finishPortalBulkJob("a", { done: 1, failed: 0 }, qc());
    finishPortalBulkJob("b", { done: 0, failed: 1 }, qc());
    expect(toastMock.error).toHaveBeenCalledTimes(1);
    expect(toastMock.success).toHaveBeenCalledWith("Publicare finalizată: 1 reușite.");
  });
  it("watcherul e montat o singură dată în layout", () => {
    const s = readFileSync("src/routes/_authenticated/app.tsx", "utf8");
    expect(s.match(/<PortalBulkWatcher \/>/g)?.length).toBe(1);
  });

  // PB2: progresul vizibil, păstrat până la „Închide”.
  const portal = (over: Partial<BulkProgressActivity["actions"][number]["portals"][number]> = {}) => ({ portalId: "imobli", name: "Imobli", ok: 0, failed: 0, skipped: 0, pending: 0, reasons: [], ...over });
  const panel = (activity: BulkProgressActivity) => renderToStaticMarkup(<PortalBulkPanel activity={activity} onClose={() => {}} />);
  it("în așteptare și în lucru: linia de progres, fără „Închide”", () => {
    const waiting = panel({ latest: "2027-01-01T22:00:00Z", actions: [{ enabled: false, total: 102, finished: 0, started: false, active: true, portals: [portal({ pending: 102 })] }] });
    expect(waiting).toContain("Retragere de pe portaluri");
    expect(waiting).toContain("În așteptare");
    expect(waiting).not.toContain("Închide");
    const running = panel({ latest: "2027-01-01T22:00:00Z", actions: [{ enabled: false, total: 102, finished: 42, started: true, active: true, portals: [portal({ ok: 42, pending: 60 })] }] });
    expect(running).toContain("42 din 102 retrase");
    expect(running).toContain('role="progressbar"');
  });
  it("la final: rezultatul pe portaluri, cu cele eșuate și motivul lor, și „Închide”", () => {
    const done = panel({ latest: "2027-01-01T22:00:00Z", actions: [{ enabled: false, total: 102, finished: 102, started: true, active: false, portals: [
      portal({ portalId: "push", name: "Portal Push", ok: 99, failed: 3, reasons: [{ kind: "failed", message: "Cont suspendat la portal.", count: 3 }] }),
      portal({ ok: 102 }),
    ] }] });
    expect(done).toContain("Retragere terminată");
    expect(done).toContain("Portal Push: 99 retrase, 3 eșuate");
    expect(done).toContain("3 eșuate: Cont suspendat la portal.");
    expect(done).toContain("Imobli: 102 retrase");
    expect(done).toContain("Închide");
  });
  it("fără acțiuni neînchise nu apare nimic", () => {
    expect(panel({ latest: null, actions: [] })).toBe("");
  });
  it("progresul se citește de pe server și momentul închiderii se păstrează în browser", () => {
    const s = readFileSync("src/components/app/PortalBulkProgress.tsx", "utf8");
    expect(s).toContain("getPortalBulkActivity");
    expect(s).toContain("window.localStorage.setItem(BULK_CLOSED_KEY");
  });
});
