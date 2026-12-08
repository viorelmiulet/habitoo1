// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, to, params }: { children: ReactNode; to: string; params?: { slug?: string } }) => <a href={to.replace("$slug", params?.slug ?? "")}>{children}</a>,
}));

import { CountedTitle, INTEGRATION_MAP_ORDER, IntegrationsIllustration } from "./IntegrationsIllustration";
import { IntegrationsOverview } from "./IntegrationsOverview";
import { activationSteps, PortalActivationDemo } from "./PortalActivationDemo";
import { INTEGRATION_OVERVIEW } from "@/lib/portals/integration-overview";
import { INTEGRATION_PAGES, portalsLabel } from "@/lib/portals/integration-pages";
import { getPortalDefinition } from "@/lib/portals/registry";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const css = readFileSync("src/styles.css", "utf8");
const publicCss = css.slice(css.indexOf("/* motion-public:start"), css.indexOf("/* motion-public:end */"));
const reducedCss = publicCss.slice(publicCss.indexOf("@media (prefers-reduced-motion: reduce)"));
const text = (html: string) => html.replace(/<!-- -->/g, "").replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ");
const page = INTEGRATION_PAGES[0]!;
const demo = <PortalActivationDemo name={page.name} text={page.activationText} logo={<img src="/logo.png" alt="" />} />;

let reduced = false;
let root: ReturnType<typeof createRoot> | null = null;
let host: HTMLElement;

