// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { readFileSync } from "node:fs";
import { TYPED_MAX_MS, typedDuration, typedVisible, typedWords, VoiceWave } from "@/components/motion";
import { AiRobot, BLINK_MAX_MS, BLINK_MIN_MS } from "./AiRobot";
import { TypedAnswer } from "./HabiMotion";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let reduced = false;
window.matchMedia = ((query: string) => ({ matches: reduced && query.includes("reduce") })) as unknown as typeof window.matchMedia;

let root: Root | null = null;
let host: HTMLElement;
const mount = (node: React.ReactNode) => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => root!.render(node));
};
const advance = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });
const showAll = () => Array.from(host.querySelectorAll("button")).find((b) => b.textContent === "Afișează tot");

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame", "performance", "setTimeout", "clearTimeout", "Date"] });
});
afterEach(() => {
  if (root) act(() => root!.unmount());
  root = null;
  reduced = false;
  document.body.innerHTML = "";
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const SHORT = "Ai trei lead-uri fără follow-up.\nSună-le astăzi, înainte de prânz.";
const LONG = Array.from({ length: 400 }, (_, i) => `cuvânt${i}`).join(" ");

describe("răspunsurile lui Habi, cuvânt cu cuvânt", () => {
  it("la mișcare redusă textul apare întreg imediat, fără „Afișează tot”", () => {
    reduced = true;
    mount(<TypedAnswer content={LONG} animate />);
    expect(host.textContent).toBe(LONG);
    expect(showAll()).toBeUndefined();
  });

  it("răspunsurile din istoric (fără animație) apar întregi", () => {
    mount(<TypedAnswer content={SHORT} animate={false} />);
    expect(host.querySelectorAll("p")).toHaveLength(2);
    expect(host.textContent).toContain("înainte de prânz.");
    expect(showAll()).toBeUndefined();
  });

  it("„Afișează tot” afișează tot textul și dispare", () => {
    mount(<TypedAnswer content={LONG} animate />);
    advance(300);
    expect(host.textContent).toContain("cuvânt0");
    expect(host.textContent).not.toContain("cuvânt399");
    act(() => showAll()!.click());
    expect(host.textContent).toBe(LONG);
    expect(showAll()).toBeUndefined();
  });

  it("animația nu depășește 1,5 s, oricât de lung e răspunsul", () => {
    expect(TYPED_MAX_MS).toBe(1500);
    expect(typedDuration(100_000)).toBe(1500);
    expect(typedDuration(10)).toBeLessThan(1500);
    expect(typedVisible(1500, 100_000)).toBe(100_000);
    expect(typedWords(SHORT).join("")).toBe(SHORT);

    mount(<TypedAnswer content={LONG} animate />);
    advance(1400);
    expect(host.textContent).not.toContain("cuvânt399");
    advance(150); // 1,5 s plus un cadru
    expect(host.textContent).toBe(LONG);
    expect(showAll()).toBeUndefined();
  });
});

describe("robotul clipește rar, la intervale aleatoare", () => {
  const robot = () => host.querySelector('[data-testid="ai-robot"]')!;
  it("clipește după un interval între limite și revine; la mișcare redusă nu clipește", () => {
    vi.spyOn(Math, "random").mockReturnValue(0.5);
    mount(<AiRobot />);
    const wait = BLINK_MIN_MS + (BLINK_MAX_MS - BLINK_MIN_MS) / 2;
    advance(wait - 1);
    expect(robot().hasAttribute("data-blink")).toBe(false);
    advance(1);
    expect(robot().getAttribute("data-blink")).toBe("true");
    vi.mocked(Math.random).mockReturnValue(0);
    advance(400);
    expect(robot().hasAttribute("data-blink")).toBe(false);
    advance(BLINK_MIN_MS);
    expect(robot().getAttribute("data-blink")).toBe("true");

    act(() => root!.unmount());
    reduced = true;
    mount(<AiRobot />);
    advance(BLINK_MAX_MS * 3);
    expect(robot().hasAttribute("data-blink")).toBe(false);
  });
});

describe("unde la dictare", () => {
  const wave = () => host.querySelector<HTMLElement>("[data-voice-wave]")!;
  it("barele urmează volumul microfonului doar prin --level; la mișcare redusă rămân statice", () => {
    let level = 0.05;
    mount(<VoiceWave getLevel={() => level} />);
    expect(wave().querySelectorAll(".voice-wave__bar")).toHaveLength(5);
    advance(20);
    expect(wave().style.getPropertyValue("--level")).toBe("0.300");
    level = 0.9;
    advance(20);
    expect(wave().style.getPropertyValue("--level")).toBe("1.000");
    expect(wave().getAttribute("style")).not.toMatch(/height|width/);

    act(() => root!.unmount());
    reduced = true;
    mount(<VoiceWave getLevel={() => level} />);
    advance(100);
    expect(wave().style.getPropertyValue("--level")).toBe("");
  });
});

describe("reguli CSS", () => {
  it("clasele lui Habi folosesc tokenii comuni, doar transform/opacity, și se opresc la mișcare redusă", () => {
    const css = readFileSync("src/styles.css", "utf8");
    const crm = css.slice(css.indexOf("/* motion-crm:start"), css.indexOf("/* motion-crm:end */"));
    expect(crm).toMatch(/\.habi-breath \{[^}]*animation: habi-breath calc\(var\(--dur-slow\) \* 4\) var\(--ease-out\) infinite alternate; \}/);
    expect(crm).toContain("@keyframes habi-breath { from { opacity: .15; transform: none; } to { opacity: .7; transform: scale(1.07); } }");
    expect(crm).toMatch(/\.voice-wave__bar \{[^}]*transform: scaleY\(calc\(\.2 \+ var\(--level, 0\) \* var\(--k, 1\) \* \.8\)\); transition: transform var\(--dur-fast\) var\(--ease-out\); \}/);
    const reducedCss = crm.slice(crm.indexOf("@media (prefers-reduced-motion: reduce)"));
    expect(reducedCss).toContain(".habi-breath, .habi-dots > span { animation: none; }");
    expect(reducedCss).toContain(".voice-wave__bar { transform: scaleY(.5); transition: none; }");
    expect(reducedCss).toContain(".page-in, .check-pop, .status-spin { animation: none; }");
  });
});
