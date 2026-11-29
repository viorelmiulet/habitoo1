// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ duplicate: vi.fn(), navigate: vi.fn(), success: vi.fn(), error: vi.fn(), loading: vi.fn(() => "clone-progress"), dismiss: vi.fn(), mark: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: () => mocks.duplicate }));
vi.mock("@tanstack/react-router", () => ({ useNavigate: () => mocks.navigate }));
vi.mock("@/lib/property-duplicate.functions", () => ({ duplicateProperty: {} }));
vi.mock("@/components/ui/sonner", () => ({ toast: { success: mocks.success, error: mocks.error, loading: mocks.loading, dismiss: mocks.dismiss } }));
vi.mock("@/components/app/PortalTextSuggestionBanner", () => ({ markPropertyForPortalTextSuggestion: mocks.mark }));
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { ClonePropertyMenuItem, useCloneProperty } from "./ClonePropertyMenuItem";

/** Same page-owned hook and unmounting menu as both property pages. */
function Host() {
  const cloneProperty = useCloneProperty();
  return <DropdownMenu>
    <DropdownMenuTrigger>Acțiuni</DropdownMenuTrigger>
    <DropdownMenuContent><ClonePropertyMenuItem onRequest={() => cloneProperty("property-1")} /></DropdownMenuContent>
  </DropdownMenu>;
}

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const cleanup of cleanups.splice(0)) await cleanup(); vi.clearAllMocks(); });
const settle = () => act(async () => { await new Promise(resolve => setTimeout(resolve, 50)); });
const noDialog = () => expect(document.querySelector("[role='dialog'], [role='alertdialog']")).toBeNull();

async function mount() {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const element = document.createElement("div"); document.body.appendChild(element);
  const root = createRoot(element);
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  await act(async () => root.render(<QueryClientProvider client={client}><Host /></QueryClientProvider>));
  cleanups.push(async () => { await act(async () => root.unmount()); client.clear(); element.remove(); });
}
async function selectFromMenu(twice = false) {
  const trigger = [...document.querySelectorAll<HTMLElement>("button")].find(button => button.textContent === "Acțiuni");
  if (!trigger) throw new Error("Butonul meniului lipsește.");
  await act(async () => { trigger.focus(); trigger.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })); });
  const item = [...document.querySelectorAll<HTMLElement>("[role='menuitem']")].find(element => element.textContent?.trim() === "Clonează anunțul");
  if (!item) throw new Error("„Clonează anunțul” lipsește din meniu.");
  await act(async () => {
    item.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    if (twice) item.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });
  await settle();
}
function pendingClone() {
  let resolve: ((value: { id: string; reference: string }) => void) | undefined;
  mocks.duplicate.mockReturnValue(new Promise<{ id: string; reference: string }>(done => { resolve = done; }));
  return async () => {
    if (!resolve) throw new Error("Clonarea nu a pornit.");
    const finish = resolve;
    await act(async () => finish({ id: "clone-1", reference: "RF-2" }));
    await settle();
  };
}

describe("clonarea directă din meniu", () => {
  it("un click pornește o singură clonare fără dialog și deschide clona după închiderea meniului", async () => {
    const finish = pendingClone();
    await mount();
    await selectFromMenu();
    expect(document.querySelector("[role='menu']")).toBeNull();
    noDialog();
    expect(mocks.duplicate).toHaveBeenCalledTimes(1);
    expect(mocks.duplicate).toHaveBeenCalledWith({ data: { propertyId: "property-1" } });
    expect(mocks.loading).toHaveBeenCalledTimes(1);
    expect(mocks.loading).toHaveBeenCalledWith("Se clonează…");
    expect(mocks.dismiss).not.toHaveBeenCalled();
    expect(mocks.navigate).not.toHaveBeenCalled();
    await finish();
    expect(mocks.success).toHaveBeenCalledWith("Anunț clonat: RF-2");
    expect(mocks.mark).toHaveBeenCalledWith("clone-1");
    expect(mocks.navigate).toHaveBeenCalledTimes(1);
    expect(mocks.navigate).toHaveBeenCalledWith({ to: "/app/properties/$id", params: { id: "clone-1" } });
    expect(mocks.dismiss).toHaveBeenCalledWith("clone-progress");
    noDialog();
  });

  it("dublu clic și o nouă selecție în timpul clonării nu creează două clone", async () => {
    const finish = pendingClone();
    await mount();
    await selectFromMenu(true);
    await selectFromMenu();
    expect(mocks.duplicate).toHaveBeenCalledTimes(1);
    expect(mocks.loading).toHaveBeenCalledTimes(1);
    noDialog();
    await finish();
    expect(mocks.duplicate).toHaveBeenCalledTimes(1);
    expect(mocks.navigate).toHaveBeenCalledTimes(1);
  });

  it("la eroare afișează mesajul exact, închide progresul și nu deschide o clonă", async () => {
    mocks.duplicate.mockRejectedValue(new Error("copiere refuzată"));
    await mount();
    await selectFromMenu();
    expect(mocks.duplicate).toHaveBeenCalledTimes(1);
    expect(mocks.error).toHaveBeenCalledWith("copiere refuzată");
    expect(mocks.dismiss).toHaveBeenCalledWith("clone-progress");
    expect(mocks.navigate).not.toHaveBeenCalled();
    expect(mocks.success).not.toHaveBeenCalled();
    noDialog();
  });

  it("eliberează blocarea după eroare pentru o apăsare nouă", async () => {
    mocks.duplicate.mockRejectedValueOnce(new Error("copiere refuzată"));
    await mount();
    await selectFromMenu();
    mocks.duplicate.mockResolvedValueOnce({ id: "clone-2", reference: "RF-3" });
    await selectFromMenu();
    expect(mocks.duplicate).toHaveBeenCalledTimes(2);
    expect(mocks.navigate).toHaveBeenCalledTimes(1);
    expect(mocks.navigate).toHaveBeenCalledWith({ to: "/app/properties/$id", params: { id: "clone-2" } });
    noDialog();
  });
});
