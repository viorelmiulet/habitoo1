// @vitest-environment jsdom
// AB5 — prețul planului Solo, scris într-un singur fel: „5 € + TVA pe lună” și „Facturat anual: 60 € + TVA pe an”, la
// „Lunar” și la „Anual”, pe prima pagină, pe pagina Prețuri, în comparație, în înscriere, în markdown, llms și în
// datele structurate. Celelalte planuri rămân cum erau.
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { HomePricingSection } from "@/components/marketing/HomePricingSection";
import { planOffersJsonLd } from "@/components/marketing/structured-data";
import { buildLlmsTxt } from "@/lib/blog-discovery";
import { buildLlmsFullTxt } from "@/lib/marketing/llms-full";
import { compareCost, exampleSentence, habitooPriceSentence } from "@/lib/marketing/comparison-content";
import {
  ANNUAL_DISCOUNT_SENTENCE, PLAN_KEYS, PRICING_INTRO, PRICING_MAIN_ANSWER, annualBilledPrice, annualDiscountAnswer, annualDiscountFaqAnswer,
  planCardPrice, planCostAnswer, planLlmsLine, plansOverviewAnswer,
} from "@/lib/marketing/plan-copy";
import { SOLO_ANNUAL_ONLY_MESSAGE, planTermRefusal } from "@/lib/plans";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("@tanstack/react-router", async (orig) => {
  const actual = await orig<typeof import("@tanstack/react-router")>();
  const Link = ({ children, to, params: _p, search: _s, activeProps: _a, ...rest }: Record<string, unknown>) => <a href={String(to)} {...rest}>{children as never}</a>;
  return { ...actual, Link };
});

const SOLO_CARD = { amount: 5, unit: "+ TVA pe lună", note: "Facturat anual: 60 € + TVA pe an", discount: null };
const SOLO_SENTENCE = "5 € + TVA pe lună, facturat anual, 60 € + TVA pe an";
const read = (path: string) => readFileSync(path, "utf8");
const llms = buildLlmsTxt([], new Date("2026-12-29T12:00:00Z"), false, null);
const llmsFull = buildLlmsFullTxt();

