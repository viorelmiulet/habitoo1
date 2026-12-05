// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Suspense, act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("@tanstack/react-router", async (orig) => {
  const actual = await orig<typeof import("@tanstack/react-router")>();
  const Link = ({ children, to, params: _p, search: _s, activeProps: _a, ...rest }: Record<string, unknown>) => <a href={String(to)} {...rest}>{children as never}</a>;
  return { ...actual, Link, useLocation: () => ({ pathname: "/preturi" }) };
});
vi.mock("@/components/marketing/CrmLink", () => ({ CrmLink: ({ children, to, className }: { children: ReactNode; to: string; className?: string }) => <a href={to} className={className}>{children}</a> }));
vi.mock("@/components/marketing/PublicThemeSwitch", () => ({ PublicThemeSwitch: () => null }));
vi.mock("@/components/marketing/PublicFooter", () => ({ PublicFooter: () => null }));
vi.mock("@/components/marketing/CookieConsent", () => ({ CookieConsent: () => null }));

import { HomeContent } from "@/components/marketing/home/HomeContent";
import { DEMO_COMMAND, DEMO_FINAL, DEMO_LOOP_MS, HeroDemo, demoFrame } from "@/components/marketing/home/HeroDemo";
import { HERO_ACTIVITY } from "@/components/marketing/home/HomeHero";
import { HomeHeader } from "@/components/marketing/HomeHeader";
import { IntegratedPortalsSection } from "@/components/marketing/IntegratedPortalsSection";
import { PublicHeader } from "@/components/marketing/PublicHeader";
import { homepagePortals, publicPortalCount } from "@/lib/portals/integration-pages";
import { PLAN_KEYS, PLAN_PRICES } from "@/lib/plans";
import { Route as Pricing } from "@/routes/preturi";

