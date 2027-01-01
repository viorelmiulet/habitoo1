// @vitest-environment jsdom
// AC2 — cardul „Calculator rapid”: antet, prețuri legate prin curs, cele trei file, „—” în loc de NaN,
// înălțime fixă între file, alegeri ținute minte pe utilizator (fără preț), tastatură. Numai date inventate.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
vi.mock("@/lib/home-eur-rate.functions", () => ({ getHomeEurRate: {} }));

import { DEFAULT_CALCULATOR_CONFIG, calculatorPrefsKey } from "@/lib/home-calculator";
import { HomeCalculatorView, type HomeCalculatorViewProps } from "./HomeCalculatorCard";

const RATE = { day: "2027-01-04", rate: 5, previous: 4.9988, previousDay: "2026-12-31" };
let root: ReturnType<typeof createRoot> | null = null;
function show(props: Partial<HomeCalculatorViewProps> = {}) {
  if (root) act(() => root?.unmount());
  document.body.innerHTML = "";
  const host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => root?.render(<HomeCalculatorView rate={RATE} config={DEFAULT_CALCULATOR_CONFIG} userId="u1" className="hb-panel" {...props} />));
}
const cardEl = () => document.querySelector<HTMLElement>('[data-testid="home-calculator"]')!;
const field = (label: string) => {
  const found = [...document.querySelectorAll("label")].find((el) => el.textContent === label);
  return document.getElementById(found?.getAttribute("for") ?? "") as HTMLInputElement;
};
function type(label: string, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
  act(() => {
    setter.call(field(label), value);
    field(label).dispatchEvent(new Event("input", { bubbles: true }));
  });
}
const tab = (name: string) => [...document.querySelectorAll<HTMLButtonElement>('[role="tab"]')].find((el) => el.textContent === name)!;
const text = (testId: string) => [...(document.querySelector(`[data-testid="${testId}"]`)?.querySelectorAll("p") ?? [])].map((p) => p.textContent);
const saved = (userId: string) => JSON.parse(window.localStorage.getItem(calculatorPrefsKey(userId)) ?? "null") as Record<string, unknown> | null;

beforeEach(() => window.localStorage.clear());
afterEach(() => {
  if (root) act(() => root?.unmount());
  root = null;
  vi.unstubAllGlobals();
});

