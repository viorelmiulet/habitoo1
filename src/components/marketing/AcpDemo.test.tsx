// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { ACP_DEMO, ACP_DEMO_STEPS, AcpDemo } from "./AcpDemo";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const css = readFileSync("src/styles.css", "utf8");
const publicCss = css.slice(css.indexOf("/* motion-public:start"), css.indexOf("/* motion-public:end */"));
const reducedCss = publicCss.slice(publicCss.indexOf("@media (prefers-reduced-motion: reduce)"));
const route = readFileSync("src/routes/analiza-comparativa-de-piata.tsx", "utf8");
const text = (html: string) => html.replace(/<!-- -->/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

let reduced = false;
let seen: ((entries: { isIntersecting: boolean }[]) => void) | null = null;
let root: ReturnType<typeof createRoot> | null = null;
let host: HTMLElement;

beforeEach(() => {
  reduced = false;
  seen = null;
  window.matchMedia = ((query: string) => ({ matches: reduced && query.includes("reduce"), addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
  vi.stubGlobal("IntersectionObserver", class {
    constructor(cb: (entries: { isIntersecting: boolean }[]) => void) { seen = cb; }
    observe() {}
    disconnect() {}
  });
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

const mount = () => act(async () => root!.render(<AcpDemo />));
const tour = () => host.querySelector(".demo-tour")!;
const screen = () => host.querySelector(".demo-screen")!;
const replay = () => [...host.querySelectorAll("button")].find((b) => b.textContent?.includes("Rulează din nou"))!;
const at = (el: Element | null | undefined) => Number((el as HTMLElement).style.getPropertyValue("--i"));
const byText = (needle: string) => [...screen().querySelectorAll<HTMLElement>("[style]")].filter((el) => el.textContent?.includes(needle)).at(-1);

describe("Demonstrația ACP — HTML de server", () => {
  const html = renderToString(<AcpDemo />);
  const plain = text(html);

  it("conține pașii, adresa, camerele, comparabilele, intervalul cu cele trei etichete și raportul", () => {
    expect(ACP_DEMO.zones).toEqual(["sub piață", "în piață", "peste piață"]);
    expect(ACP_DEMO.report).toBe("Raport PDF gata");
    for (const part of [...ACP_DEMO_STEPS, ACP_DEMO.address, ACP_DEMO.rooms, ACP_DEMO.subject, ACP_DEMO.found, ACP_DEMO.range, ...ACP_DEMO.zones, ACP_DEMO.report, "Rulează din nou"]) {
      expect(plain).toContain(part);
    }
    expect(html.match(/acp-demo-dot/g)).toHaveLength(6);
    expect(html).toContain("demo-fill");
    expect(html).not.toContain("data-play=");
    expect(html).not.toContain("anim-wait");
  });

  it("nu are nicio cifră de preț: singura cifră din ecran este numărul de camere", () => {
    const screenHtml = html.slice(html.indexOf(">", html.indexOf('class="demo-screen')) + 1);
    const shown = text(screenHtml);
    expect(shown).not.toMatch(/€|\beur\b|\blei\b|\bron\b|%|\/\s*mp/i);
    expect(shown.match(/\d+/g)).toEqual(["2"]);
  });

  it("pagina așază demonstrația după copertă și pași, înaintea textului pe larg", () => {
    expect(route.indexOf("<AcpDemo />")).toBeGreaterThan(route.indexOf("<ModulePageView"));
    expect(route.indexOf("<AcpDemo />")).toBeGreaterThan(route.indexOf("benefits={"));
    expect(route).not.toContain("PublicPhotoHeading");
    const view = readFileSync("src/components/marketing/ModulePageView.tsx", "utf8");
    expect(view.indexOf("{children}")).toBeGreaterThan(view.indexOf("<Steps"));
    expect(view.indexOf("{children}")).toBeLessThan(view.indexOf("<Prose"));
  });
});

describe("Demonstrația ACP — după încărcare", () => {
  it("pașii vin în ordine: adresă, camere, comparabile pe rând, bară, etichetă, raport", async () => {
    await mount();
    expect(tour().getAttribute("data-play")).toBe("true");
    const dots = [...host.querySelectorAll(".acp-demo-dot")].map(at);
    expect(dots).toEqual([...dots].sort((a, b) => a - b));
    expect(new Set(dots).size).toBe(6);
    const order = [at(byText(ACP_DEMO.address)), at(byText(ACP_DEMO.rooms)), dots[0]!, dots[5]!, at(host.querySelector(".demo-fill")), at(byText("în piață")), at(byText(ACP_DEMO.report))];
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(new Set(order).size).toBe(order.length);
  });

  it("„Rulează din nou” repornește demonstrația", async () => {
    await mount();
    const before = screen();
    act(() => replay().click());
    expect(screen()).not.toBe(before);
    expect(tour().getAttribute("data-play")).toBe("true");
  });

  it("stă pe loc în afara ecranului și la focus", async () => {
    await mount();
    act(() => seen!([{ isIntersecting: false }]));
    expect(tour().getAttribute("data-hold")).toBe("true");
    act(() => seen!([{ isIntersecting: true }]));
    expect(tour().getAttribute("data-hold")).toBeNull();
    act(() => { replay().focus(); });
    expect(tour().getAttribute("data-hold")).toBe("true");
    expect(publicCss).toMatch(/\.demo-tour\[data-hold="true"\] :is\([^)]*\.demo-fill[^)]*\) \{ animation-play-state: paused !important; \}/);
  });
});

describe("Demonstrația ACP — mișcare redusă", () => {
  it("arată direct starea finală și nu pornește nici la „Rulează din nou”", async () => {
    reduced = true;
    await mount();
    expect(tour().getAttribute("data-play")).toBeNull();
    expect(text(host.innerHTML)).toContain(ACP_DEMO.report);
    const before = screen();
    act(() => replay().click());
    expect(screen()).toBe(before);
    expect(tour().getAttribute("data-play")).toBeNull();
  });

  it("bara se umple doar prin scaleX și e oprită din CSS", () => {
    expect(publicCss).toContain('.demo-fill { animation: demo-progress var(--dur-slow) var(--ease-out) calc(var(--i, 0) * var(--dur-fast)) both; }');
    expect(publicCss).toContain("@keyframes demo-progress { from { transform: scaleX(0); } }");
    expect(reducedCss).toContain(".demo-tour .demo-screen :is(.demo-lit, .demo-fill) { animation: none !important; }");
    expect(reducedCss).toContain(".motion-toggle { display: none; }");
  });
});
