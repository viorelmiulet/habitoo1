// @vitest-environment jsdom
// RG2 — fereastra de dezactivare a unui portal, cu serverul simulat: nimic real nu se retrage și nu se dezactivează.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, expect, it, vi } from "vitest";
import type { PortalDeactivationPreview } from "@/lib/portals/deactivated-withdraw";

const mock = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), preview: vi.fn(), withdraw: vi.fn(), now: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/components/ui/sonner", () => ({ toast: { success: mock.success, error: mock.error } }));
vi.mock("@/lib/agency-portal-setup.functions", () => ({ getAgencyPortalDeactivation: mock.preview, withdrawThenDeactivateAgencyPortalFn: mock.withdraw, setAgencyPortalActive: mock.now }));

import { PortalDeactivateDialog } from "./PortalDeactivateDialog";

const preview = (over: Partial<PortalDeactivationPreview> = {}): PortalDeactivationPreview => ({ portalId: "vrexa", name: "Vrexa", published: 99, withdrawing: 0, readsOwnList: false, pending: false, ...over });
const pause = async () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 60)); });
const button = (text: string) => [...document.querySelectorAll("button")].find((item) => item.textContent?.trim() === text);
const click = async (text: string) => { await act(async () => { const item = button(text); if (!item) throw new Error(`lipsește butonul „${text}”`); item.click(); }); await pause(); };

async function mount() {
  const host = document.createElement("div");
  document.body.append(host);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  const root = createRoot(host);
  const state = { closed: false, done: 0 };
  await act(async () => root.render(
    <QueryClientProvider client={client}>
      <PortalDeactivateDialog portalId="vrexa" name="Vrexa" open onOpenChange={(open) => { state.closed = !open; }} onDone={() => { state.done += 1; }} />
    </QueryClientProvider>,
  ));
  await pause();
  return { state, unmount: async () => { await act(async () => root.unmount()); client.clear(); host.remove(); } };
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  for (const fn of Object.values(mock)) fn.mockReset();
});

it("cu anunțuri publicate: numărul de la server, apoi „Retrage anunțurile, apoi dezactivează” pornește retragerile și nu dezactivează pe loc", async () => {
  mock.preview.mockResolvedValue(preview({ withdrawing: 3 }));
  mock.withdraw.mockResolvedValue({ deactivated: false, queued: 99, jobIds: ["job-1"] });
  const page = await mount();
  const text = document.querySelector('[role="alertdialog"]')?.textContent ?? "";
  expect(text).toContain("Dezactivezi Vrexa?");
  expect(text).toContain("Ai 99 de anunțuri publicate pe Vrexa.");
  expect(text).toContain("3 retrageri sunt încă în curs pe acest portal.");
  expect(text).toContain("anunțurile pot rămâne vizibile pe portal până le retragi");
  expect(button("Dezactivează acum")).toBeTruthy();
  await click("Retrage anunțurile, apoi dezactivează");
  expect(mock.withdraw).toHaveBeenCalledWith({ data: { portalId: "vrexa" } });
  expect(mock.now).not.toHaveBeenCalled();
  expect(mock.success).toHaveBeenCalledWith("Anunțurile se retrag de pe Vrexa. Portalul se dezactivează singur după ultima retragere reușită.");
  expect(page.state).toEqual({ closed: true, done: 1 });
  await page.unmount();
});

it("„Dezactivează acum” rămâne: dezactivează pe loc, fără să pornească retrageri", async () => {
  mock.preview.mockResolvedValue(preview());
  mock.now.mockResolvedValue({ ok: true, activated: false });
  const page = await mount();
  await click("Dezactivează acum");
  expect(mock.now).toHaveBeenCalledWith({ data: { portalId: "vrexa", activated: false } });
  expect(mock.withdraw).not.toHaveBeenCalled();
  expect(mock.success).toHaveBeenCalledWith("Portalul a fost dezactivat.");
  expect(page.state).toEqual({ closed: true, done: 1 });
  await page.unmount();
});

it("portal care citește singur lista: textul spune ce se întâmplă cu adevărat", async () => {
  mock.preview.mockResolvedValue(preview({ portalId: "locuit", name: "Locuit.ro", published: 12, readsOwnList: true }));
  const page = await mount();
  const text = document.querySelector('[role="alertdialog"]')?.textContent ?? "";
  expect(text).toContain("Locuit.ro citește singur lista de anunțuri din Habitoo.");
  expect(text).toContain("le scoate la următoarea lui citire, dar bifele rămân salvate în Habitoo");
  expect(text).not.toContain("pot rămâne vizibile");
  await page.unmount();
});

it("fără anunțuri publicate rămâne o singură alegere", async () => {
  mock.preview.mockResolvedValue(preview({ published: 0 }));
  const page = await mount();
  expect(document.querySelector('[role="alertdialog"]')?.textContent).toContain("Nu ai anunțuri publicate pe el.");
  expect(button("Retrage anunțurile, apoi dezactivează")).toBeUndefined();
  expect(button("Dezactivează acum")?.disabled).toBe(false);
  await page.unmount();
});

it("dacă numărul nu poate fi citit, nimic nu se dezactivează pe nevăzute", async () => {
  mock.preview.mockRejectedValue(new Error("citire eșuată"));
  const page = await mount();
  expect(document.querySelector('[role="alertdialog"]')?.textContent).toContain("Numărul anunțurilor publicate nu a putut fi citit.");
  expect(button("Dezactivează acum")?.disabled).toBe(true);
  expect(button("Retrage anunțurile, apoi dezactivează")).toBeUndefined();
  await page.unmount();
});
