// @vitest-environment jsdom
import { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { readFileSync } from "node:fs";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ duplicate: vi.fn(), navigate: vi.fn(), success: vi.fn(), error: vi.fn(), mark: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: () => mocks.duplicate }));
vi.mock("@tanstack/react-router", () => ({ useNavigate: () => mocks.navigate }));
vi.mock("@/lib/property-duplicate.functions", () => ({ duplicateProperty: {} }));
vi.mock("@/components/ui/sonner", () => ({ toast: { success: mocks.success, error: mocks.error } }));
vi.mock("@/components/app/PortalTextSuggestionBanner", () => ({ markPropertyForPortalTextSuggestion: mocks.mark }));
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { ClonePropertyDialog, ClonePropertyMenuItem, CLONE_PROPERTY_CONFIRMATION } from "./ClonePropertyMenuItem";

/** Ca în pagini: meniu real (necontrolat), cu starea și dialogul în afara lui. */
function Host() {
  const [target, setTarget] = useState<string | null>(null);
  return <>
    <DropdownMenu>
      <DropdownMenuTrigger>Acțiuni</DropdownMenuTrigger>
      <DropdownMenuContent><ClonePropertyMenuItem onRequest={() => setTarget("property-1")} /></DropdownMenuContent>
    </DropdownMenu>
    <ClonePropertyDialog propertyId={target} onClose={() => setTarget(null)} />
  </>;
}

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const cleanup of cleanups.splice(0)) await cleanup(); vi.clearAllMocks(); });
const settle = () => act(async () => { await new Promise(resolve => setTimeout(resolve, 50)); });
const dialogVisible = () => Boolean(document.querySelector("[role='alertdialog']")) && Boolean(document.body.textContent?.includes(CLONE_PROPERTY_CONFIRMATION));
const menuOpen = () => Boolean(document.querySelector("[role='menu']"));

async function openFromMenu() {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const element = document.createElement("div"); document.body.appendChild(element);
  const root = createRoot(element);
  await act(async () => root.render(<QueryClientProvider client={new QueryClient()}><Host /></QueryClientProvider>));
  cleanups.push(async () => { await act(async () => root.unmount()); element.remove(); });
  const trigger = [...document.querySelectorAll<HTMLElement>("button")].find(button => button.textContent === "Acțiuni");
  if (!trigger) throw new Error("Butonul meniului lipsește.");
  await act(async () => { trigger.focus(); trigger.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })); });
  const item = [...document.querySelectorAll<HTMLElement>("[role='menuitem']")].find(element => element.textContent?.trim() === "Clonează anunțul");
  if (!item) throw new Error("„Clonează anunțul” lipsește din meniu.");
  await act(async () => { item.dispatchEvent(new MouseEvent("click", { bubbles: true })); });
  // Meniul se închide și își demontează conținutul; dialogul trebuie să rămână.
  await settle();
}
async function clickConfirm(twice = false) {
  const button = [...document.querySelectorAll<HTMLElement>("[role='alertdialog'] button")].find(element => element.textContent?.trim() === "Clonează anunțul");
  if (!button) throw new Error("Butonul de confirmare lipsește.");
  await act(async () => {
    button.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    if (twice) button.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });
}

describe("acțiunea comună Clonează anunțul", () => {
  it("din meniu, dialogul de confirmare apare și rămâne deschis după închiderea meniului", async () => {
    await openFromMenu();
    expect(menuOpen()).toBe(false);
    expect(dialogVisible()).toBe(true);
    await settle();
    expect(dialogVisible()).toBe(true);
    expect(mocks.duplicate).not.toHaveBeenCalled();
  });

  it("confirmarea apelează duplicateProperty o singură dată, afișează referința și deschide clona", async () => {
    let resolve!: (value: { id: string; reference: string; imagesCopied: number; documentsCopied: number }) => void;
    mocks.duplicate.mockReturnValue(new Promise(value => { resolve = value; }));
    await openFromMenu();
    await clickConfirm(true);
    expect(mocks.duplicate).toHaveBeenCalledTimes(1);
    expect(mocks.duplicate).toHaveBeenCalledWith({ data: { propertyId: "property-1" } });
    expect(document.body.textContent).toContain("Se clonează…");
    await act(async () => resolve({ id: "clone-1", reference: "RF-2", imagesCopied: 2, documentsCopied: 1 }));
    await settle();
    expect(mocks.duplicate).toHaveBeenCalledTimes(1);
    expect(mocks.success).toHaveBeenCalledWith("Anunț clonat: RF-2");
    expect(mocks.navigate).toHaveBeenCalledTimes(1);
    expect(mocks.navigate).toHaveBeenCalledWith({ to: "/app/properties/$id", params: { id: "clone-1" } });
    expect(dialogVisible()).toBe(false);
  });

  it("la eroare afișează exact mesajul, nu navighează și lasă dialogul deschis pentru reîncercare", async () => {
    mocks.duplicate.mockRejectedValue(new Error("copiere refuzată"));
    await openFromMenu();
    await clickConfirm();
    await settle();
    expect(mocks.error).toHaveBeenCalledWith("copiere refuzată");
    expect(mocks.navigate).not.toHaveBeenCalled();
    expect(dialogVisible()).toBe(true);
  });

  it.each(["src/routes/_authenticated/app.properties.index.tsx", "src/routes/_authenticated/app.properties.$id.tsx"])("%s: dialogul este randat în afara meniului", file => {
    const source = readFileSync(file, "utf8");
    expect(source).toContain("<ClonePropertyMenuItem onRequest=");
    const dialogAt = source.indexOf("<ClonePropertyDialog ");
    expect(dialogAt).toBeGreaterThan(-1);
    expect(source.indexOf("<ClonePropertyDialog ", dialogAt + 1)).toBe(-1);
    // Ultimul meniu deschis înaintea dialogului este deja închis.
    expect(source.lastIndexOf("</DropdownMenuContent>", dialogAt)).toBeGreaterThan(source.lastIndexOf("<DropdownMenuContent", dialogAt));
  });
});