describe("AC2 — „Calculator rapid”", () => {
  it("antet: titlul, cursul BNR cu diferența față de cel anterior (roșu la creștere, verde la scădere) și „i”", () => {
    show();
    expect(cardEl().querySelector("h2")?.textContent).toBe("Calculator rapid");
    const rate = document.querySelector('[data-testid="calculator-rate"]')!;
    expect(rate.textContent).toContain("BNR: 1 EUR = 5,0000 lei");
    expect(rate.querySelector("[data-rate-tone]")?.getAttribute("data-rate-tone")).toBe("up");
    expect(rate.querySelector("[data-rate-tone]")?.className).toContain("text-destructive");
    expect(rate.querySelector("[data-rate-tone]")?.textContent).toContain("+0,0012");
    show({ rate: { ...RATE, previous: 5.0012 } });
    expect(document.querySelector("[data-rate-tone]")?.className).toContain("text-success");
    expect(document.querySelector("[data-rate-tone]")?.textContent).toContain("−0,0012");
    show({ rate: null });
    expect(document.querySelector('[data-testid="calculator-rate"]')?.textContent).toContain("BNR: curs indisponibil");
    expect(document.querySelector('button[aria-label="Sursa, data ultimei verificări și grila onorariilor"]')).not.toBeNull();
  });

  it("„i” deschide sursa, data ultimei verificări și grila onorariilor", () => {
    show();
    act(() => document.querySelector<HTMLButtonElement>('button[aria-label="Sursa, data ultimei verificări și grila onorariilor"]')!.click());
    const info = document.querySelector('[data-testid="calculator-info"]')!;
    expect(info.querySelector("a")?.getAttribute("href")).toBe("https://cnpb.ro/assets/2024/12/norme-onorarii-2024.pdf");
    expect(info.textContent).toContain("Ordinul ministrului justiției nr. 177/C/2024");
    expect(info.textContent).toContain("Ultima verificare a tarifelor: 1 ianuarie 2027.");
    expect(info.textContent).toContain("Curs BNR din 4 ianuarie 2027: 5,0000 lei; cursul anterior: 4,9988 lei.");
    expect(info.textContent).toContain("200.001–600.000 lei: 2.805 lei + 0,9% din ce depășește 200.000 lei");
    expect(info.textContent).not.toMatch(/final|garantat/i);
  });

  it("prețul în euro și cel în lei se completează unul din altul, în formatele 85000, 85.000 și 85.000,50", () => {
    show();
    type("Preț în euro", "85000");
    expect(field("Preț în lei").value).toBe("425.000");
    type("Preț în euro", "85.000");
    expect(field("Preț în lei").value).toBe("425.000");
    type("Preț în euro", "85.000,50");
    expect(field("Preț în lei").value).toBe("425.002,5");
    type("Preț în lei", "454699");
    expect(field("Preț în lei").value).toBe("454699");
    expect(field("Preț în euro").value).toBe("90.939,8");
  });

  it("fila Notar este prima: exemplul cu 454.699 lei, cu euro scris mic, bara notar–intabulare și nota", () => {
    show();
    expect([...document.querySelectorAll('[role="tab"]')].map((el) => [el.textContent, el.getAttribute("aria-selected"), el.querySelectorAll("svg").length])).toEqual([["Notar", "true", 1], ["Comision", "false", 1], ["Rată", "false", 1]]);
    expect([...document.querySelectorAll('[role="tabpanel"] label')].map((el) => el.textContent)).toEqual(["Cumpărător", "Vânzătorul îl deține"]);
    expect(document.querySelector('[role="tabpanel"]')?.textContent).toContain("Persoană fizică");
    expect(document.querySelector('[role="tabpanel"]')?.textContent).toContain("De peste 3 ani");
    type("Preț în lei", "454.699");
    expect(text("calculator-buyer")).toEqual(["Plătește cumpărătorul", "6.895 lei", "1.379 €"]);
    expect(text("calculator-seller-tax")).toEqual(["Impozitul vânzătorului", "4.547 lei", "909 €"]);
    const bar = document.querySelector<HTMLElement>(".calc-bar")!;
    expect(bar.getAttribute("aria-label")).toBe("Notar 6.213 lei, intabulare 682 lei");
    expect(Number(bar.style.getPropertyValue("--a")) + Number(bar.style.getPropertyValue("--b"))).toBeCloseTo(1, 6);
    expect(Number(bar.style.getPropertyValue("--a"))).toBeCloseTo(0.901, 3);
    expect(document.querySelector('[role="tabpanel"]')?.textContent).toContain("Notar 6.213 lei");
    expect(document.querySelector('[role="tabpanel"]')?.textContent).toContain("Intabulare 682 lei");
    expect(document.querySelector('[role="tabpanel"]')?.textContent).toContain("Estimare minimă, fără credit.");
    expect(cardEl().textContent).not.toMatch(/final|garantat/i);
  });

  it("firmă la cumpărător și la vânzător: intabulare 0,5%, impozit „—” cu „nu se reține la notar”", () => {
    window.localStorage.setItem(calculatorPrefsKey("u1"), JSON.stringify({ buyer: "company", seller: "company" }));
    show();
    type("Preț în lei", "454699");
    expect(text("calculator-buyer")[1]).toBe("8.486 lei");
    expect(text("calculator-seller-tax")).toEqual(["Impozitul vânzătorului", "—", "nu se reține la notar"]);
    expect(document.querySelector(".calc-bar")?.getAttribute("aria-label")).toBe("Notar 6.213 lei, intabulare 2.273 lei");
  });

  it("câmp gol sau greșit: „—” peste tot, niciodată NaN, pe toate filele", () => {
    show();
    for (const price of ["", "abc", "-5", "0", "1.2.3"]) {
      type("Preț în euro", price);
      for (const name of ["Notar", "Comision", "Rată"]) {
        act(() => tab(name).click());
        expect(cardEl().textContent).not.toMatch(/NaN|Infinity|undefined/);
        expect(document.querySelector('[role="tabpanel"] [data-testid^="calculator-"] p:nth-child(2)')?.textContent).toBe("—");
      }
      expect(field("Preț în lei").value).toBe("");
      expect(field("Preț în lei").placeholder).toBe("—");
    }
    act(() => tab("Rată").click());
    type("Preț în euro", "85000");
    type("Ani", "x");
    expect(text("calculator-loan")).toEqual(["Rata lunară", "—", "—"]);
    expect(cardEl().textContent).not.toMatch(/NaN/);
  });

  it("fila Comision: 2% implicit, suma în euro și paritatea în lei scrisă mic", () => {
    show();
    type("Preț în euro", "85000");
    act(() => tab("Comision").click());
    expect(field("Comision, %").value).toBe("2");
    expect(text("calculator-commission")).toEqual(["Comision", "1.700 €", "8.500 lei"]);
    type("Comision, %", "2,5");
    expect(text("calculator-commission")).toEqual(["Comision", "2.125 €", "10.625 lei"]);
  });

  it("fila Rată: 15%, 6%, 30 de ani → circa 433 € pe lună, cu bara credit–dobândă; dobândă 0 împarte creditul la luni", () => {
    show();
    type("Preț în euro", "85000");
    act(() => tab("Rată").click());
    expect([field("Avans, %").value, field("Dobândă, %").value, field("Ani").value]).toEqual(["15", "6", "30"]);
    expect(text("calculator-loan")).toEqual(["Rata lunară", "433 €", "2.166 lei"]);
    expect(document.querySelector(".calc-bar")?.getAttribute("aria-label")).toBe("Credit 72.250 €, dobândă totală 83.693 €");
    type("Dobândă, %", "0");
    expect(text("calculator-loan")[1]).toBe("201 €");
    expect(document.querySelector(".calc-bar")?.getAttribute("aria-label")).toBe("Credit 72.250 €, dobândă totală 0 €");
  });

  it("înălțimea cardului nu se schimbă între file: 384 px pe calculator, cu conținutul filei în spațiul rămas", () => {
    show();
    const body = () => document.querySelector<HTMLElement>("[data-calc-body]")!;
    const start = [cardEl().className, body().className];
    // 344 px de conținut + marginile cardului (20 px sus și jos) = 384 px, când coloana e lată cât pe calculator.
    expect(start[1]).toContain("@[22rem]:h-[344px]");
    expect(start[1]).toContain("flex-col");
    expect(start[0]).toContain("@container");
    expect(readFileSync(resolve(process.cwd(), "src/styles.css"), "utf8")).toContain(".hb-panel { padding: 20px 22px; }");
    for (const name of ["Comision", "Rată", "Notar"]) {
      act(() => tab(name).click());
      expect([cardEl().className, body().className]).toEqual(start);
      const panel = document.querySelector<HTMLElement>('[role="tabpanel"]')!;
      expect(panel.className).toContain("@[22rem]:min-h-0 @[22rem]:overflow-y-auto");
      // În coloane înguste fila are aceeași înălțime minimă, deci cardul nu sare când se schimbă fila.
      expect(panel.className).toContain("min-h-[11.75rem] flex-1");
    }
    // Pe ecrane înguste nu există înălțime fixă: cardul crește cât cere textul.
    expect(start.join(" ")).not.toMatch(/(^|\s)h-\[/);
  });

  it("alegerile se țin minte separat pe utilizator; prețul nu se ține minte", () => {
    show({ userId: "u1" });
    type("Preț în euro", "85000");
    act(() => tab("Rată").click());
    type("Avans, %", "20");
    type("Dobândă, %", "5,4");
    type("Ani", "25");
    act(() => tab("Comision").click());
    type("Comision, %", "3");
    expect(saved("u1")).toEqual({ tab: "commission", buyer: "person", seller: "over3", commission: "3", down: "20", interest: "5,4", years: "25" });
    expect(JSON.stringify(window.localStorage)).not.toContain("85000");
    expect(saved("u2")).toBeNull();
    // Alt utilizator pe același browser pornește de la valorile implicite.
    show({ userId: "u2" });
    expect(tab("Notar").getAttribute("aria-selected")).toBe("true");
    expect(field("Preț în euro").value).toBe("");
    // Primul utilizator își regăsește alegerile, fără preț.
    show({ userId: "u1" });
    expect(tab("Comision").getAttribute("aria-selected")).toBe("true");
    expect(field("Comision, %").value).toBe("3");
    expect(field("Preț în euro").value).toBe("");
    // Fără utilizator cunoscut nu se scrie nimic.
    window.localStorage.clear();
    show({ userId: null });
    act(() => tab("Rată").click());
    expect(window.localStorage.length).toBe(0);
  });

  it("tastatură și etichete: filele se schimbă cu săgețile, fiecare câmp are etichetă", () => {
    show();
    const list = document.querySelector('[role="tablist"]')!;
    expect(list.getAttribute("aria-label")).toBe("Ce calculezi");
    expect([...document.querySelectorAll<HTMLElement>('[role="tab"]')].map((el) => el.tabIndex)).toEqual([0, -1, -1]);
    const press = (key: string) => act(() => { list.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true })); });
    press("ArrowRight");
    expect(tab("Comision").getAttribute("aria-selected")).toBe("true");
    press("ArrowRight");
    press("ArrowRight");
    expect(tab("Notar").getAttribute("aria-selected")).toBe("true");
    press("ArrowLeft");
    expect(tab("Rată").getAttribute("aria-selected")).toBe("true");
    press("Home");
    expect(tab("Notar").getAttribute("aria-selected")).toBe("true");
    const panel = document.querySelector('[role="tabpanel"]')!;
    expect(panel.getAttribute("aria-labelledby")).toBe(tab("Notar").id);
    for (const name of ["Notar", "Comision", "Rată"]) {
      act(() => tab(name).click());
      for (const control of cardEl().querySelectorAll<HTMLElement>("input, [data-choice]")) expect(document.querySelector(`label[for="${control.id}"]`)?.textContent).toBeTruthy();
    }
  });

  it("mișcare numai la acțiunea omului, oprită de „reducerea mișcării”", () => {
    show();
    // La deschidere nimic nu se mișcă: fără intrarea filei, fără rotirea monedei, bare goale.
    expect(document.querySelector(".calc-in")).toBeNull();
    expect(document.querySelector(".calc-coin")).toBeNull();
    expect(document.querySelector<HTMLElement>(".calc-bar")?.style.getPropertyValue("--a")).toBe("0");
    expect(document.querySelector<HTMLElement>(".calc-pill")?.style.transform).toBe("translateX(0%)");
    type("Preț în euro", "85000");
    expect(document.querySelector(".calc-coin")?.getAttribute("data-coin")).toBe("1");
    act(() => tab("Rată").click());
    expect(document.querySelector('[role="tabpanel"]')?.className).toContain("calc-in");
    expect(document.querySelector<HTMLElement>(".calc-pill")?.style.transform).toBe("translateX(200%)");
    // Cu „reducerea mișcării”, rezultatul apare direct, fără cifre intermediare.
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: query.includes("reduce"), addEventListener: () => undefined, removeEventListener: () => undefined }));
    type("Preț în euro", "170000");
    expect(text("calculator-loan")[1]).toBe("866 €");
    const css = readFileSync(resolve(process.cwd(), "src/styles.css"), "utf8");
    const reduced = css.slice(css.indexOf("@media (prefers-reduced-motion: reduce)", css.indexOf("motion-crm:start")), css.indexOf("motion-crm:end"));
    expect(reduced).toContain(".calc-in, .calc-coin { animation: none; }");
    expect(reduced).toContain(".calc-pill, .calc-bar i { transition: none; }");
    // Numai transform: barele și fila nu animă lățimi.
    expect(css).toContain(".calc-bar i:first-child { transform-origin: left; transform: scaleX(var(--a, 0)); }");
    expect(css).toContain(".calc-pill { transition: transform var(--dur-base) var(--ease-out); }");
  });

  it("fără „reducerea mișcării”, cifrele urcă spre rezultat în circa o jumătate de secundă", () => {
    vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame", "performance"] });
    try {
      vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: () => undefined, removeEventListener: () => undefined }));
      show();
      act(() => tab("Comision").click());
      type("Preț în euro", "100000");
      act(() => { vi.advanceTimersByTime(200); });
      const midway = Number(text("calculator-commission")[1]?.replace(/[^\d]/g, ""));
      expect(midway).toBeGreaterThan(0);
      expect(midway).toBeLessThan(2000);
      act(() => { vi.advanceTimersByTime(400); });
      expect(text("calculator-commission")[1]).toBe("2.000 €");
    } finally {
      vi.useRealTimers();
    }
  });
});
