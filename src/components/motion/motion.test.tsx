// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { CountUp, DrawLine, Reveal, Stagger } from "./index";
import { DUR_SLOW_MS, STAGGER_STEP_MS } from "./tokens";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const css = readFileSync("src/styles.css", "utf8");
const motionCss = css.slice(css.indexOf("/* motion:start"), css.indexOf("/* motion:end */"));
const reducedCss = motionCss.slice(motionCss.indexOf("@media (prefers-reduced-motion: reduce)"));

type IoCallback = (entries: { isIntersecting: boolean }[]) => void;
let observers: IoCallback[] = [];
let reduced = false;
let top = 0;
let root: ReturnType<typeof createRoot> | null = null;
let host: HTMLElement;

beforeEach(() => {
  observers = [];
  reduced = false;
  top = 0;
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      constructor(cb: IoCallback) {
        observers.push(cb);
      }
      observe() {}
      disconnect() {}
    },
  );
  window.matchMedia = ((query: string) => ({ matches: reduced && query.includes("reduce") })) as unknown as typeof window.matchMedia;
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(() => ({ top }) as DOMRect);
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = "";
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const enterScreen = () => act(() => observers.forEach((cb) => cb([{ isIntersecting: true }])));

describe("Reveal", () => {
  it("renders the content visible on the server, with no animation or hiding class", () => {
    const html = renderToString(<Reveal delay={140}>Text public</Reveal>);
    expect(html).toContain("Text public");
    expect(html).not.toMatch(/anim-in|anim-wait/);
  });

  it("stays fully visible under reduced motion, even below the fold", () => {
    reduced = true;
    top = 5000;
    act(() => root!.render(<Reveal>Text</Reveal>));
    expect(host.textContent).toBe("Text");
    expect(host.innerHTML).not.toMatch(/anim-in|anim-wait/);
    expect(observers).toHaveLength(0);
  });

  it("never hides content already on screen", () => {
    act(() => root!.render(<Reveal>Text</Reveal>));
    expect(host.innerHTML).not.toMatch(/anim-in|anim-wait/);
  });

  it("plays .anim-in once when a below-the-fold element enters the screen", () => {
    top = 5000;
    act(() => root!.render(<Reveal delay={140}>Text</Reveal>));
    const el = host.firstElementChild as HTMLElement;
    expect(el.className).toBe("anim-wait");
    enterScreen();
    expect(el.className).toBe("anim-in");
    expect(el.style.getPropertyValue("--delay")).toBe("140ms");
    enterScreen();
    expect(el.className).toBe("anim-in");
  });
});

describe("CountUp", () => {
  it("renders the final value, formatted for Romanian, on the server", () => {
    expect(renderToString(<CountUp value={12345} />)).toContain("12.345");
    expect(renderToString(<CountUp value={12.5} decimals={1} suffix="%" />).replace(/<!-- -->/g, "")).toContain("12,5%");
  });

  it("shows the final value at once under reduced motion", () => {
    reduced = true;
    act(() => root!.render(<CountUp value={12345} />));
    expect(host.textContent).toBe("12.345");
  });

  it("counts from 0 and lands on the exact value", () => {
    vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame", "performance"] });
    act(() => root!.render(<CountUp value={98765} duration={800} />));
    expect(host.textContent).toBe("0");
    act(() => vi.advanceTimersByTime(400));
    const midway = Number(host.textContent!.replace(/\./g, ""));
    expect(midway).toBeGreaterThan(0);
    expect(midway).toBeLessThan(98765);
    act(() => vi.advanceTimersByTime(600));
    expect(host.textContent).toBe("98.765");
  });

  it("waits below the fold with the final value in the HTML, then counts once", () => {
    vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame", "performance"] });
    top = 5000;
    act(() => root!.render(<CountUp value={250} />));
    expect(host.textContent).toBe("250");
    enterScreen();
    expect(host.textContent).toBe("0");
    act(() => vi.advanceTimersByTime(DUR_SLOW_MS + 50));
    expect(host.textContent).toBe("250");
  });
});

