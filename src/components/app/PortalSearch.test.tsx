// @vitest-environment jsdom
// CP1: câmpul de căutare comun listelor de portaluri.
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { PortalSearchEmpty, PortalSearchField, usePortalSearch } from "./PortalSearch";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });

const NAMES = ["Storia.ro + OLX.ro", "Publi24.ro + Romimo.ro", "cauta.ro", "DealAlert", "Imobiliare.ro", "HomeZZ", "Vumsi"];
function List({ count = NAMES.length, onQuery }: { count?: number; onQuery?: (q: string) => void }) {
  const items = NAMES.slice(0, count).map((name, i) => ({ id: `p${i}`, name }));
  const search = usePortalSearch(items, (p) => p);
  onQuery?.(search.query);
  return <div>
    <PortalSearchField {...search.field} />
    {search.empty ? <PortalSearchEmpty onReset={search.clear} /> : null}
    <ul>{search.visible.map((p) => <li key={p.id}>{p.name}</li>)}</ul>
  </div>;
}
function InDialog({ onOpenChange }: { onOpenChange: (open: boolean) => void }) {
  const [open, setOpen] = useState(true);
  return <Dialog open={open} onOpenChange={(next) => { onOpenChange(next); setOpen(next); }}><DialogContent><DialogTitle>Portaluri</DialogTitle><DialogDescription>Listă</DialogDescription><List /></DialogContent></Dialog>;
}

let root: Root | undefined;
let container: HTMLDivElement | undefined;
async function render(node: React.ReactNode) {
  container = document.createElement("div"); document.body.append(container); root = createRoot(container);
  await act(async () => { root?.render(node); });
}
const input = () => document.querySelector<HTMLInputElement>("[data-portal-search] input");
const rows = () => [...document.querySelectorAll("li")].map((li) => li.textContent);
async function type(value: string) {
  const el = input()!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
async function escape(target: Element = input()!) {
  let event!: KeyboardEvent;
  await act(async () => { event = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }); target.dispatchEvent(event); });
  return event;
}
const button = (label: string) => [...document.querySelectorAll("button")].find((b) => b.getAttribute("aria-label") === label || b.textContent?.trim() === label);

afterEach(() => { act(() => root?.unmount()); container?.remove(); document.body.innerHTML = ""; });

it("câmpul are text, etichetă pentru cititoare și filtrează pe loc", async () => {
  await render(<List />);
  expect(input()?.placeholder).toBe("Caută un portal");
  expect(document.querySelector(`label[for="${input()!.id}"]`)?.textContent).toBe("Caută un portal");
  expect(document.querySelector('[role="search"]')).toBeTruthy();
  expect(button("Golește căutarea")).toBeUndefined();
  await type("olx");
  expect(rows()).toEqual(["Storia.ro + OLX.ro"]);
  await act(async () => { button("Golește căutarea")!.click(); });
  expect(input()!.value).toBe("");
  expect(rows()).toHaveLength(7);
});

it("fără rezultat: „Niciun portal găsit” și „Arată toate”", async () => {
  await render(<List />);
  await type("zzz");
  expect(rows()).toEqual([]);
  expect(document.querySelector("[data-portal-search-empty]")?.textContent).toContain("Niciun portal găsit");
  await act(async () => { button("Arată toate")!.click(); });
  expect(rows()).toHaveLength(7);
  expect(document.querySelector("[data-portal-search-empty]")).toBeNull();
});

it("sub 6 portaluri câmpul lipsește și lista rămâne întreagă", async () => {
  await render(<List count={5} />);
  expect(input()).toBeNull();
  expect(rows()).toHaveLength(5);
  act(() => root?.unmount()); container?.remove();
  await render(<List count={6} />);
  expect(input()).toBeTruthy();
});

it("Escape golește câmpul", async () => {
  await render(<List />);
  await type("cauta");
  const event = await escape();
  expect(event.defaultPrevented).toBe(true);
  expect(input()!.value).toBe("");
  // Fără text, Escape nu mai este oprit.
  expect((await escape()).defaultPrevented).toBe(false);
});

it("în dialog, prima apăsare pe Escape golește căutarea, a doua închide dialogul", async () => {
  const changes: boolean[] = [];
  await render(<InDialog onOpenChange={(open) => changes.push(open)} />);
  await type("publi24");
  expect(rows()).toEqual(["Publi24.ro + Romimo.ro"]);
  // Și când focusul este pe alt element din dialog.
  await escape(document.querySelector('[role="dialog"]')!);
  expect(changes).toEqual([]);
  expect(input()!.value).toBe("");
  expect(rows()).toHaveLength(7);
  await escape();
  expect(changes).toEqual([false]);
});

it("căutarea se golește la remontare (ecran închis și redeschis)", async () => {
  await render(<List />);
  await type("olx");
  act(() => root?.unmount()); container?.remove();
  await render(<List />);
  expect(input()!.value).toBe("");
});
