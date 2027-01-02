// @vitest-environment jsdom
// RG1 — butoanele și fereastra de progres ale acțiunilor în grup, cu serverul simulat: nimic real nu se publică sau retrage.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, expect, it, vi } from "vitest";
import type { BulkProgressActivity, BulkProgressPortal } from "@/lib/portals/bulk-progress";

const mock = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), calls: [] as unknown[], activity: { latest: null, actions: [] } as unknown, retry: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/components/ui/sonner", () => ({ toast: { success: mock.success, error: mock.error } }));
vi.mock("@/lib/portals/bulk.functions", () => ({
  getPortalBulkJob: vi.fn(),
  retryPortalBulkFailed: mock.retry,
  getPortalBulkActivity: async (input: { data: { since?: string } }) => {
    mock.calls.push(input.data);
    const activity = mock.activity as BulkProgressActivity;
    // Ca pe server: ce a fost închis nu se mai întoarce.
    return input.data.since && activity.latest && input.data.since >= activity.latest ? { latest: null, actions: [] } : structuredClone(activity);
  },
}));

import { BULK_CLOSED_KEY, PortalBulkButtons, PortalBulkWatcher, resetPortalBulkJobs } from "./PortalBulkProgress";

const portal = (over: Partial<BulkProgressPortal> = {}): BulkProgressPortal => ({ portalId: "imobli", name: "Imobli", ok: 0, failed: 0, skipped: 0, pending: 0, reasons: [], ...over });
const action = (enabled: boolean, portals: BulkProgressPortal[], retryable = 0) => {
  const pending = portals.reduce((sum, row) => sum + row.pending, 0);
  return { enabled, total: 99, finished: 0, started: true, active: pending > 0, portals, retryable };
};
const set = (...actions: ReturnType<typeof action>[]) => { mock.activity = { latest: "2027-01-02T10:00:00.000Z", actions }; };
const pause = async () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 80)); });
const button = (text: string) => [...document.querySelectorAll("button")].find((item) => item.textContent?.trim() === text);
const click = async (text: string) => act(async () => { const item = button(text); if (!item) throw new Error(`lipsește butonul „${text}”`); item.click(); });

async function mount() {
  const host = document.createElement("div");
  document.body.append(host);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  const root = createRoot(host);
  await act(async () => root.render(<QueryClientProvider client={client}><PortalBulkWatcher /><PortalBulkButtons /></QueryClientProvider>));
  await pause();
  return {
    refresh: async () => { await act(async () => { await client.invalidateQueries({ queryKey: ["portal-bulk-activity"] }); }); await pause(); },
    unmount: async () => { await act(async () => root.unmount()); client.clear(); host.remove(); },
  };
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  localStorage.clear();
  resetPortalBulkJobs();
  mock.success.mockClear(); mock.error.mockClear(); mock.retry.mockReset(); mock.calls.length = 0;
  mock.activity = { latest: null, actions: [] };
});

it("fără nicio acțiune în grup nu apare niciun buton și nimic nu plutește peste pagină", async () => {
  const page = await mount();
  expect(document.querySelector("[data-bulk-button]")).toBeNull();
  expect(document.querySelector("[data-portal-bulk-panel]")).toBeNull();
  expect(document.querySelector(".fixed")).toBeNull();
  await page.unmount();
});

