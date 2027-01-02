import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";

const toastMock = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("@/components/ui/sonner", () => ({ toast: toastMock }));
vi.mock("@/lib/portals/bulk.functions", () => ({ getPortalBulkJob: vi.fn(), getPortalBulkActivity: vi.fn(), retryPortalBulkFailed: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));

import { bulkButtonLabel, bulkDoneText, bulkDoneToReport, bulkKind, bulkStatusTitle, bulkSummaryLine, dismissBulkAction, visibleBulkActions, type BulkProgressActivity } from "@/lib/portals/bulk-progress";
import {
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

  // RG1: bula a fost scoasă; progresul stă pe un buton lângă „Republică anunțurile” și într-o fereastră.
  const portal = (over: Partial<BulkProgressActivity["actions"][number]["portals"][number]> = {}) => ({ portalId: "imobli", name: "Imobli", ok: 0, failed: 0, skipped: 0, pending: 0, reasons: [], ...over });
  const action = (over: Partial<BulkProgressActivity["actions"][number]>) => ({ enabled: false, total: 99, finished: 0, started: true, active: true, portals: [portal({ pending: 99 })], ...over });
  it("bula nu mai există: nimic fix peste pagină, iar watcherul nu desenează nimic", () => {
    const s = readFileSync("src/components/app/PortalBulkProgress.tsx", "utf8");
    expect(s).not.toContain("PortalBulkPanel");
    expect(s).not.toContain("data-portal-bulk-panel");
    expect(s).not.toMatch(/className="[^"]*\bfixed\b/);
    expect(s).toMatch(/export function PortalBulkWatcher\(\)[\s\S]*return null;\n}\n$/);
  });
  it("butoanele stau lângă cel de republicare", () => {
    const s = readFileSync("src/routes/_authenticated/app.properties.index.tsx", "utf8");
    expect(s).toMatch(/<PortalRepublishButton [^\n]*\/>\n\s*<PortalBulkButtons \/>/);
  });
  it("textele butonului, ale ferestrei și mesajul final", () => {
    const running = action({ portals: [portal({ ok: 7, failed: 1, skipped: 1, pending: 90 })] });
    expect(bulkButtonLabel(running)).toBe("Retragere 9/99");
    expect(bulkStatusTitle(running)).toBe("Retragere în curs…");
    expect(bulkSummaryLine(running)).toBe("7 reușite · 1 erori · 1 sărite · 90 în așteptare (din 99)");
    const done = action({ enabled: true, active: false, portals: [portal({ ok: 96, failed: 3 })] });
    expect(bulkButtonLabel(done)).toBe("Publicare 99/99");
    expect(bulkStatusTitle(done)).toBe("Publicare terminată");
    expect(bulkSummaryLine(done)).toBe("96 reușite · 3 erori (din 99)");
    expect(bulkDoneText(done)).toBe("Publicare terminată: 96 reușite, 3 erori");
    expect(bulkDoneText({ ...done, enabled: false })).toBe("Retragere terminată: 96 reușite, 3 erori");
  });
  it("închiderea unui rezultat cât celălalt rulează îl ascunde numai pe el; o lucrare nouă îl aduce înapoi", () => {
    const withdraw = action({ active: false, portals: [portal({ ok: 99 })] });
    const publish = action({ enabled: true, portals: [portal({ ok: 2, pending: 8 })] });
    const activity: BulkProgressActivity = { latest: "2027-01-02T10:00:00Z", actions: [withdraw, publish] };
    const empty = { since: null, hidden: {} };
    const hidden = dismissBulkAction(empty, activity, "withdraw", "2027-01-02T11:00:00Z");
    expect(hidden).toEqual({ since: null, hidden: { withdraw: "99" } });
    expect(visibleBulkActions(activity, hidden).map(bulkKind)).toEqual(["publish"]);
    const again = { ...activity, actions: [action({ portals: [portal({ ok: 99, pending: 5 })] }), publish] };
    expect(visibleBulkActions(again, hidden).map(bulkKind)).toEqual(["withdraw", "publish"]);
    // Ultimul rezultat închis: serverul primește momentul și nu mai întoarce nimic din ce a fost.
    const finished = { ...activity, actions: [withdraw, { ...publish, active: false, portals: [portal({ ok: 10 })] }] };
    expect(dismissBulkAction(hidden, finished, "publish", "2027-01-02T11:00:00Z")).toEqual({ since: "2027-01-02T10:00:00Z", hidden: {} });
  });
  it("mesajul final se cere o singură dată pe acțiune, separat pe direcții", () => {
    const activity: BulkProgressActivity = { latest: "2027-01-02T10:00:00Z", actions: [action({ active: false, portals: [portal({ ok: 99 })] }), action({ enabled: true, portals: [portal({ ok: 2, pending: 8 })] })] };
    const state = { since: null, hidden: {} };
    const first = bulkDoneToReport(activity, state, {});
    expect(first.map((entry) => entry.kind)).toEqual(["withdraw"]);
    expect(bulkDoneToReport(activity, state, { withdraw: first[0]?.mark ?? "" })).toEqual([]);
    const both = { ...activity, actions: activity.actions.map((item) => ({ ...item, active: false, portals: item.portals.map((row) => ({ ...row, ok: row.ok + row.pending, pending: 0 })) })) };
    expect(bulkDoneToReport(both, state, { withdraw: first[0]?.mark ?? "" }).map((entry) => entry.kind)).toEqual(["publish"]);
  });
  it("progresul se citește de pe server și momentul închiderii se păstrează în browser", () => {
    const s = readFileSync("src/components/app/PortalBulkProgress.tsx", "utf8");
    expect(s).toContain("getPortalBulkActivity");
    expect(s).toContain("writeItem(BULK_CLOSED_KEY, next.since)");
  });
});
