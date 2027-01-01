// @vitest-environment jsdom
// AC3 — cardul „Proprietari noi în zona ta”: rânduri, etichete, linkuri, „Reîncearcă” la eroare, alegerea zonei,
// înălțime fixă cât „Calculator rapid” și lipsa cardului fără drept. Numai date inventate.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const mocks = vi.hoisted(() => ({ owners: vi.fn(), tree: vi.fn(), userId: "u1" }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { auth: { getSession: async () => ({ data: { session: { user: { id: mocks.userId } } } }) } } }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/home-owners.functions", () => ({ getHomeNewOwners: (input: unknown) => mocks.owners(input) }));
vi.mock("@/lib/listings.functions", () => ({ getOwnerListingPlaceTree: () => mocks.tree() }));
vi.mock("@tanstack/react-router", async () => {
  const React = await import("react");
  return {
    Link: ({ to, search, params, children, ...rest }: Record<string, unknown>) => {
      const query = search ? `?${new URLSearchParams(Object.entries(search as Record<string, unknown>).map(([key, value]) => [key, String(value)])).toString()}` : "";
      const path = String(to).replace("$id", String((params as { id?: string } | undefined)?.id ?? "$id"));
      return React.createElement("a", { href: `${path}${query}`, ...rest }, children as React.ReactNode);
    },
  };
});

import { homeOwnersZoneKey, type HomeOwnerItem, type HomeOwnersZone } from "@/lib/home-owners";
import { parseOwnerPlaces } from "@/lib/owner-places";
import { HomeOwnersCard, HomeOwnersView, type HomeOwnersViewProps } from "./HomeOwnersCard";

const NOW = new Date("2027-01-01T09:00:00Z");
const item = (id: string, over: Partial<HomeOwnerItem> = {}): HomeOwnerItem => ({
  id, type: "apartament", transaction: "Vânzare", rooms: 2, place: "Titan, Sector 3", price: 85000, currency: "EUR", surface: 54,
  image: `https://exemplu.test/${id}.jpg`, firstSeenAt: "2027-01-01T08:30:00Z", drop: null, ...over,
});
const ZONE: HomeOwnersZone = { label: "București", places: parseOwnerPlaces(JSON.stringify([{ kind: "city", county: "bucuresti", city: "bucuresti", zone: "" }])) };
const ITEMS = [
  item("a"),
  item("b", { firstSeenAt: "2026-12-20T08:00:00Z", drop: { amount: 6000, currency: "EUR" }, image: null }),
  item("c", { firstSeenAt: "2026-12-29T09:00:00Z", type: "casă", rooms: 4, place: "Pipera" }),
];

let root: ReturnType<typeof createRoot> | null = null;
function mount(node: React.ReactNode) {
  if (root) act(() => root?.unmount());
  document.body.innerHTML = "";
  const host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => root?.render(node));
}
const show = (props: Partial<HomeOwnersViewProps> = {}) =>
  mount(<HomeOwnersView state={{ kind: "ready", count24: 12, items: ITEMS }} zone={ZONE} now={NOW} onRetry={() => {}} className="hb-panel"
    zoneButton={(label, className) => <button type="button" className={className}>{label}</button>} {...props} />);
const card = () => document.querySelector<HTMLElement>('[data-testid="home-owners"]');
const rows = () => [...document.querySelectorAll<HTMLElement>("[data-owner-row]")];
const flush = async () => { for (let i = 0; i < 6; i += 1) await act(async () => { await new Promise((r) => setTimeout(r, 0)); }); };
function mountCard() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  mount(<QueryClientProvider client={client}><div data-testid="row"><section data-testid="calc" /><HomeOwnersCard className="hb-panel" /></div></QueryClientProvider>);
}

beforeEach(() => { window.localStorage.clear(); mocks.owners.mockReset(); mocks.tree.mockReset(); mocks.userId = "u1"; });
afterEach(() => { if (root) act(() => root?.unmount()); root = null; });