let root: ReturnType<typeof createRoot> | null = null;
let host: HTMLElement;
beforeEach(() => {
  vi.stubGlobal("IntersectionObserver", class { observe() {} disconnect() {} });
  window.matchMedia = (() => ({ matches: false, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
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
const text = (el: Element) => (el.textContent ?? "").replace(/\s+/g, " ").trim();

describe("AB5: cardul Solo, același la „Lunar” și la „Anual”", () => {
  it("sursa comună a cardurilor dă același preț în ambele poziții, fără reducere", () => {
    expect(planCardPrice("solo", "monthly")).toEqual(SOLO_CARD);
    expect(planCardPrice("solo", "annual")).toEqual(SOLO_CARD);
    // Celelalte planuri: neschimbate.
    expect(PLAN_KEYS.slice(1).map((key) => planCardPrice(key, "monthly").amount)).toEqual([30, 50, 200]);
    expect(PLAN_KEYS.slice(1).map((key) => planCardPrice(key, "annual").amount)).toEqual([15, 25, 100]);
    expect(PLAN_KEYS.slice(1).map((key) => planCardPrice(key, "annual").discount)).toEqual([50, 50, 50]);
  });

  it("prima pagină: cardul Solo nu se schimbă la comutare, iar celelalte da", () => {
    act(() => root!.render(<HomePricingSection />));
    const card = (plan: string) => [...host.querySelectorAll("h3")].find((h) => h.textContent === plan)!.closest<HTMLElement>("[data-plan]")!;
    const button = (label: string) => [...host.querySelectorAll("button")].find((b) => b.textContent === label)!;
    // SP1: cardul are prețul, câte conturi și apoi nota de facturare; aici contează prețul și nota.
    const lines = (plan: string) => [...card(plan).querySelectorAll("p")].filter((_, index) => index !== 1).slice(0, 2).map(text);
    const monthly = lines("Solo");
    // Suma și unitatea sunt două elemente alăturate, despărțite pe ecran printr-un spațiu de așezare.
    expect(monthly).toEqual(["5 € + TVA pe lună", "Facturat anual: 60 € + TVA pe an"]);
    expect(lines("Basic")).toEqual(["30 € + TVA pe lună", "Facturat lunar"]);
    act(() => button("Anual").click());
    expect(lines("Solo")).toEqual(monthly);
    expect(lines("Basic")[0]).toBe("15 € + TVA pe lună");
    for (const forbidden of ["Numai plată anuală", "reducere", "/an +", "în loc de"]) expect(text(card("Solo")).replace("60 € + TVA pe an", "")).not.toContain(forbidden);
    expect(card("Solo").querySelector("s, del, .line-through")).toBeNull();
  });

  it("pagina Prețuri și înscrierea folosesc aceeași sursă, fără eticheta veche", () => {
    expect(read("src/components/marketing/PlanCards.tsx")).toContain("planCardPrice(p.key, cycle)");
    const onboarding = read("src/routes/_authenticated/onboarding.tsx");
    expect(onboarding).toContain("const fixed = planFixedPrice(k);");
    expect(onboarding).toContain("_requested_term: requestTerm,");
    expect(onboarding).toContain("const requestTerm = planRequestTerm(plan, term);");
    expect(onboarding).not.toMatch(/disabled=\{!offered\}|setPlan\("basic"\)/);
    for (const file of ["src/lib/plans.ts", "src/lib/marketing/plan-copy.ts", "src/routes/preturi.tsx", "src/routes/_authenticated/onboarding.tsx", "src/components/app/SubscriptionChoiceView.tsx", "src/components/marketing/HomePricingSection.tsx", "src/routes/comparatie.cost-crm-pe-agentie-vs-pe-agent.tsx", "src/lib/marketing/comparison-content.ts"]) {
      expect(read(file), file).not.toMatch(/Numai plată anuală|ANNUAL_ONLY_LABEL/);
    }
  });

  it("refuzul pentru Solo lunar rămâne", () => {
    expect(planTermRefusal("solo", "30d")).toBe(SOLO_ANNUAL_ONLY_MESSAGE);
    expect(SOLO_ANNUAL_ONLY_MESSAGE).toBe("Planul Solo are numai plată anuală.");
  });
});

describe("AB5: aceleași cifre în texte, markdown, llms și date structurate", () => {
  it("propoziția comună", () => {
    expect(annualBilledPrice("solo")).toBe(SOLO_SENTENCE);
  });
  it("întrebările frecvente și textele explicative", () => {
    expect(plansOverviewAnswer()).toContain(`Solo la ${SOLO_SENTENCE}, cu un singur cont;`);
    expect(planCostAnswer()).toContain(`Planul Solo costă ${SOLO_SENTENCE}, și are un singur cont.`);
    expect(annualDiscountAnswer()).toContain(`Solo se plătește o dată pe an: ${SOLO_SENTENCE}.`);
    expect(annualDiscountFaqAnswer()).toContain(`Solo se plătește o dată pe an: ${SOLO_SENTENCE}.`);
    for (const sentence of [ANNUAL_DISCOUNT_SENTENCE, PRICING_INTRO, PRICING_MAIN_ANSWER]) expect(sentence).toMatch(/Solo se plătește o dată pe an\./);
  });
  it("comparația", () => {
    const solo = compareCost(1, 20);
    expect(habitooPriceSentence(solo)).toBe(`${SOLO_SENTENCE}.`);
    expect(exampleSentence(solo)).toContain(`Cu Habitoo Solo: ${SOLO_SENTENCE}.`);
    expect(read("src/routes/comparatie.cost-crm-pe-agentie-vs-pe-agent.tsx")).toContain("{annualBilledPrice(r.plan)}");
  });
  it.each(["preturi.md", "home.md"])("markdown: %s", (file) => {
    const md = read(`src/lib/marketing/content/${file}`);
    const section = md.slice(md.search(/^#{2,3} Solo$/m));
    expect(section.slice(0, section.search(/^#{2,3} Basic$/m))).toMatch(/\n5 € \+ TVA pe lună\n\n[Uu]n singur cont\n\nFacturat anual: 60 € \+ TVA pe an\n\n/); // SP5: ordinea paginii
    expect(md).not.toMatch(/Numai plată anuală|60 € \+ TVA \/an|Solo la 60 €/);
    expect(md).toContain(SOLO_SENTENCE);
  });
  it("llms.txt și llms-full", () => {
    expect(planLlmsLine("solo")).toBe(`Solo: ${SOLO_SENTENCE}, un singur cont.`);
    expect(llms).toContain(`- ${planLlmsLine("solo")}`);
    expect(llmsFull).toContain(planLlmsLine("solo"));
    for (const body of [llms, llmsFull]) expect(body).not.toMatch(/numai (?:cu )?plată anuală|Solo: 60 €|Solo la 60 €/i);
  });
  it("datele structurate: suma facturată pe an, iar descrierea spune și prețul pe lună", () => {
    const offers = planOffersJsonLd()["offers"] as { name: string; price: number; description: string; priceSpecification: { unitText: string; price: number } }[];
    const solo = offers.find((o) => o.name === "Solo");
    expect(solo).toMatchObject({ price: 60, priceSpecification: { price: 60, unitText: "YEAR" } });
    expect(solo?.description).toBe(`Planul Solo Habitoo CRM, un singur cont, ${SOLO_SENTENCE}.`);
    expect(offers.slice(1).map((o) => [o.price, o.priceSpecification.unitText])).toEqual([[30, "MONTH"], [50, "MONTH"], [200, "MONTH"]]);
  });
});