it("butonul apare, numără, deschide fereastra, dă mesajul final o singură dată și dispare la închiderea rezultatului", async () => {
  set(action(false, [portal({ ok: 9, pending: 90 })]));
  const page = await mount();
  expect(button("Retragere 9/99")).toBeTruthy();
  expect(document.querySelector('[data-bulk-button="withdraw"] svg')?.getAttribute("class")).toContain("animate-spin");
  expect(document.querySelector('[role="dialog"]')).toBeNull();

  await click("Retragere 9/99");
  const open = document.querySelector('[role="dialog"]');
  expect(open?.textContent).toContain("Retragere în curs…");
  expect(open?.textContent).toContain("9 reușite · 0 erori · 90 în așteptare (din 99)");
  // „Închide” ascunde fereastra; lucrarea și butonul rămân.
  await click("Închide");
  expect(document.querySelector('[role="dialog"]')).toBeNull();
  expect(button("Retragere 9/99")).toBeTruthy();
  expect(localStorage.getItem(BULK_CLOSED_KEY)).toBeNull();

  set(action(false, [
    portal({ portalId: "push", name: "Portal Push", ok: 41, failed: 3, reasons: [{ kind: "failed", message: "Cont suspendat la portal.", count: 3 }] }),
    portal({ ok: 50, skipped: 5, reasons: [{ kind: "skipped", message: "Era deja retras.", count: 5 }] }),
  ]));
  await page.refresh();
  expect(mock.error).toHaveBeenCalledTimes(1);
  expect(mock.error).toHaveBeenCalledWith("Retragere terminată: 91 reușite, 3 erori");
  expect(document.querySelector('[data-bulk-button="withdraw"] svg')?.getAttribute("class")).not.toContain("animate-spin");
  await page.refresh();
  expect(mock.error).toHaveBeenCalledTimes(1);

  // După reîncărcarea paginii: butonul este tot acolo, mesajul nu se repetă.
  await page.unmount();
  resetPortalBulkJobs();
  const again = await mount();
  expect(button("Retragere 99/99")).toBeTruthy();
  expect(mock.error).toHaveBeenCalledTimes(1);

  await click("Retragere 99/99");
  const done = document.querySelector('[role="dialog"]');
  expect(done?.textContent).toContain("Retragere terminată");
  expect(done?.textContent).toContain("91 reușite · 3 erori · 5 sărite (din 99)");
  expect(done?.textContent).toContain("Portal Push · 3 eșuate: Cont suspendat la portal.");
  expect(done?.textContent).toContain("Imobli · 5 sărite: Era deja retras.");
  expect(done?.textContent).toContain("Portal Push: 41 retrase, 3 eșuate");
  expect(done?.querySelectorAll("ul.overflow-auto").length).toBe(3);

  await click("Închide");
  await pause();
  expect(document.querySelector('[role="dialog"]')).toBeNull();
  expect(document.querySelector("[data-bulk-button]")).toBeNull();
  expect(localStorage.getItem(BULK_CLOSED_KEY)).toBe("2027-01-02T10:00:00.000Z");
  expect(mock.calls.at(-1)).toEqual({ since: "2027-01-02T10:00:00.000Z" });
  await again.unmount();
});

it("dacă a fost terminată cât pagina era închisă, mesajul final apare o dată la deschidere", async () => {
  set(action(true, [portal({ ok: 12 })]));
  const page = await mount();
  expect(mock.success).toHaveBeenCalledTimes(1);
  expect(mock.success).toHaveBeenCalledWith("Publicare terminată: 12 reușite, 0 erori");
  await page.unmount();
  resetPortalBulkJobs();
  const again = await mount();
  expect(mock.success).toHaveBeenCalledTimes(1);
  await again.unmount();
});