const css = readFileSync("src/styles.css", "utf8");
const publicCss = css.slice(css.indexOf("/* motion-public:start"), css.indexOf("/* motion-public:end */"));
const reducedCss = publicCss.slice(publicCss.indexOf("@media (prefers-reduced-motion: reduce)"));
const text = (html: string) => html.replace(/<!-- -->/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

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
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("pagina principală la SSR", () => {
  const html = renderToString(<HomeContent dynamic={[]} />);
  const plain = text(html);

  it("conține toate textele hero, vizibile de la început", () => {
    const h1 = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/)?.[1] ?? "";
    expect(text(h1).trim()).toBe("CRM-ul imobiliar full AI. Tu decizi. AI-ul execută.");
    for (const part of ["Habi – asistentul AI lucrează acum", "Introduci proprietatea o dată.", "Tu doar aprobi.", "Începe gratuit 90 de zile", "Vezi AI-ul în acțiune", "Fără card bancar · Habi – asistentul AI inclus în toate planurile · Date izolate per agenție"]) {
      expect(plain).toContain(part);
    }
    expect(html).not.toContain("anim-wait");
  });

  it("demo-ul are tot textul în HTML și este doar decor", () => {
    expect(html).toContain(DEMO_COMMAND);
    expect(html).toContain('data-demo="static"');
    for (const part of ["Câmpuri completate din text și poze", "Poze reordonate, coperta aleasă", "Aprobă și publică", "AI-ul propune, tu aprobi. Nimic nu se trimite fără acordul tău."]) expect(plain).toContain(part);
    expect(html).toMatch(/<span class="ds-btn ds-btn-ai">Aprobă și publică<\/span>/);
    expect(html).toContain('data-testid="ai-robot"');
  });

  it("fluxul de activitate are 4–5 exemple generice și aria-live=off", () => {
    expect(HERO_ACTIVITY.length).toBeGreaterThanOrEqual(4);
    expect(HERO_ACTIVITY.length).toBeLessThanOrEqual(5);
    expect(html).toMatch(/class="hero-ticker__window[^"]*" aria-live="off"/);
    for (const item of HERO_ACTIVITY) expect(plain).toContain(item);
  });

  it("cifrele finale sunt în HTML, primul card este cel bleumarin", () => {
    const facts = html.slice(html.indexOf('aria-label="Pe scurt"'), html.indexOf('id="habitoo-ai"'));
    const values = [...facts.matchAll(/<span data-count-up[^>]*>([^<]*)<\/span>/g)].map((m) => m[1]);
    expect(values).toEqual([String(publicPortalCount([])), "90 zile", "1 click", "100%"]);
    expect(facts.match(/ds-fact-navy/g)).toHaveLength(1);
    expect(facts.indexOf("ds-fact-navy")).toBeLessThan(facts.indexOf("90 zile"));
    expect(facts.match(/class="lift /g)).toHaveLength(4);
  });

  it("numele tuturor portalurilor sunt în HTML, în două benzi în sensuri opuse", () => {
    const section = html.slice(html.indexOf('id="portaluri"'), html.indexOf('id="habitoo-catch"'));
    for (const { portal, label } of homepagePortals()) {
      expect(section, portal.id).toContain(`>${label}</span>`);
    }
    expect(section.match(/class="marquee(?: marquee--reverse)?"/g)).toEqual(['class="marquee"', 'class="marquee marquee--reverse"']);
    expect(section).toMatch(/<button[^>]*class="motion-toggle[^"]*"[^>]*>[\s\S]*?Pauză<\/button>/);
  });
});

describe("meniul public", () => {
  it.each([["PublicHeader", PublicHeader], ["HomeHeader", HomeHeader]] as const)("%s primește clasa de pastilă după scroll și o pierde sus", (_name, Header) => {
    act(() => root!.render(<Header />));
    const header = host.querySelector("header")!;
    expect(header.className).toContain("mk-header");
    expect(header.className).not.toContain("mk-header--pill");

    Object.defineProperty(window, "scrollY", { value: 300, configurable: true });
    act(() => { window.dispatchEvent(new Event("scroll")); });
    expect(header.className).toContain("mk-header--pill");

    Object.defineProperty(window, "scrollY", { value: 0, configurable: true });
    act(() => { window.dispatchEvent(new Event("scroll")); });
    expect(header.className).not.toContain("mk-header--pill");
  });

  it("pastila există doar pe desktop și este translucidă, rotunjită, cu umbră", () => {
    const desktop = publicCss.slice(publicCss.indexOf("@media (min-width: 1024px)"));
    expect(desktop).toContain(".mk-header--pill .mk-header__pill { opacity: 1; }");
    expect(publicCss).toMatch(/\.mk-header__pill \{ display: none; top: 14px;[^}]*border-radius: 999px;[^}]*backdrop-filter: blur\(16px\);[^}]*box-shadow:/);
    expect(publicCss).toContain("html:not(.public-dark) .mk-root { --ds-pill-bg: rgba(255, 255, 255, 0.78);");
  });
});

