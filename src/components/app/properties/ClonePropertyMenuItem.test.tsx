// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ duplicate: vi.fn(), navigate: vi.fn(), success: vi.fn(), error: vi.fn(), mark: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: () => mocks.duplicate }));
vi.mock("@tanstack/react-router", () => ({ useNavigate: () => mocks.navigate }));
vi.mock("@/lib/property-duplicate.functions", () => ({ duplicateProperty: {} }));
vi.mock("@/components/ui/sonner", () => ({ toast: { success: mocks.success, error: mocks.error } }));
vi.mock("@/components/app/PortalTextSuggestionBanner", () => ({ markPropertyForPortalTextSuggestion: mocks.mark }));
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { ClonePropertyMenuItem, CLONE_PROPERTY_CONFIRMATION } from "./ClonePropertyMenuItem";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const cleanup of cleanups.splice(0)) await cleanup(); vi.clearAllMocks(); });
async function render() {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const element = document.createElement("div"); document.body.appendChild(element);
  const root = createRoot(element); const client = new QueryClient();
  await act(async () => root.render(<QueryClientProvider client={client}><DropdownMenu open><DropdownMenuTrigger>Acțiuni</DropdownMenuTrigger><DropdownMenuContent><ClonePropertyMenuItem propertyId="property-1" /></DropdownMenuContent></DropdownMenu></QueryClientProvider>));
  cleanups.push(async () => { await act(async () => root.unmount()); element.remove(); });
}
async function click(text: string, twice = false) {
  const item = [...document.querySelectorAll<HTMLElement>("button")].find(element => element.textContent?.trim() === text)
    ?? [...document.querySelectorAll<HTMLElement>("[role='menuitem']")].find(element => element.textContent?.trim() === text);
  if (!item) throw new Error(`Element lipsă: ${text}`);
  await act(async () => {
    item.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    if (twice) item.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });
}

describe("acțiunea comună Clonează anunțul", () => {
  it("folosește duplicateProperty, blochează dublu clic, afișează referința și deschide clona", async () => {
    let resolve!: (value: { id: string; reference: string; imagesCopied: number; documentsCopied: number }) => void;
    mocks.duplicate.mockReturnValue(new Promise(value => { resolve = value; }));
    await render(); await click("Clonează anunțul");
    expect(document.body.textContent).toContain(CLONE_PROPERTY_CONFIRMATION);
    await click("Clonează anunțul", true);
    expect(mocks.duplicate).toHaveBeenCalledTimes(1);
    expect(mocks.duplicate).toHaveBeenCalledWith({ data: { propertyId: "property-1" } });
    expect(document.body.textContent).toContain("Se clonează…");
    await act(async () => resolve({ id: "clone-1", reference: "RF-2", imagesCopied: 2, documentsCopied: 1 }));
    expect(mocks.success).toHaveBeenCalledWith("Anunț clonat: RF-2");
    expect(mocks.navigate).toHaveBeenCalledWith({ to: "/app/properties/$id", params: { id: "clone-1" } });
  });

  it("afișează exact eroarea și nu navighează", async () => {
    mocks.duplicate.mockRejectedValue(new Error("copiere refuzată"));
    await render(); await click("Clonează anunțul"); await click("Clonează anunțul");
    expect(mocks.error).toHaveBeenCalledWith("copiere refuzată");
    expect(mocks.navigate).not.toHaveBeenCalled();
  });
});