beforeEach(() => {
  reduced = false;
  window.matchMedia = ((query: string) => ({ matches: reduced && query.includes("reduce"), addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
  vi.stubGlobal("IntersectionObserver", class { observe() {} disconnect() {} });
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

const mount = (node: ReactNode) => act(async () => root!.render(node));
const replay = () => [...host.querySelectorAll("button")].find((b) => b.textContent?.includes("Rulează din nou"))!;
const step = (el: Element) => Number((el as HTMLElement).style.getPropertyValue("--i"));

describe("/integrari — HTML de server", () => {
  it("antetul are fișa, liniile și siglele cu numele portalurilor, în starea finală", () => {
    const html = renderToString(<IntegrationsIllustration />);
    expect(INTEGRATION_MAP_ORDER).toHaveLength(8);
    for (const id of INTEGRATION_MAP_ORDER) {
      expect(text(html)).toContain(getPortalDefinition(id)!.display_name);
    }
    expect(html.match(/<img /g)!.length).toBeGreaterThanOrEqual(INTEGRATION_MAP_ORDER.length + 1);
    expect(html.match(/class="draw-line integration-wire/g)).toHaveLength(8);
    expect(html).toContain("Apartament 2 camere · 73.000 €");
    expect(html).not.toContain("data-play=");
    expect(html).not.toContain("draw-line--in");
    expect(html).not.toContain("anim-wait");
  });

  it("grila are sigla și numele fiecărui portal, pe rânduri de câte trei, cu ridicare la hover", () => {
    const html = renderToString(<IntegrationsOverview />);
    const plain = text(html);
    for (const item of INTEGRATION_OVERVIEW) {
      expect(plain).toContain(item.name);
      for (const id of item.logoIds) expect(html).toContain(`alt="Logo ${id}"`);
    }
    const delays = [...html.matchAll(/<li class="flex min-w-0" data-integration="[^"]+" style="--delay:(\d+)ms"/g)].map((m) => Number(m[1]));
    expect(delays).toHaveLength(INTEGRATION_OVERVIEW.length);
    expect(new Set(delays)).toEqual(new Set([0, 70, 140]));
    expect(html.match(/class="lift /g)).toHaveLength(INTEGRATION_OVERVIEW.length);
    expect(html).not.toContain("anim-wait");
    expect(html).not.toContain("anim-in");
  });

  it("titlul păstrează textul întreg, cu numărul de portaluri", () => {
    const title = `Integrări cu ${portalsLabel(34)} imobiliare din România`;
    const html = renderToString(<h1><CountedTitle title={title} count={34} /></h1>);
    expect(html.replace(/<!-- -->/g, "").replace(/<[^>]+>/g, "")).toBe(title);
    expect(html).toContain("data-count-up");
  });

  it("pagina unui portal are pașii de activare, numele și bifa „Publicat”", () => {
    for (const p of INTEGRATION_PAGES) expect(activationSteps(p.activationText).join(" ")).toBe(p.activationText);
    const steps = activationSteps(page.activationText);
    expect(steps.length).toBeGreaterThan(1);
    const html = renderToString(demo);
    const plain = text(html);
    for (const part of [...steps, page.name, "Publicat", "Rulează din nou"]) expect(plain).toContain(part);
    expect(plain).not.toMatch(/\d\s*(€|lei|EUR)/);
    expect(html).not.toContain("data-play=");
  });
});

describe("/integrari — după încărcare", () => {
  it("portalurile se aprind pe rând, cu Imobiliare.ro ultimul, iar „Rulează din nou” repornește", async () => {
    await mount(<IntegrationsIllustration />);
    const tour = host.querySelector(".demo-tour")!;
    expect(tour.getAttribute("data-play")).toBe("true");
    expect(host.querySelectorAll(".draw-line--in")).toHaveLength(8);
    const nodes = [...host.querySelectorAll(".integration-node")];
    const order = [...nodes].sort((a, b) => step(a) - step(b)).map((n) => n.textContent ?? "");
    expect(new Set(nodes.map(step)).size).toBe(8);
    expect(order.at(-1)).toContain(getPortalDefinition("imobiliare_ro")!.display_name);
    const before = host.querySelector(".demo-screen");
    act(() => replay().click());
    expect(host.querySelector(".demo-screen")).not.toBe(before);
  });

  it("se oprește la hover și la focus", async () => {
    await mount(<IntegrationsIllustration />);
    const tour = host.querySelector(".demo-tour")!;
    act(() => { replay().focus(); });
    expect(tour.getAttribute("data-hold")).toBe("true");
    act(() => { replay().blur(); });
    expect(tour.getAttribute("data-hold")).toBeNull();
    expect(publicCss).toMatch(/\.demo-tour\[data-hold="true"\] :is\([^)]*\.demo-lit, [^)]*\.draw-line__mover, \.draw-line__inner\) \{ animation-play-state: paused !important; \}/);
  });

  it("pașii de activare apar pe rând, iar bifa „Publicat” vine la final", async () => {
    await mount(demo);
    expect(host.querySelector(".demo-tour")!.getAttribute("data-play")).toBe("true");
    const items = [...host.querySelectorAll("ul li > .demo-seq")].map(step);
    expect(items).toEqual([...items].sort((a, b) => a - b));
    expect(new Set(items).size).toBe(items.length);
    expect(step(host.querySelector(".demo-pop")!)).toBeGreaterThan(Math.max(...items));
  });
});

describe("/integrari — mișcare redusă", () => {
  it("nu se animă nimic: fără rulare, fără linii desenate, fără numărătoare, fără intrări", async () => {
    reduced = true;
    await mount(<><IntegrationsIllustration /><IntegrationsOverview /><h1><CountedTitle title="Integrări cu 34 de portaluri" count={34} /></h1>{demo}</>);
    for (const tour of host.querySelectorAll(".demo-tour")) expect(tour.getAttribute("data-play")).toBeNull();
    expect(host.querySelector(".draw-line--in")).toBeNull();
    expect(host.querySelector(".anim-in")).toBeNull();
    expect(host.querySelector(".anim-wait")).toBeNull();
    expect(host.querySelector("[data-count-up]")!.textContent).toBe("34");
    expect(host.querySelector("[data-count-up]")!.getAttribute("data-motion")).toBe("static");
    const before = host.querySelector(".demo-screen");
    act(() => replay().click());
    expect(host.querySelector(".demo-screen")).toBe(before);
    expect(host.querySelector(".demo-tour")!.getAttribute("data-play")).toBeNull();
  });

  it("CSS-ul oprește aprinderea, ridicarea și butonul de reluare", () => {
    expect(reducedCss).toContain(".demo-tour .demo-screen :is(.demo-lit, .demo-fill) { animation: none !important; }");
    expect(reducedCss).toContain(".motion-toggle { display: none; }");
    expect(css).not.toContain("integration-connect");
    expect(publicCss).toContain("@keyframes demo-lit { from { opacity: .3; } }");
  });
});