describe("demo-ul și benzile sub mișcare redusă", () => {
  it("demo-ul rămâne în starea completă, fără buclă", () => {
    vi.useFakeTimers();
    reduced = true;
    act(() => root!.render(<HeroDemo />));
    act(() => { vi.advanceTimersByTime(DEMO_LOOP_MS); });
    expect(host.querySelector("[data-demo]")!.getAttribute("data-demo")).toBe("static");
    expect(host.querySelector("[data-demo-typed]")!.textContent).toBe(DEMO_COMMAND);
    expect(host.querySelectorAll('.hero-demo__step[data-done="true"]')).toHaveLength(5);
    expect(host.querySelector(".hero-demo__pulse")).toBeNull();
  });

  it("cu mișcarea permisă, demo-ul tastează, bifează și pulsează în buclă de 8s", () => {
    vi.useFakeTimers();
    act(() => root!.render(<HeroDemo />));
    act(() => { vi.advanceTimersByTime(1500); });
    const typed = host.querySelector("[data-demo-typed]")!.textContent!;
    expect(host.querySelector("[data-demo]")!.getAttribute("data-demo")).toBe("loop");
    expect(typed.length).toBeGreaterThan(0);
    expect(typed.length).toBeLessThan(DEMO_COMMAND.length);
    expect(DEMO_COMMAND.startsWith(typed)).toBe(true);
    expect(host.textContent).toContain(DEMO_COMMAND);

    expect(DEMO_LOOP_MS).toBe(8000);
    expect(demoFrame(0)).toEqual({ chars: 0, done: 0, waiting: false, pulse: false });
    expect([3000, 3600, 4200, 4800].map((t) => demoFrame(t).done)).toEqual([1, 2, 3, 4]);
    expect(demoFrame(6000)).toEqual({ ...DEMO_FINAL, pulse: true });
    expect(demoFrame(7500)).toEqual(DEMO_FINAL);
  });

  it("pauza oprește benzile, iar butonul își schimbă eticheta", () => {
    act(() => root!.render(<IntegratedPortalsSection />));
    const button = host.querySelector("button.motion-toggle") as HTMLButtonElement;
    const bands = host.querySelector(".portal-bands")!;
    expect(bands.getAttribute("data-paused")).toBe("false");
    act(() => button.click());
    expect(bands.getAttribute("data-paused")).toBe("true");
    expect(button.textContent).toBe("Pornește");
    expect(publicCss).toContain('[data-paused="true"] .marquee__track { animation-play-state: paused; }');
  });

  it("regulile CSS opresc animațiile demo-ului, ale hero-ului și ale benzilor", () => {
    const base = css.slice(css.indexOf("/* motion:start"), css.indexOf("/* motion:end */"));
    const baseReduced = base.slice(base.indexOf("@media (prefers-reduced-motion: reduce)"));
    expect(baseReduced).toMatch(/\.marquee__track[^{]*\{ animation: none !important; \}/);
    expect(baseReduced).toMatch(/\.anim-in[^{]*\{ animation: none !important; \}/);
    for (const selector of [".hero-grid__lines", ".hero-ticker__list", ".hero-demo__pulse", ".hero-demo__pulse::after", ".hero-robot .ai-robot-arm"]) {
      expect(reducedCss).toMatch(new RegExp(`${selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}[^{]*\\{ animation: none; \\}`));
    }
    expect(reducedCss).toMatch(/\.hero-demo__bar-fill \{ transition: none; \}/);
    expect(reducedCss).toContain(".portal-bands .marquee__track { flex-wrap: wrap;");
    expect(css).toContain(".ai-robot, .ai-robot * { animation: none !important; }");
  });

  it("animațiile publice folosesc doar tokenurile și doar transform/opacity", () => {
    const frames = [...publicCss.matchAll(/@keyframes [\w-]+ \{((?:[^{}]*\{[^{}]*\})+)\s*\}/g)];
    expect(frames.length).toBe(5);
    for (const frame of frames) {
      const props = [...frame[1]!.matchAll(/([\w-]+)\s*:/g)].map((m) => m[1]);
      expect(props.filter((p) => p !== "transform" && p !== "opacity")).toEqual([]);
    }
    const timed = [...publicCss.matchAll(/(?:animation|transition):([^;]+);/g)].map((m) => m[1]!).filter((v) => !/^\s*none/.test(v));
    expect(timed.length).toBeGreaterThan(8);
    for (const value of timed) {
      expect(value).toMatch(/var\(--dur-(fast|base|slow)\)/);
      expect(value).not.toMatch(/\b\d*\.?\d+m?s\b|cubic-bezier|\b(width|height|top|left|all)\b/);
    }
  });
});

describe("/preturi", () => {
  it("afișează prețurile ca text fix, cu „+ TVA”, fără numărătoare animată", async () => {
    const Page = Pricing.options.component as () => ReactNode;
    await act(async () => root!.render(<Suspense fallback={null}><Page /></Suspense>));
    await vi.waitFor(() => expect(host.querySelector("h1")).not.toBeNull());
    const plain = text(host.innerHTML);
    for (const key of PLAN_KEYS) expect(plain).toContain(`${PLAN_PRICES[key].monthly} € + TVA /lună`);
    expect(host.querySelector("[data-count-up]")).toBeNull();
    expect(host.querySelector(".anim-wait")).toBeNull();
    expect(host.querySelectorAll(".ds-card.lift").length).toBeGreaterThanOrEqual(PLAN_KEYS.length);
    expect(readFileSync("src/routes/preturi.tsx", "utf8")).not.toContain("CountUp");
  });
});