it("publicare și retragere în același timp: fiecare are butonul, fereastra și mesajul ei", async () => {
  set(action(false, [portal({ ok: 9, pending: 90 })]), action(true, [portal({ portalId: "push", name: "Portal Push", ok: 2, pending: 8 })]));
  const page = await mount();
  expect([...document.querySelectorAll("[data-bulk-button]")].map((item) => item.textContent?.trim())).toEqual(["Retragere 9/99", "Publicare 2/10"]);

  await click("Publicare 2/10");
  expect(document.querySelector('[role="dialog"]')?.textContent).toContain("Publicare în curs…");
  expect(document.querySelector('[role="dialog"]')?.textContent).not.toContain("Retragere");
  await click("Închide");

  // Retragerea se termină prima: un singur mesaj, al ei; publicarea merge mai departe.
  set(action(false, [portal({ ok: 99 })]), action(true, [portal({ portalId: "push", name: "Portal Push", ok: 6, pending: 4 })]));
  await page.refresh();
  expect(mock.success.mock.calls.map((call) => call[0])).toEqual(["Retragere terminată: 99 reușite, 0 erori"]);
  expect(button("Publicare 6/10")).toBeTruthy();

  // Închid rezultatul retragerii: dispare numai butonul ei.
  await click("Retragere 99/99");
  await click("Închide");
  await pause();
  expect([...document.querySelectorAll("[data-bulk-button]")].map((item) => item.textContent?.trim())).toEqual(["Publicare 6/10"]);
  expect(localStorage.getItem(BULK_CLOSED_KEY)).toBeNull();

  set(action(false, [portal({ ok: 99 })]), action(true, [portal({ portalId: "push", name: "Portal Push", ok: 10 })]));
  await page.refresh();
  expect(mock.success.mock.calls.map((call) => call[0])).toEqual(["Retragere terminată: 99 reușite, 0 erori", "Publicare terminată: 10 reușite, 0 erori"]);
  expect([...document.querySelectorAll("[data-bulk-button]")].map((item) => item.textContent?.trim())).toEqual(["Publicare 10/10"]);
  await click("Publicare 10/10");
  await click("Închide");
  await pause();
  expect(document.querySelector("[data-bulk-button]")).toBeNull();
  await page.unmount();
});

// RG2
it("„Reîncearcă cele eșuate” apare numai la retragerile eșuate pentru că portalul era dezactivat, repune elementele în coadă și dă din nou mesajul final", async () => {
  const failed = portal({ portalId: "vrexa", name: "Vrexa", ok: 40, failed: 59, reasons: [{ kind: "failed", message: "Portalul nu a întors un rezultat.", count: 57 }, { kind: "failed", message: "Cont suspendat la portal.", count: 2 }] });
  set(action(false, [failed], 57));
  mock.retry.mockImplementation(async () => {
    set(action(false, [portal({ portalId: "vrexa", name: "Vrexa", ok: 40, failed: 2, pending: 57, reasons: [{ kind: "failed", message: "Cont suspendat la portal.", count: 2 }] })], 0));
    return { retried: 57 };
  });
  const page = await mount();
  expect(mock.error).toHaveBeenCalledWith("Retragere terminată: 40 reușite, 59 erori");
  await click("Retragere 99/99");
  expect(button("Reîncearcă cele eșuate")).toBeTruthy();
  await click("Reîncearcă cele eșuate");
  await pause();
  expect(mock.retry).toHaveBeenCalledTimes(1);
  expect(mock.success).toHaveBeenCalledWith("Se reîncearcă 57 retrageri.");
  // Fereastra rămâne deschisă și arată din nou lucrarea în curs; butonul de reîncercare dispare.
  expect(document.querySelector('[role="dialog"]')?.textContent).toContain("Retragere în curs…");
  expect(document.querySelector('[role="dialog"]')?.textContent).toContain("40 reușite · 2 erori · 57 în așteptare (din 99)");
  expect(button("Reîncearcă cele eșuate")).toBeUndefined();
  // La final, mesajul scurt apare din nou, o singură dată, deși numărul total este același.
  set(action(false, [portal({ portalId: "vrexa", name: "Vrexa", ok: 97, failed: 2, reasons: [{ kind: "failed", message: "Cont suspendat la portal.", count: 2 }] })], 0));
  await page.refresh();
  await page.refresh();
  expect(mock.error.mock.calls.map((call) => call[0])).toEqual(["Retragere terminată: 40 reușite, 59 erori", "Retragere terminată: 97 reușite, 2 erori"]);
  expect(button("Reîncearcă cele eșuate")).toBeUndefined();
  await page.unmount();
});

it("la publicare și la eșecuri de alt fel nu există reîncercare", async () => {
  set(action(true, [portal({ ok: 1, failed: 3, reasons: [{ kind: "failed", message: "Portalul nu a întors un rezultat.", count: 3 }] })], 0));
  const page = await mount();
  await click("Publicare 4/4");
  expect(button("Reîncearcă cele eșuate")).toBeUndefined();
  await page.unmount();
});
