// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { DESKTOP_PORTALS, DESKTOP_TABS, DesktopTour } from "./DesktopTour";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const css = readFileSync("src/styles.css", "utf8");
const publicCss = css.slice(css.indexOf("/* motion-public:start"), css.indexOf("/* motion-public:end */"));
const reducedCss = publicCss.slice(publicCss.indexOf("@media (prefers-reduced-motion: reduce)"));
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

const mount = () => act(async () => root!.render(<DesktopTour />));
const tabs = () => [...host.querySelectorAll("ul button")];
const activeTab = () => tabs().findIndex((b) => b.getAttribute("aria-current") === "true");
const activeScreen = () => host.querySelector('.demo-screen[data-active="true"]')?.getAttribute("data-screen");
const fill = () => host.querySelector(".demo-tour__fill");
const tour = () => host.querySelector(".demo-tour")!;
const endStep = () => act(async () => { fill()!.dispatchEvent(new Event("animationend", { bubbles: true })); });
const replayButton = () => [...host.querySelectorAll("button")].find((b) => b.textContent?.includes("Rulează din nou"))!;
const click = (el: Element) => act(async () => { el.dispatchEvent(new MouseEvent("click", { bubbles: true })); });

describe("Toată agenția, pe un singur ecran — HTML de server", () => {
  const html = renderToString(<DesktopTour />);
  const plain = text(html);

  it("conține titlul și cele patru file, cu textele lor", () => {
    expect(plain).toContain("Toată agenția, pe un singur ecran");
    expect(DESKTOP_TABS.map((t) => t.title)).toEqual(["Acasă", "Lead-uri", "WhatsApp", "Portaluri"]);
    for (const tab of DESKTOP_TABS) {
      expect(plain).toContain(tab.title);
      expect(plain).toContain(tab.text);
    }
    expect(plain).toContain("Rulează din nou");
  });

  it("trimite toate ecranele în starea finală: cifre, card mutat, mesaj nou, portaluri bifate", () => {
    expect(html.match(/class="demo-screen/g)).toHaveLength(4);
    for (const part of ["Top acțiuni", "48", "Contactat", "Mutat din „Nou”", "Mâine după-amiază ar fi bine.", "Publicat pe 4 portaluri"]) {
      expect(plain).toContain(part);
    }
    expect(html).not.toContain("data-play=");
    expect(html).not.toContain("demo-tour__fill");
    expect(html).not.toContain("anim-wait");
  });

  it("cardul mutat stă în coloana „Contactat”, iar Imobiliare.ro este ultimul portal", () => {
    expect(plain.indexOf("Contactat")).toBeLessThan(plain.indexOf("Client C"));
    expect(plain.indexOf("Client C")).toBeLessThan(plain.indexOf("Vizionare"));
    expect(DESKTOP_PORTALS.at(-1)).toBe("Imobiliare.ro");
    const order = DESKTOP_PORTALS.map((p) => plain.indexOf(p));
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  it("fereastra este desenată, cu date fictive și fără prețuri", () => {
    expect(html).not.toMatch(/<img|<video|<canvas/);
    expect(plain).not.toMatch(/\d\s*(€|EUR|lei|RON)/i);
    expect(plain).toContain("date fictive");
  });
});

describe("Toată agenția, pe un singur ecran — ciclul", () => {
  it("filele se schimbă singure la sfârșitul barei de progres", async () => {
    await mount();
    expect(tour().getAttribute("data-play")).toBe("true");
    expect(activeTab()).toBe(0);
    await endStep();
    expect(activeTab()).toBe(1);
    expect(activeScreen()).toBe("leaduri");
    for (let i = 0; i < 3; i += 1) await endStep();
    expect(activeTab()).toBe(0);
  });

  it("se oprește la hover, la focus și în afara ecranului", async () => {
    await mount();
    expect(tour().hasAttribute("data-hold")).toBe(false);
    const list = host.querySelector("ul")!;
    await act(async () => { list.dispatchEvent(new MouseEvent("pointerover", { bubbles: true })); });
    expect(tour().getAttribute("data-hold")).toBe("true");
    await act(async () => { list.dispatchEvent(new MouseEvent("pointerout", { bubbles: true, relatedTarget: document.body })); });
    expect(tour().hasAttribute("data-hold")).toBe(false);

    await act(async () => { (tabs()[0] as HTMLElement).focus(); });
    expect(tour().getAttribute("data-hold")).toBe("true");
    await act(async () => { (tabs()[0] as HTMLElement).blur(); });
    await act(async () => seen!([{ isIntersecting: false }]));
    expect(tour().getAttribute("data-hold")).toBe("true");

    expect(publicCss).toContain('.demo-tour[data-hold="true"] :is(.demo-seq, .demo-on, .demo-dim, .demo-move, .demo-pop, .demo-blip, .demo-press, .phone-scan, .phone-wave__bar, .demo-tour__fill) { animation-play-state: paused; }');
  });

  it("apăsarea unei file oprește schimbarea, iar „Rulează din nou” o repornește de la Acasă", async () => {
    await mount();
    await click(tabs()[3]!);
    expect(activeScreen()).toBe("portaluri");
    expect(fill()).toBeNull();
    await click(replayButton());
    expect(activeTab()).toBe(0);
    expect(fill()).not.toBeNull();
  });
});

describe("Toată agenția, pe un singur ecran — mișcare redusă", () => {
  it("nu pornește ciclul și arată ecranul în starea finală", async () => {
    reduced = true;
    await mount();
    expect(tour().hasAttribute("data-play")).toBe(false);
    expect(fill()).toBeNull();
    expect(seen).toBeNull();
    expect(host.querySelector('[data-screen="acasa"] [data-count-up]')?.textContent).toBe("48");
    await click(replayButton());
    expect(fill()).toBeNull();
    await click(tabs()[1]!);
    expect(activeScreen()).toBe("leaduri");
  });

  it("regulile CSS opresc mutarea cardului și bifele", () => {
    expect(reducedCss).toContain(".demo-tour .demo-screen :is(.demo-seq, .demo-on, .demo-dim, .demo-move, .demo-pop, .demo-blip, .demo-press, .phone-scan, .phone-wave__bar), .demo-tour__fill { animation: none !important; }");
  });
});
