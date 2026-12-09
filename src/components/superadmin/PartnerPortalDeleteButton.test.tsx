// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { PROMOTION_CATALOGS, STATIC_PORTALS } from "@/lib/portals/registry";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
const fns = vi.hoisted(() => ({
  summary: vi.fn(async () => ({ api_keys: 2, index_keys: 1, webhooks: 3, agencies: 4, listings: 57 })),
  remove: vi.fn(async () => ({ ok: true as const, deleted: {}, logo_removed: true })),
}));
vi.mock("@tanstack/react-start", async original => ({ ...await original<typeof import("@tanstack/react-start")>(), useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/partner-api/admin.functions", () => ({ getPartnerPortalDeletionSummary: fns.summary, deletePartnerPortal: fns.remove }));
vi.mock("@/components/ui/sonner", () => ({ toast: { success: vi.fn(), warning: vi.fn(), error: vi.fn() } }));

import { PartnerPortalDeleteButton } from "./PartnerPortalDeleteButton";

let host: HTMLDivElement, root: Root;
const onDeleted = vi.fn();
beforeEach(() => { host = document.createElement("div"); document.body.append(host); root = createRoot(host); vi.clearAllMocks(); });
afterEach(() => { act(() => root.unmount()); host.remove(); });

async function show(slug: string, display_name = "Portal") {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () => { root.render(<QueryClientProvider client={client}><PartnerPortalDeleteButton portal={{ slug, display_name }} onDeleted={onDeleted} /></QueryClientProvider>); });
}
const settle = () => act(async () => { await new Promise(resolve => setTimeout(resolve, 20)); });
const confirmButton = () => [...document.querySelectorAll<HTMLButtonElement>('[role="alertdialog"] button')].find(b => b.textContent === "Șterge definitiv")!;
async function type(value: string) {
  const input = document.querySelector<HTMLInputElement>('[role="alertdialog"] input')!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

it("butonul nu apare la portalurile integrate în cod", async () => {
  for (const id of [...STATIC_PORTALS, ...PROMOTION_CATALOGS].map(p => p.id)) {
    await show(id);
    expect(host.querySelector("button"), id).toBeNull();
  }
  await show("propertybook-ro", "PropertyBook.ro");
  expect(host.querySelector("button")?.getAttribute("aria-label")).toBe("Șterge definitiv PropertyBook.ro");
  expect(fns.summary).not.toHaveBeenCalled();
});

it("arată ce se șterge și pornește doar după identificatorul tastat exact", async () => {
  await show("portal-de-test", "Portal de test");
  await act(async () => { host.querySelector("button")!.click(); });
  await settle();
  expect(fns.summary).toHaveBeenCalledWith({ data: { slug: "portal-de-test" } });
  const text = document.querySelector('[role="alertdialog"]')!.textContent!;
  for (const line of ["Chei API2", "Chei de index1", "Webhook-uri3", "Agenții activate4", "Anunțuri selectate57"]) expect(text).toContain(line);

  expect(confirmButton().disabled).toBe(true);
  for (const wrong of ["portal-de", "Portal-de-test", "portal-de-test "]) {
    await type(wrong);
    expect(confirmButton().disabled, wrong).toBe(true);
  }
  await act(async () => { confirmButton().click(); });
  expect(fns.remove).not.toHaveBeenCalled();

  await type("portal-de-test");
  expect(confirmButton().disabled).toBe(false);
  await act(async () => { confirmButton().click(); });
  await settle();
  expect(fns.remove).toHaveBeenCalledTimes(1);
  expect(fns.remove).toHaveBeenCalledWith({ data: { slug: "portal-de-test", confirmation: "portal-de-test" } });
  expect(onDeleted).toHaveBeenCalledTimes(1);
});