describe("Stagger and DrawLine", () => {
  it("gives children delays 70ms apart", () => {
    const html = renderToString(
      <Stagger>
        <Reveal>a</Reveal>
        <div className="anim-in">b</div>
        <Reveal>c</Reveal>
      </Stagger>,
    );
    expect([...html.matchAll(/--delay:(\d+)ms/g)].map((m) => Number(m[1]))).toEqual([0, STAGGER_STEP_MS, 2 * STAGGER_STEP_MS]);
    expect(STAGGER_STEP_MS).toBe(70);
  });

  it("renders the finished line on the server and draws it once when visible", () => {
    const html = renderToString(<DrawLine path="M2 30 L50 10 L98 20" />);
    expect(html).toContain('d="M2 30 L50 10 L98 20"');
    expect(html).not.toContain("draw-line--in");
    act(() => root!.render(<DrawLine path="M2 30 L50 10 L98 20" />));
    expect(host.firstElementChild!.className).toContain("draw-line--in");
  });
});

describe("motion CSS in styles.css", () => {
  it("defines the motion tokens", () => {
    for (const token of ["--ease-out: cubic-bezier(.2,.8,.2,1);", "--dur-fast: .2s;", "--dur-base: .5s;", "--dur-slow: .8s;", "--rise: 14px;"]) {
      expect(css).toContain(token);
    }
    expect(DUR_SLOW_MS).toBe(800);
  });

  it("defines every utility class", () => {
    for (const cls of [".anim-in", ".lift", ".btn-lift", ".skeleton", ".pulse-dot", ".marquee", ".marquee--reverse"]) {
      expect(motionCss).toMatch(new RegExp(`\\${cls}[\\s,:{]`));
    }
    expect(motionCss).toContain(".marquee:hover .marquee__track");
    expect(motionCss).toContain("animation-play-state: paused");
  });

  it("switches every animation and transition off under prefers-reduced-motion", () => {
    expect(reducedCss).toMatch(/\.anim-in, \.skeleton::after, \.pulse-dot::after, \.marquee__track, \.draw-line__mover, \.draw-line__inner \{ animation: none !important; \}/);
    expect(reducedCss).toMatch(/\.anim-in, \.anim-wait \{ opacity: 1; transform: none; \}/);
    expect(reducedCss).toMatch(/\.lift, \.btn-lift, \.lift::after, \.btn-lift::after \{ transition: none; \}/);
    expect(reducedCss).toMatch(/\.btn-lift:focus-visible \{ transform: none; \}/);
    const animated = [...motionCss.replace(/\/\*[^]*?\*\//g, "").matchAll(/([^{}]+)\{[^{}]*\banimation:\s*(?!none)/g)].map((m) => m[1]!.trim().split(" ").pop()!);
    expect(animated.length).toBeGreaterThan(0);
    for (const selector of animated) expect(reducedCss).toContain(selector);
  });

  it("uses only the shared tokens and animates only transform and opacity", () => {
    const frames = [...motionCss.matchAll(/@keyframes [\w-]+ \{((?:[^{}]*\{[^{}]*\})+)\s*\}/g)];
    expect(frames).toHaveLength(6);
    for (const frame of frames) {
      const props = [...frame[1]!.matchAll(/([\w-]+)\s*:/g)].map((m) => m[1]);
      expect(props.filter((p) => p !== "transform" && p !== "opacity")).toEqual([]);
    }
    expect(motionCss).not.toMatch(/\b\d*\.?\d+m?s\b(?<!0ms)/);
    expect(motionCss).not.toMatch(/cubic-bezier|ease-in/);
    expect(motionCss).not.toMatch(/transition:[^;]*\b(width|height|top|left|all)\b/);
  });

  it("adds no animation library", () => {
    const pkg = readFileSync("package.json", "utf8");
    expect(pkg).not.toMatch(/framer-motion|"motion"|gsap|lottie/);
  });
});
