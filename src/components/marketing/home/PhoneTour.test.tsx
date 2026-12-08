// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { DICTATED_TEXT, PHONE_STEPS, PhoneTour } from "./PhoneTour";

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

const mount = () => act(() => root!.render(<PhoneTour />));
const activeStep = () => [...host.querySelectorAll("ol button")].findIndex((b) => b.getAttribute("aria-current") === "step");
const activeScreen = () => host.querySelector('.demo-screen[data-active="true"]')?.getAttribute("data-screen");
const fill = () => host.querySelector(".demo-tour__fill");
const tour = () => host.querySelector(".demo-tour")!;
const endStep = () => act(() => { fill()!.dispatchEvent(new Event("animationend", { bubbles: true })); });
const replayButton = () => [...host.querySelectorAll("button")].find((b) => b.textContent?.includes("Rulează din nou"))!;
const click = (el: Element) => act(() => { el.dispatchEvent(new MouseEvent("click", { bubbles: true })); });

describe("Habitoo pe telefon — HTML de server", () => {
  const html = renderToString(<PhoneTour />);
  const plain = text(html);

  it("conține titlul, toți pașii și textele lor", () => {
    expect(plain).toContain("Habitoo pe telefon");
    expect(PHONE_STEPS.map((s) => s.title)).toEqual(["Acasă", "Proprietăți cu filtre", "Fișa proprietății", "Contract din buletin", "Dictezi în loc să scrii"]);
    for (const step of PHONE_STEPS) {
      expect(plain).toContain(step.title);
      expect(plain).toContain(step.text);
    }
    expect(plain).toContain("Rulează din nou");
  });

  it("trimite toate ecranele în starea finală, fără animații pornite și fără nimic ascuns de script", () => {
    expect(html.match(/class="demo-screen/g)).toHaveLength(5);
    for (const part of ["De făcut azi", "2 din 4 anunțuri se potrivesc", "Publicat pe", "Contract completat, de verificat", DICTATED_TEXT.split(" ").at(-1)!]) {
      expect(plain).toContain(part);
    }
    expect(html).not.toContain("data-play=");
    expect(html).not.toContain("demo-tour__fill");
    expect(html).not.toContain("anim-wait");
  });

  it("telefonul este desenat, nu imagine sau video, și folosește date fictive fără prețuri", () => {
    expect(html).not.toMatch(/<img|<video|<canvas/);
    expect(plain).not.toMatch(/\d\s*(€|EUR|lei|RON)/i);
    expect(plain).toContain("Maria Exemplu");
    expect(plain).toContain("date fictive");
  });
});

describe("Habitoo pe telefon — ciclul", () => {
  it("avansează la sfârșitul barei de progres și revine la primul pas după ultimul", async () => {
    await mount();
    expect(tour().getAttribute("data-play")).toBe("true");
    expect(activeStep()).toBe(0);
    expect(fill()?.closest("button")?.textContent).toContain("Acasă");
    await endStep();
    expect(activeStep()).toBe(1);
    expect(activeScreen()).toBe("proprietati");
    expect(fill()?.closest("button")?.textContent).toContain("Proprietăți cu filtre");
    for (let i = 0; i < 4; i += 1) await endStep();
    expect(activeStep()).toBe(0);
  });

  it("apăsarea unui pas îl arată și oprește avansarea; „Rulează din nou” repornește de la primul pas", async () => {
    await mount();
    await click(host.querySelectorAll("ol button")[3]!);
    expect(activeStep()).toBe(3);
    expect(activeScreen()).toBe("contract");
    expect(fill()).toBeNull();

    await click(replayButton());
    expect(activeStep()).toBe(0);
    expect(activeScreen()).toBe("acasa");
    expect(fill()).not.toBeNull();
    await endStep();
    expect(activeStep()).toBe(1);
  });

  it("„Rulează din nou” repornește și animațiile primului ecran când el era deja afișat", async () => {
    await mount();
    const before = host.querySelector('.demo-screen[data-screen="acasa"]');
    await click(replayButton());
    expect(host.querySelector('.demo-screen[data-screen="acasa"]')).not.toBe(before);
    expect(activeStep()).toBe(0);
  });

  it("se oprește în afara ecranului, la hover și la focus", async () => {
    await mount();
    expect(tour().hasAttribute("data-hold")).toBe(false);
    await act(async () => seen!([{ isIntersecting: false }]));
    expect(tour().getAttribute("data-hold")).toBe("true");
    await act(async () => seen!([{ isIntersecting: true }]));
    expect(tour().hasAttribute("data-hold")).toBe(false);

    const list = host.querySelector("ol")!;
    await act(async () => { list.dispatchEvent(new MouseEvent("pointerover", { bubbles: true })); });
    expect(tour().getAttribute("data-hold")).toBe("true");
    await act(async () => { list.dispatchEvent(new MouseEvent("pointerout", { bubbles: true, relatedTarget: document.body })); });
    expect(tour().hasAttribute("data-hold")).toBe(false);

    await act(async () => { (host.querySelector("ol button") as HTMLElement).focus(); });
    expect(tour().getAttribute("data-hold")).toBe("true");
    await act(async () => { (host.querySelector("ol button") as HTMLElement).blur(); });
    expect(tour().hasAttribute("data-hold")).toBe(false);

    expect(publicCss).toContain('.demo-tour[data-hold="true"] :is(.demo-seq, .demo-on, .demo-dim, .demo-move, .demo-pop, .demo-blip, .demo-press, .phone-scan, .phone-wave__bar, .demo-tour__fill) { animation-play-state: paused; }');
  });
});

describe("Habitoo pe telefon — mișcare redusă", () => {
  it("nu pornește ciclul: listă statică, ecran în starea finală, fără bară de progres", async () => {
    reduced = true;
    await mount();
    expect(tour().hasAttribute("data-play")).toBe(false);
    expect(fill()).toBeNull();
    expect(seen).toBeNull();
    expect(host.querySelectorAll("ol li")).toHaveLength(5);
    expect(activeStep()).toBe(0);

    await click(replayButton());
    expect(tour().hasAttribute("data-play")).toBe(false);
    expect(fill()).toBeNull();

    await click(host.querySelectorAll("ol button")[4]!);
    expect(activeScreen()).toBe("dictare");
    expect(fill()).toBeNull();
  });

  it("regulile CSS opresc animațiile ecranelor și ascund butonul de repornire", () => {
    expect(reducedCss).toContain(".demo-tour .demo-screen :is(.demo-seq, .demo-on, .demo-dim, .demo-move, .demo-pop, .demo-blip, .demo-press, .phone-scan, .phone-wave__bar), .demo-tour__fill { animation: none !important; }");
    expect(reducedCss).toContain(".demo-screen { transition: none; }");
    expect(reducedCss).toContain(".motion-toggle { display: none; }");
  });
});
