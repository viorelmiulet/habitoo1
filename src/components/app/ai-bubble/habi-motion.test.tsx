// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { readFileSync } from "node:fs";
import * as motion from "@/components/motion";
import { VoiceWave } from "@/components/motion";
import { HabiStatus } from "./HabiMotion";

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

describe("starea lui Habi cât lucrează (HR2)", () => {
  it("arată textul stării cu punctele animate, fără punctele scrise, și nu este citită de două ori", () => {
    mount(<HabiStatus text="Mă uit la lead-uri…" />);
    const status = host.querySelector<HTMLElement>('[data-testid="habi-status"]')!;
    expect(status.textContent).toBe("Mă uit la lead-uri");
    expect(status.querySelectorAll(".habi-dots > span")).toHaveLength(3);
    // Cititorul de ecran aude starea din regiunea de anunț a panoului.
    expect(status.getAttribute("aria-hidden")).toBe("true");
  });

  it("scrierea simulată cuvânt cu cuvânt nu mai există", () => {
    expect(Object.keys(motion).filter((name) => /typed/i.test(name))).toEqual([]);
    expect(readFileSync("src/components/app/ai-bubble/AiAssistantPanel.tsx", "utf8")).not.toMatch(/useTypedText|TypedAnswer|Afișează tot/);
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
