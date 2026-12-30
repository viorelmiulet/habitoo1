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
import { HomeHeader } from "@/components/marketing/HomeHeader";
import { PublicHeader } from "@/components/marketing/PublicHeader";
import { PLAN_KEYS, planCardPrice } from "@/lib/marketing/plan-copy";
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

  it("conține toate textele de sus, vizibile de la început", () => {
    const h1 = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/)?.[1] ?? "";
    expect(text(h1).trim()).toBe("CRM-ul imobiliar cu AI. Tu decizi, AI-ul execută.");
    for (const part of ["Introduci proprietatea o singură dată.", "Tu aprobi.", "Începe gratuit 90 de zile", "Vezi funcționalitățile", "Fără card bancar."]) expect(plain).toContain(part);
    expect(html).not.toContain("anim-wait");
  });

  it("coperta are descriere, iar captura web și telefonul ei urcă pe rând numai prin CSS", () => {
    const cover = html.slice(html.indexOf('class="sp-cv '), html.indexOf('id="functionalitati"'));
    expect(cover).toContain('role="img"');
    expect(cover).toMatch(/aria-label="Exemplu de ecran Habitoo[^"]+"/);
    // SP4, CP1: în locul cardurilor albe, coperta arată platforma web și telefonul, amândouă ca fundaluri alese după temă.
    expect(cover).not.toContain("<img");
    expect(cover).toContain('class="sp-win sp-shot"');
    expect(cover).toContain('class="sp-phshot sp-ph"');
    expect(text(cover)).toContain("Exemplu");
    expect(css).toMatch(/\.sp-win \{[^}]*animation: sp-rise \.8s cubic-bezier\(\.2, 1\.05, \.4, 1\) both/);
    // CP1: telefonul urcă fără estompare, deci e opac din primul cadru.
    expect(css).toMatch(/\.sp-ph \{[^}]*animation: sp-rise-solid \.8s \.18s cubic-bezier\(\.2, 1\.05, \.4, 1\) both/);
    expect(css).toContain("@keyframes sp-rise-solid { from { transform: translateY(34px); } }");
    expect(css).toContain("@keyframes sp-rise { from { opacity: 0; transform: translateY(34px); } }");
  });

  it("nu mai are demonstrațiile lungi, grila din fundal, fluxul de activitate sau cifrele care numără", () => {
    for (const gone of ["hero-grid", "hero-ticker", "data-demo", "data-count-up", 'id="pe-telefon"', "font-mono", "ds-eyebrow"]) expect(html, gone).not.toContain(gone);
    // PO1: caruselul de portaluri a revenit, o singură dată, în secțiunea portalurilor.
    expect(html.match(/class="portal-bands"/g)).toHaveLength(1);
    expect(html.match(/class="marquee( marquee--reverse)?"/g)).toHaveLength(2);
    expect(html.match(/<h1[\s>]/g)).toHaveLength(1);
  });
});

describe("meniul public", () => {
  it.each([["PublicHeader", PublicHeader], ["HomeHeader", HomeHeader]] as const)("%s este bara simplă din model și nu se schimbă la scroll", (_name, Header) => {
    act(() => root!.render(<Header />));
    const header = host.querySelector("header")!;
    expect(header.className).toBe("sp-head");
    Object.defineProperty(window, "scrollY", { value: 300, configurable: true });
    act(() => { window.dispatchEvent(new Event("scroll")); });
    expect(header.className).toBe("sp-head");
    Object.defineProperty(window, "scrollY", { value: 0, configurable: true });
  });

  it("sub lățimea la care nu mai încap, paginile trec în butonul „Meniu”, nu într-o bandă tăiată", () => {
    expect(css).toMatch(/\.sp-nav \{ display: none;/);
    expect(css).toMatch(/@media \(min-width: 1280px\) \{\n  \.sp-nav \{ display: flex; \}\n  \.sp-head__gap, \.sp-head__menu \{ display: none; \}/);
    expect(css).not.toMatch(/\.sp-nav \{[^}]*overflow-x/);
  });
});

describe("mișcarea redusă pe site-ul public", () => {
  it("cardurile copertei, butonul auriu și grila de funcții stau pe loc la „reducere mișcare”", () => {
    const reduced = [...css.matchAll(/@media \(prefers-reduced-motion: reduce\) \{\n([\s\S]*?)\n\}/g)].map((m) => m[1] ?? "").join("\n");
    expect(reduced).toContain(".sp-fr, .sp-gb, .sp-fg a { animation: none !important; transition: none !important; }");
    expect(reduced).toMatch(/\.hb-ic, \.hb-ic \*,[^{]*\{ animation: none !important; transition: none !important; \}/);
  });

  it("regulile CSS opresc animațiile demo-ului, ale hero-ului și ale benzilor", () => {
    const base = css.slice(css.indexOf("/* motion:start"), css.indexOf("/* motion:end */"));
    const baseReduced = base.slice(base.indexOf("@media (prefers-reduced-motion: reduce)"));
    expect(baseReduced).toMatch(/\.marquee__track[^{]*\{ animation: none !important; \}/);
    expect(baseReduced).toMatch(/\.anim-in[^{]*\{ animation: none !important; \}/);
    for (const selector of [".hero-grid__lines", ".hero-ticker__list", ".hero-demo__pulse", ".hero-demo__pulse::after"]) {
      expect(reducedCss).toMatch(new RegExp(`${selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}[^{]*\\{ animation: none; \\}`));
    }
    expect(reducedCss).toMatch(/\.hero-demo__bar-fill \{ transition: none; \}/);
    expect(reducedCss).toContain(".portal-bands .marquee__track { flex-wrap: wrap;");
    expect(css).toContain(".habi-svg, .habi-svg * { animation: none !important; transition: none !important; }");
  });

  it("animațiile publice folosesc doar tokenurile și doar transform/opacity", () => {
    const frames = [...publicCss.matchAll(/@keyframes [\w-]+ \{((?:[^{}]*\{[^{}]*\})+)\s*\}/g)];
    expect(frames.length).toBe(18);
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
    for (const key of PLAN_KEYS) expect(plain).toContain(`${planCardPrice(key, "monthly").amount} € ${planCardPrice(key, "monthly").unit}`);
    expect(host.querySelector("[data-count-up]")).toBeNull();
    expect(host.querySelector(".anim-wait")).toBeNull();
    // SP2: planurile sunt coloanele unui singur panou, ca în model, cu planul recomandat evidențiat.
    expect(host.querySelectorAll(".sp-pr > .sp-plan")).toHaveLength(PLAN_KEYS.length);
    expect(host.querySelectorAll(".sp-pr > .sp-on")).toHaveLength(1);
    expect(readFileSync("src/routes/preturi.tsx", "utf8")).not.toContain("CountUp");
  });
});