describe("AC3 — cardul „Proprietari noi în zona ta”", () => {
  it("antet cu titlu și numărul din ultimele 24 de ore; la zero scrie „niciunul de ieri”", () => {
    show();
    expect(card()?.querySelector("h2")?.textContent).toBe("Proprietari noi în zona ta");
    expect(document.querySelector('[data-testid="home-owners-count"]')?.textContent).toBe("12 de ieri");
    show({ state: { kind: "ready", count24: 0, items: ITEMS } });
    expect(document.querySelector('[data-testid="home-owners-count"]')?.textContent).toBe("niciunul de ieri");
  });

  it("trei rânduri în ordinea primită, fiecare cu tip și zonă, preț, suprafață, vechime, etichetă și „Vezi”", () => {
    show();
    expect(rows().map((row) => row.dataset.ownerRow)).toEqual(["a", "b", "c"]);
    const first = rows()[0]!;
    expect(first.textContent).toContain("Apartament 2 camere · Titan, Sector 3");
    expect(first.textContent?.replace(/\s/g, " ")).toContain("85.000 EUR");
    expect(first.textContent).toContain("54 m²");
    expect(first.textContent).toContain("Apărut acum 30 de minute");
    expect(first.querySelector('[data-owner-tag="new"]')?.textContent).toBe("Nou");
    expect(first.querySelector("img")?.getAttribute("src")).toBe("https://exemplu.test/a.jpg");
    expect(rows()[2]?.textContent).toContain("Casă 4 camere · Pipera");
  });

  it("anunțul ieftinit arată scăderea de preț în locul etichetei „Nou”; fără poză apare pictograma", () => {
    show();
    const second = rows()[1]!;
    expect(second.querySelector('[data-owner-tag="drop"]')?.textContent).toBe("Preț scăzut cu −6.000 €");
    expect(second.querySelector('[data-owner-tag="new"]')).toBeNull();
    expect(second.querySelector("img")).toBeNull();
    expect(second.querySelector("[data-owner-thumb]")?.getAttribute("data-owner-thumb")).toBe("icon");
  });

  it("„Nou” pulsează o singură dată numai la anunțul apărut în ultima oră; rândurile intră pe rând", () => {
    show();
    expect(rows()[0]?.querySelector('[data-owner-tag="new"]')?.classList.contains("badge-pulse")).toBe(true);
    expect(rows()[2]?.querySelector('[data-owner-tag="new"]')?.classList.contains("badge-pulse")).toBe(false);
    expect(rows().every((row) => row.classList.contains("anim-in"))).toBe(true);
    expect(rows().map((row) => row.style.getPropertyValue("--delay"))).toEqual([...new Set(rows().map((row) => row.style.getPropertyValue("--delay")))]);
    const css = readFileSync(resolve("src/styles.css"), "utf8");
    const reduced = css.slice(css.indexOf("prefers-reduced-motion: reduce"));
    expect(css).toMatch(/\.badge-pulse \{ animation: badge-pulse [^;]* 1; \}/);
    expect(reduced).toMatch(/\.anim-in[^{]*\{ animation: none !important; \}/);
    expect(css).toMatch(/\.msg-in, \.badge-pulse \{ animation: none;/);
  });

  it("„Vezi” duce la anunț în modul, „Vezi toți” la lista cu aceeași zonă și cele mai noi întâi", () => {
    show();
    const see = rows().map((row) => row.querySelector("a")!);
    expect(see.map((a) => a.textContent)).toEqual(["Vezi", "Vezi", "Vezi"]);
    expect(see.map((a) => a.getAttribute("href"))).toEqual(["/app/anunturi-particulari/a", "/app/anunturi-particulari/b", "/app/anunturi-particulari/c"]);
    expect(see[0]?.getAttribute("aria-label")).toBe("Vezi anunțul: Apartament 2 camere, Titan, Sector 3");
    const all = document.querySelector<HTMLAnchorElement>('[data-testid="home-owners-all"]')!;
    expect(all.textContent).toBe("Vezi toți →");
    const url = new URL(all.getAttribute("href")!, "https://exemplu.test");
    expect(url.pathname).toBe("/app/anunturi-particulari");
    expect(url.searchParams.get("sortare")).toBe("newest");
    expect(parseOwnerPlaces(url.searchParams.get("locuri")!)).toEqual(ZONE.places);
  });

  it("o citire eșuată arată „Reîncearcă”, nu zero", () => {
    const onRetry = vi.fn();
    show({ state: { kind: "error" }, onRetry });
    expect(card()?.textContent).toContain("Anunțurile nu s-au putut încărca.");
    expect(document.querySelector('[data-testid="home-owners-count"]')).toBeNull();
    expect(card()?.textContent).not.toContain("niciunul");
    const retry = [...document.querySelectorAll("button")].find((b) => b.textContent === "Reîncearcă")!;
    act(() => retry.click());
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("fără zonă cunoscută cardul cere alegerea ei; fără anunțuri spune asta, cu „Schimbă zona” la îndemână", () => {
    show({ state: { kind: "zone" }, zone: null });
    expect(card()?.textContent).toContain("Alege zona în care lucrezi");
    expect([...document.querySelectorAll("button")].map((b) => b.textContent)).toEqual(["Alege zona"]);
    expect(rows()).toHaveLength(0);
    show({ state: { kind: "ready", count24: 0, items: [] } });
    expect(card()?.textContent).toContain("Niciun anunț nou sau ieftinit în ultimele 7 zile în zona aleasă.");
    expect([...document.querySelectorAll("button")].map((b) => b.textContent)).toEqual(["Schimbă zona"]);
    expect(document.querySelector('[data-testid="home-owners-zone"]')?.textContent).toBe("București");
  });

  it("înălțimea rămâne fixă, aceeași ca la „Calculator rapid”, în orice stare", () => {
    const calculator = readFileSync(resolve("src/components/app/dashboard/HomeCalculatorCard.tsx"), "utf8");
    expect(calculator).toContain("@[22rem]:h-[344px]");
    const states: HomeOwnersViewProps["state"][] = [{ kind: "loading" }, { kind: "error" }, { kind: "zone" }, { kind: "ready", count24: 0, items: [] }, { kind: "ready", count24: 3, items: ITEMS }];
    for (const state of states) {
      show({ state });
      const body = document.querySelector<HTMLElement>("[data-owners-body]")!;
      expect(body.className).toContain("@[22rem]:h-[344px]");
      expect(body.className).toContain("@[22rem]:overflow-hidden");
      expect(card()?.className).toContain("@container");
      expect(card()?.className).toContain("hb-panel");
    }
    // Un titlu lung nu mărește rândul pe calculator: o singură linie, tăiată.
    show({ state: { kind: "ready", count24: 3, items: [item("x", { place: "Un cartier cu un nume foarte, foarte lung, Sectorul cu nume lung" }), ...ITEMS.slice(0, 2)] } });
    expect(rows()[0]?.querySelector("p")?.className).toContain("@[22rem]:line-clamp-1");
    expect(document.querySelector("ul")?.className).toContain("@[22rem]:grid-rows-3");
  });
});

describe("AC3 — cardul legat de citire", () => {
  it("fără drept la „Anunțuri particulari” cardul nu apare, iar „Calculator rapid” rămâne singur pe rând", async () => {
    mocks.owners.mockResolvedValue({ allowed: false });
    mountCard();
    await flush();
    expect(card()).toBeNull();
    expect(document.querySelector('[data-testid="row"]')?.children).toHaveLength(1);
    const dashboard = readFileSync(resolve("src/components/app/dashboard/HomeDashboard.tsx"), "utf8");
    expect(dashboard).toContain("lg:[&>:only-child]:col-span-2");
  });

  it("până la prima alegere cere localitatea agenției; după aceea trimite zona ținută minte pentru acel utilizator", async () => {
    mocks.owners.mockResolvedValue({ allowed: true, needsZone: false, zone: ZONE, count24: 2, items: ITEMS });
    mountCard();
    await flush();
    expect(mocks.owners).toHaveBeenLastCalledWith({ data: {} });
    expect(document.querySelector('[data-testid="home-owners-zone"]')?.textContent).toBe("București");
    expect(rows()).toHaveLength(3);

    const titan = parseOwnerPlaces(JSON.stringify([{ kind: "neighborhood", county: "bucuresti", city: "bucuresti", zone: "sector 3", neighborhood: "titan" }]));
    window.localStorage.setItem(homeOwnersZoneKey("u2"), JSON.stringify({ label: "Titan — Sector 3", places: titan }));
    mocks.owners.mockClear();
    mountCard();
    await flush();
    expect(mocks.owners).toHaveBeenLastCalledWith({ data: {} });

    mocks.userId = "u2";
    mocks.owners.mockClear();
    mocks.owners.mockResolvedValue({ allowed: true, needsZone: false, zone: null, count24: 1, items: ITEMS.slice(0, 1) });
    mountCard();
    await flush();
    expect(mocks.owners).toHaveBeenLastCalledWith({ data: { places: titan } });
    expect(document.querySelector('[data-testid="home-owners-zone"]')?.textContent).toBe("Titan — Sector 3");
    const all = new URL(document.querySelector('[data-testid="home-owners-all"]')!.getAttribute("href")!, "https://exemplu.test");
    expect(parseOwnerPlaces(all.searchParams.get("locuri")!)).toEqual(titan);
  });

  it("citirea eșuată arată „Reîncearcă”, iar apăsarea citește din nou", async () => {
    mocks.owners.mockRejectedValueOnce(new Error("Anunțurile nu s-au putut încărca. Reîncearcă."));
    mountCard();
    await flush();
    expect(card()?.dataset.state).toBe("error");
    mocks.owners.mockResolvedValue({ allowed: true, needsZone: false, zone: ZONE, count24: 5, items: ITEMS });
    const retry = [...document.querySelectorAll("button")].find((b) => b.textContent === "Reîncearcă")!;
    await act(async () => { retry.click(); });
    await flush();
    expect(card()?.dataset.state).toBe("ready");
    expect(document.querySelector('[data-testid="home-owners-count"]')?.textContent).toBe("5 de ieri");
  });

  it("„Schimbă zona” deschide alegerea de localități și zone a modulului și abia atunci citește localitățile", async () => {
    mocks.owners.mockResolvedValue({ allowed: true, needsZone: false, zone: ZONE, count24: 2, items: ITEMS });
    mocks.tree.mockResolvedValue([["bucuresti", "sector 3", "titan", "București", null, "Titan", 7], ["cluj", "cluj-napoca", "", "Cluj", "Cluj-Napoca", null, 4]]);
    mountCard();
    await flush();
    expect(mocks.tree).not.toHaveBeenCalled();
    const change = [...document.querySelectorAll("button")].find((b) => b.textContent === "Schimbă zona")!;
    await act(async () => { change.click(); });
    await flush();
    expect(mocks.tree).toHaveBeenCalledTimes(1);
    const dialog = document.querySelector('[role="dialog"]')!;
    expect(dialog.textContent).toContain("Localități și zone");
    expect(dialog.querySelector('[data-testid="owner-places-list"]')?.textContent).toContain("Cluj");
  });
});
