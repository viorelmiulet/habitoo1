// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Suspense, act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { prerenderToNodeStream } from "react-dom/static";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("@tanstack/react-router", async (orig) => {
  const actual = await orig<typeof import("@tanstack/react-router")>();
  const Link = ({ children, to, params: _p, search: _s, activeProps: _a, ...rest }: Record<string, unknown>) => <a href={String(to)} {...rest}>{children as never}</a>;
  return { ...actual, Link, useLocation: () => ({ pathname: "/despre" }) };
});
vi.mock("@/components/marketing/CrmLink", () => ({ CrmLink: ({ children, to, className }: { children: ReactNode; to: string; className?: string }) => <a href={to} className={className}>{children}</a> }));
vi.mock("@/components/marketing/PublicThemeSwitch", () => ({ PublicThemeSwitch: () => null }));
vi.mock("@/components/marketing/PublicFooter", () => ({ PublicFooter: () => null }));
vi.mock("@/components/marketing/CookieConsent", () => ({ CookieConsent: () => null }));

import { Route as About } from "@/routes/despre";

const css = readFileSync("src/styles.css", "utf8");
const motionCss = css.slice(css.indexOf("/* motion:start"), css.indexOf("/* motion:end */"));
const source = readFileSync("src/routes/despre.tsx", "utf8");
const text = (html: string) => html.replace(/<!-- -->/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
const Page = About.options.component as () => ReactNode;

const TEXTS = [
  "Sistemul de lucru al agenției imobiliare moderne",
  "Organizare, automatizare și control pentru echipele imobiliare",
  "Organizare", "Automatizare", "Control",
  "Trei pași până când echipa lucrează într-un singur sistem",
  "Creezi agenția", "Aduci datele de lucru", "Echipa lucrează zilnic în CRM",
  "Îți faci contul, configurezi agenția și inviți colegii.",
  "Construit cu atenție la date și la responsabilități",
  "Date separate pentru fiecare agenție", "Trasabilitate", "Construit pentru România",
];

let reduced = false;
let top = 0;
let root: ReturnType<typeof createRoot> | null = null;
let host: HTMLElement;

beforeEach(() => {
  reduced = false;
  top = 0;
  window.matchMedia = ((query: string) => ({ matches: reduced && query.includes("reduce"), addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
  vi.stubGlobal("IntersectionObserver", class { observe() {} disconnect() {} });
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(() => ({ top }) as DOMRect);
  vi.spyOn(SVGElement.prototype, "getBoundingClientRect").mockImplementation(() => ({ top }) as DOMRect);
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = "";
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const mount = async () => {
  await act(async () => root!.render(<Suspense fallback={null}><Page /></Suspense>));
  await vi.waitFor(() => expect(host.querySelector("h1")).not.toBeNull());
};

describe("/despre — HTML de server", () => {
  let html = "";
  beforeAll(async () => {
    const { prelude } = await prerenderToNodeStream(<Suspense fallback={null}><Page /></Suspense>);
    for await (const chunk of prelude) html += String(chunk);
  });

  it("are toate textele, vizibile de la început", () => {
    const plain = text(html);
    for (const part of TEXTS) expect(plain).toContain(part);
    expect(html).not.toContain("anim-wait");
    expect(html).not.toContain("anim-in");
  });

  it("linia dintre pași este desenată complet și pașii au întârzieri pe rând", () => {
    expect(html.match(/class="about-line"/g)).toHaveLength(2);
    expect(html.match(/class="draw-line /g)).toHaveLength(2);
    expect(html).not.toContain("draw-line--in");
    expect([...html.matchAll(/<li class="relative" style="--delay:(\d+)ms"/g)].map((m) => m[1])).toEqual(["0", "210", "420"]);
  });

  it("nu numără nimic și nu arată persoane", () => {
    expect(source).not.toContain("CountUp");
    expect(html).not.toContain("data-count-up");
    expect(source).not.toMatch(/fondator|administratorul firmei|reprezentant legal/i);
  });
});

describe("/despre — după încărcare", () => {
  it("sub ecran, linia și etapele așteaptă derularea; pe ecran, linia se trasează", async () => {
    top = 5000;
    await mount();
    expect(host.querySelectorAll(".about-line .draw-line.anim-wait")).toHaveLength(2);
    act(() => root!.unmount());
    root = createRoot(host);
    top = 0;
    await mount();
    expect(host.querySelectorAll(".about-line .draw-line--in")).toHaveLength(2);
    expect(host.querySelector(".anim-wait")).toBeNull();
  });

  it("la mișcare redusă linia e desenată complet și nimic nu se animă", async () => {
    reduced = true;
    top = 5000;
    await mount();
    expect(host.querySelectorAll(".about-line .draw-line")).toHaveLength(2);
    expect(host.querySelector(".draw-line--in")).toBeNull();
    expect(host.querySelector(".anim-wait")).toBeNull();
    expect(host.querySelector(".anim-in")).toBeNull();
    for (const part of TEXTS) expect(text(host.innerHTML)).toContain(part);
    expect(motionCss).toMatch(/\.draw-line__mover, \.draw-line__inner \{ animation: none !important; \}/);
  });
});
