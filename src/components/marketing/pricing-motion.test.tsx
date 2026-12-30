// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Suspense, act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { prerenderToNodeStream } from "react-dom/static";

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

import { FaqSection } from "@/components/marketing/FaqSection";
import { SwapText } from "@/components/motion";
import { PLAN_KEYS, PLAN_PRICES, PLAN_VAT_NOTE, planCardPrice } from "@/lib/marketing/plan-copy";

/** Ce arată cardul fiecărui plan: Solo același preț în ambele poziții, restul după comutator. */
const shownPrices = (cycle: "monthly" | "annual") => PLAN_KEYS.map((key) => `${planCardPrice(key, cycle).amount} €`);
import { Route as Pricing } from "@/routes/preturi";

const css = readFileSync("src/styles.css", "utf8");
const publicCss = css.slice(css.indexOf("/* motion-public:start"), css.indexOf("/* motion-public:end */"));
const reducedCss = publicCss.slice(publicCss.indexOf("@media (prefers-reduced-motion: reduce)"));
const source = readFileSync("src/routes/preturi.tsx", "utf8");
const text = (html: string) => html.replace(/<!-- -->/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
const Page = Pricing.options.component as () => ReactNode;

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

const mount = async () => {
  await act(async () => root!.render(<Suspense fallback={null}><Page /></Suspense>));
  await vi.waitFor(() => expect(host.querySelector("h1")).not.toBeNull());
};
const button = (label: string) => [...host.querySelectorAll("button")].find((b) => b.textContent?.startsWith(label))!;
const prices = () => [...host.querySelectorAll(".font-display > [data-swap-text]")].map((el) => el.textContent);
/** Pagina fără valorile care depind de perioadă, ca să se vadă că restul nu se schimbă. */
const frame = () => {
  const copy = host.cloneNode(true) as HTMLElement;
  for (const el of copy.querySelectorAll("[data-swap-text]")) el.remove();
  for (const el of copy.querySelectorAll("[data-cycle]")) el.remove();
  return copy.innerHTML;
};

describe("/preturi — HTML de server", () => {
  let html = "";
  let plain = "";
  beforeAll(async () => {
    // Pagina are părți încărcate leneș, așa că HTML-ul de server se ia după ce toate s-au rezolvat.
    const { prelude } = await prerenderToNodeStream(<Suspense fallback={null}><Page /></Suspense>);
    for await (const chunk of prelude) html += String(chunk);
    plain = text(html);
  });

  it("are prețurile lunare cu „+ TVA”, ca text fix, fără numărătoare și fără clase de animație", () => {
    for (const key of PLAN_KEYS) expect(plain).toContain(`${planCardPrice(key, "monthly").amount} € ${planCardPrice(key, "monthly").unit}`);
    // AB5: Solo arată și la „Lunar” 5 € + TVA pe lună, facturat anual.
    expect(plain).toContain(`5 € ${PLAN_VAT_NOTE} pe lună`);
    expect(plain).toContain(`Facturat anual: 60 € ${PLAN_VAT_NOTE} pe an `);
    expect(plain).not.toContain(`${PLAN_VAT_NOTE} /an`);
    expect(plain.match(/Facturat lunar/g)).toHaveLength(PLAN_KEYS.length - 1);
    expect(plain).not.toContain("Numai plată anuală");
    expect(html).not.toContain("data-count-up");
    expect(html).not.toContain("swap-text__in");
    expect(html).not.toContain("data-prev");
    expect(html).not.toContain("ticks-in");
    expect(html).not.toContain("anim-wait");
    expect(source).not.toContain("CountUp");
    expect(source).not.toContain("StatValue");
  });

  it("are un singur plan recomandat cu contur, bifele fiecărei liste și comutatorul pe „Lunar”", () => {
    expect(html.match(/plan-glow/g)).toHaveLength(1);
    expect(html.match(/class="tick /g)).toHaveLength(PLAN_KEYS.length * 4);
    expect(html).toContain('data-cycle="monthly"');
    expect(html.match(/cycle-toggle__thumb/g)).toHaveLength(1);
  });
});

describe("/preturi — comutatorul lunar/anual", () => {
  it("schimbă doar valorile afișate, prin cross-fade, fără numărare", async () => {
    await mount();
    expect(prices()).toEqual(shownPrices("monthly"));
    expect(host.querySelector(".swap-text__in")).toBeNull();
    const before = frame();

    act(() => button("Anual").click());
    expect(host.querySelector("[data-cycle]")!.getAttribute("data-cycle")).toBe("annual");
    expect(button("Anual").getAttribute("aria-pressed")).toBe("true");
    expect(button("Lunar").getAttribute("aria-pressed")).toBe("false");
    expect(prices()).toEqual(shownPrices("annual"));
    // AB5: cardul Solo nu se schimbă la comutare, deci numai celelalte trei prețuri trec prin cross-fade.
    const amounts = [...host.querySelectorAll<HTMLElement>(".font-display > [data-swap-text]")];
    expect(amounts[0]?.querySelector(".swap-text__in") ?? null).toBeNull();
    expect(amounts.slice(1).map((el) => el.dataset["prev"])).toEqual(shownPrices("monthly").slice(1));
    for (const el of amounts.slice(1)) expect(el.querySelector(".swap-text__in")).not.toBeNull();
    for (const key of PLAN_KEYS) expect(text(host.innerHTML)).toContain(`${PLAN_PRICES[key].annualMonthly} € ${PLAN_VAT_NOTE} pe lună`);
    expect(text(host.innerHTML)).toContain(`Facturat anual: ${PLAN_PRICES.pro.annualMonthly * 12} € ${PLAN_VAT_NOTE} pe an`);
    // AB2: la „Anual”, Solo arată 5 € + TVA pe lună, facturat anual, fără reducere; reducerea apare la celelalte trei.
    expect(text(host.innerHTML)).toContain(`5 € ${PLAN_VAT_NOTE} pe lună`);
    expect(text(host.innerHTML)).toContain(`Facturat anual: 60 € ${PLAN_VAT_NOTE} pe an `);
    expect(text(host.innerHTML).match(/cu 50% reducere \(în loc de/g)).toHaveLength(PLAN_KEYS.length - 1);
    expect(text(host.innerHTML)).not.toContain("Numai plată anuală");
    expect(host.querySelector("[data-count-up]")).toBeNull();
    expect(frame()).toBe(before);

    act(() => button("Lunar").click());
    expect(prices()).toEqual(shownPrices("monthly"));
    expect(text(host.innerHTML)).toContain(`5 € ${PLAN_VAT_NOTE} pe lună`);
    expect(text(host.innerHTML)).toContain(`Facturat anual: 60 € ${PLAN_VAT_NOTE} pe an `);
    expect(text(host.innerHTML)).not.toContain("Numai plată anuală");
    expect(text(host.innerHTML)).not.toContain("cu 50% reducere (în loc de");
    expect(frame()).toBe(before);
  });

  it("SwapText ține în pagină doar valoarea curentă", async () => {
    await act(async () => root!.render(<SwapText value="10 €" />));
    expect(host.textContent).toBe("10 €");
    expect(host.querySelector(".swap-text__in")).toBeNull();
    await act(async () => root!.render(<SwapText value="5 €" />));
    expect(host.textContent).toBe("5 €");
    expect(host.querySelector("[data-swap-text]")!.getAttribute("data-prev")).toBe("10 €");
    await act(async () => root!.render(<SwapText value="5 €" cross={false} />));
    expect(host.querySelector("[data-swap-text]")!.hasAttribute("data-prev")).toBe(false);
  });
});

describe("/preturi — bife, contur, întrebări și mișcare redusă", () => {
  it("bifele apar pe rând, cu întârzieri crescătoare, doar după încărcare", async () => {
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({ top: 0 } as DOMRect);
    await mount();
    expect(host.querySelectorAll(".ticks-in")).toHaveLength(PLAN_KEYS.length);
    const delays = [...host.querySelector(".ticks-in")!.querySelectorAll("li")].map((li) => li.style.getPropertyValue("--delay"));
    expect(delays).toEqual(["200ms", "270ms", "340ms", "410ms"]);
    vi.restoreAllMocks();
  });

  it("la mișcare redusă nu pornește nimic, iar CSS-ul oprește restul", async () => {
    reduced = true;
    await mount();
    expect(host.querySelector(".ticks-in")).toBeNull();
    expect(host.querySelector(".anim-in")).toBeNull();
    expect(host.querySelector(".anim-wait")).toBeNull();
    expect(reducedCss).toContain(".plan-glow::before, .swap-text__in, .ticks-in .tick, details[open] > .faq-answer { animation: none; }");
    expect(reducedCss).toContain(".swap-text[data-prev]::after { content: none; }");
    expect(reducedCss).toContain(".cycle-toggle__thumb { transition: none; }");
  });

  it("conturul strălucește doar prin opacitatea unui pseudo-element, iar comutatorul alunecă prin transform", () => {
    expect(publicCss).toMatch(/\.plan-glow::before \{[^}]*animation: plan-glow calc\(var\(--dur-slow\) \* 4\) var\(--ease-out\) infinite alternate; \}/);
    expect(publicCss).toContain("@keyframes plan-glow { to { opacity: 1; } }");
    expect(publicCss).toContain(".cycle-toggle__thumb { transition: transform var(--dur-base) var(--ease-out); }");
    expect(publicCss).toContain('.cycle-toggle[data-cycle="annual"] .cycle-toggle__thumb { transform: translateX(100%); }');
    expect(publicCss).toContain("@keyframes swap-out { to { opacity: 0; } }");
  });

  it("întrebările frecvente au răspunsul în HTML și îl arată lin la deschidere", () => {
    const html = renderToString(<FaqSection items={[{ q: "Întrebare?", a: "Răspuns." }]} />);
    expect(html).toContain("Răspuns.");
    expect(html).toMatch(/<details[^>]*>[\s\S]*<p class="faq-answer /);
    expect(publicCss).toContain("details[open] > .faq-answer { animation: anim-in var(--dur-base) var(--ease-out) both; }");
  });
});
