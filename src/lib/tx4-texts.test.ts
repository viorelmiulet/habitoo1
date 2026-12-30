// TX4 — sumele planurilor se scriu ca la Abonament („30 € + TVA pe lună”, „Facturat anual: 1.200 € + TVA pe an”) și
// la înscriere, pe prima pagină, pe pagina Prețuri, în calculatorul de cost și în emailuri, prin aceeași funcție.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { PLAN_KEYS, PLAN_PRICES, planAmountLabel, planAmountParts, planAnnualBilledLabel, planAnnualTotal, planFixedPrice, planPriceLabel } from "@/lib/plans";
import {
  annualBilledPrice, annualDiscountAnswer, annualDiscountFaqAnswer, planCardAmount, planCardPrice, planCostAnswer, planLlmsLine, plansOverviewAnswer,
} from "@/lib/marketing/plan-copy";
import { CALCULATOR_EXAMPLE, compareCost, exampleSentence, habitooPriceSentence } from "@/lib/marketing/comparison-content";
import { planOfferPrice } from "@/components/marketing/structured-data";
import { HomePricingSection } from "@/components/marketing/HomePricingSection";
import { sendSubscriptionEmail } from "@/lib/subscription-request-email";

vi.mock("@tanstack/react-router", async (original) => ({
  ...(await original<typeof import("@tanstack/react-router")>()),
  Link: ({ to, children }: { to: string; children: unknown }) => createElement("a", { href: to }, children as never),
}));

const source = (path: string) => readFileSync(path, "utf8");

/** Formele vechi ale unei sume de plan: „+ TVA/lună”, „+ TVA /lună”, „60 €/an + TVA”, „30€”. */
const OLD_FORMS: [string, RegExp][] = [
  ["TVA urmat de „/lună” sau „/an”", /TVA\s*\/\s*(?:lună|an(?!\p{L}))/u],
  ["„€/an”", /€\s*\/\s*an\b/],
  ["„/an + TVA”", /\/\s*an\s*\+\s*TVA/],
  ["suma lipită de „€” lângă TVA", /\d€\s*\+\s*TVA|\d€\s*\/\s*an/],
];
const oldForms = (text: string) => OLD_FORMS.filter(([, pattern]) => pattern.test(text)).map(([name]) => name);

/** Fișierele în care apare o sumă de plan: aici nu rămâne niciun „/lună” și niciun „€” lipit de cifră sau de `}`. */
const PLAN_SURFACES = [
  "src/lib/plans.ts", "src/lib/marketing/plan-copy.ts", "src/routes/_authenticated/onboarding.tsx", "src/routes/preturi.tsx",
  "src/components/marketing/HomePricingSection.tsx", "src/components/app/SubscriptionChoiceView.tsx",
  "src/routes/comparatie.cost-crm-pe-agentie-vs-pe-agent.tsx", "src/lib/subscription-request-email.ts",
  "src/lib/marketing/content/home.md", "src/lib/marketing/content/preturi.md",
];
const STRICT = /\/\s*lună|[\d}]€/;

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === "node_modules" || name === "fixtures" ? [] : files(path);
    return /\.(?:tsx?|md|json)$/.test(name) && !/\.test\.|\.gen\./.test(name) ? [path] : [];
  });
}

describe("o singură funcție pentru sumele planurilor", () => {
  it("scrie suma întreagă și cele două bucăți ale cardului la fel", () => {
    expect(planAmountLabel(30, "lună")).toBe("30 € + TVA pe lună");
    expect(planAmountLabel(1200, "an")).toBe("1.200 € + TVA pe an");
    expect(planAmountParts(1200, "an")).toEqual({ value: "1.200 €", unit: "+ TVA pe an" });
    for (const amount of [5, 30, 200, 1200]) expect(`${planAmountParts(amount, "lună").value} ${planAmountParts(amount, "lună").unit}`).toBe(planAmountLabel(amount, "lună"));
    expect(planAnnualBilledLabel(100)).toBe("Facturat anual: 1.200 € + TVA pe an");
    expect(planCardAmount(1200)).toBe("1.200 €");
  });

  it("cardul Solo: același preț la „Lunar” și la „Anual”, scris ca la Abonament", () => {
    const solo = { amount: 5, unit: "+ TVA pe lună", note: "Facturat anual: 60 € + TVA pe an" };
    expect(planFixedPrice("solo")).toEqual(solo);
    expect(planCardPrice("solo", "monthly")).toEqual({ ...solo, discount: null });
    expect(planCardPrice("solo", "annual")).toEqual({ ...solo, discount: null });
  });

  it("cardurile de pe prima pagină și de pe Prețuri", () => {
    expect(PLAN_KEYS.map((key) => planCardPrice(key, "monthly").unit)).toEqual(Array(4).fill("+ TVA pe lună"));
    expect(PLAN_KEYS.slice(1).map((key) => planCardPrice(key, "annual").note)).toEqual([
      "Facturat anual: 180 € + TVA pe an, cu 50% reducere (în loc de 30 € + TVA pe lună)",
      "Facturat anual: 300 € + TVA pe an, cu 50% reducere (în loc de 50 € + TVA pe lună)",
      "Facturat anual: 1.200 € + TVA pe an, cu 50% reducere (în loc de 200 € + TVA pe lună)",
    ]);
    const text = renderToStaticMarkup(createElement(HomePricingSection)).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
    for (const key of PLAN_KEYS) expect(text).toContain(planAmountLabel(planCardPrice(key, "monthly").amount, "lună"));
    expect(text).toContain("Facturat anual: 60 € + TVA pe an");
    expect(oldForms(text)).toEqual([]);
    expect(text).not.toMatch(STRICT);
    // PR1: ambele pagini arată cardul comun.
    for (const page of ["src/components/marketing/PlanCards.tsx"]) {
      expect(source(page), page).toContain("planCardAmount(shown.amount)");
      expect(source(page), page).toContain("shown.unit");
    }
  });

  it("alegerea planului la înscriere folosește aceleași funcții ca Abonament", () => {
    const onboarding = source("src/routes/_authenticated/onboarding.tsx");
    expect(onboarding).toContain('planAmountParts(fixed?.amount ?? price ?? PLAN_PRICES[k].annualMonthly, "lună")');
    expect(onboarding).toContain("planAnnualBilledLabel(PLAN_PRICES[k].annualMonthly)");
    expect(onboarding).toContain("{fixed.note}");
    const subscription = source("src/components/app/SubscriptionChoiceView.tsx");
    for (const name of ["planAmountParts(", "planAnnualBilledLabel("]) expect(subscription).toContain(name);
    for (const page of [onboarding, subscription]) expect(page).not.toMatch(/TVA|thousands\(/);
  });

  it("întrebările frecvente, llms și textele de pe site", () => {
    expect(planLlmsLine("basic")).toBe("Basic: 30 € + TVA pe lună, până la 5 agenți, inclusiv administratorul; plata anuală: 180 € + TVA pe an (15 € + TVA pe lună echivalent), reducere 50%.");
    expect(planLlmsLine("unlimited")).toContain("plata anuală: 1.200 € + TVA pe an (100 € + TVA pe lună echivalent)");
    expect(annualBilledPrice("solo")).toBe("5 € + TVA pe lună, facturat anual, 60 € + TVA pe an");
    expect(plansOverviewAnswer()).toContain("Basic la 30 € + TVA pe lună, pentru până la 5 agenți");
    expect(planCostAnswer()).toContain("Planul Basic costă 30 € + TVA pe lună, Pro 50 € + TVA pe lună, iar Unlimited 200 € + TVA pe lună.");
    const totals = "180 € + TVA pe an pentru Basic, 300 € + TVA pe an pentru Pro și 1.200 € + TVA pe an pentru Unlimited";
    expect(annualDiscountAnswer()).toContain(totals);
    expect(annualDiscountFaqAnswer()).toContain(totals);
    const all = [...PLAN_KEYS.map(planLlmsLine), plansOverviewAnswer(), planCostAnswer(), annualDiscountAnswer(), annualDiscountFaqAnswer()].join("\n");
    expect(oldForms(all)).toEqual([]);
    expect(all).not.toMatch(STRICT);
  });

  it("calculatorul de cost", () => {
    const team = compareCost(CALCULATOR_EXAMPLE.agents, CALCULATOR_EXAMPLE.pricePerAgent);
    expect(habitooPriceSentence(team)).toBe("50 € + TVA pe lună la plata lunară sau 300 € + TVA pe an la plata anuală, cu 50% reducere.");
    expect(habitooPriceSentence(compareCost(40, 20))).toBe("200 € + TVA pe lună la plata lunară sau 1.200 € + TVA pe an la plata anuală, cu 50% reducere.");
    expect(habitooPriceSentence(compareCost(1, 20))).toBe("5 € + TVA pe lună, facturat anual, 60 € + TVA pe an.");
    expect(exampleSentence(team)).toContain(habitooPriceSentence(team));
    const page = source("src/routes/comparatie.cost-crm-pe-agentie-vs-pe-agent.tsx");
    for (const call of ['<PlanSum amount={r.habitooMonthly} period="lună" />', 'planAmountLabel(r.habitooAnnualMonthlyBilling, "an")', '<PlanSum amount={r.habitooAnnual} period="an" />', "const label = planAmountLabel(amount, period);"]) expect(page).toContain(call);
    expect(page).not.toContain("+ TVA");
  });

  it("emailul cererii de abonament, fără nicio trimitere reală", async () => {
    const send = vi.fn().mockResolvedValue({ sent: true });
    const request = { requestId: "cerere-tx4", agency: "Agenția Exemplu", requester: "Ana Exemplu", note: "" };
    const annual = await sendSubscriptionEmail({ ...request, plan: "unlimited", term: "12m" }, "inbox@example.test", { send, save: async () => {}, now: () => "2026-12-30T10:00:00Z" });
    expect(annual.text).toContain(planPriceLabel("unlimited", "12m"));
    expect(annual.text).toContain("100 € + TVA pe lună, facturat anual: 1.200 € + TVA pe an");
    const monthly = await sendSubscriptionEmail({ ...request, plan: "basic", term: "30d" }, "inbox@example.test", { send, save: async () => {}, now: () => "2026-12-30T10:00:00Z" });
    expect(monthly.text).toContain("30 € + TVA pe lună");
    expect(oldForms(`${annual.text}\n${monthly.text}`)).toEqual([]);
    expect(send).toHaveBeenCalledTimes(2); // numai dublura din test
  });
});

describe("valorile rămân aceleași", () => {
  it("prețurile, totalurile anuale și datele structurate", () => {
    expect(PLAN_PRICES).toEqual({
      solo: { monthly: null, annualMonthly: 5, annualDiscount: false },
      basic: { monthly: 30, annualMonthly: 15, annualDiscount: true },
      pro: { monthly: 50, annualMonthly: 25, annualDiscount: true },
      unlimited: { monthly: 200, annualMonthly: 100, annualDiscount: true },
    });
    expect(PLAN_KEYS.map((key) => planAnnualTotal(key))).toEqual([60, 180, 300, 1200]);
    expect(PLAN_KEYS.map(planOfferPrice)).toEqual([
      { price: 60, unitText: "YEAR" }, { price: 30, unitText: "MONTH" }, { price: 50, unitText: "MONTH" }, { price: 200, unitText: "MONTH" },
    ]);
    expect(PLAN_KEYS.map((key) => [planCardPrice(key, "monthly").amount, planCardPrice(key, "annual").amount])).toEqual([[5, 5], [30, 15], [50, 25], [200, 100]]);
    expect(compareCost(8, 20)).toMatchObject({ plan: "pro", currentMonthly: 160, currentAnnual: 1920, habitooMonthly: 50, habitooAnnualMonthlyBilling: 600, habitooAnnual: 300, annualDiscount: 50, annualSavings: 1620 });
  });
});

describe("forma veche nu reapare", () => {
  it("căutarea recunoaște formele vechi și lasă în pace forma nouă și chiriile", () => {
    for (const old of ["30€ + TVA/lună", "5 € + TVA /lună", "Facturat anual, 60 €/an + TVA", "facturat anual, 1200€/an + TVA", "1.200 €/an"]) expect(oldForms(old), old).not.toEqual([]);
    for (const fine of ["30 € + TVA pe lună", "Facturat anual: 1.200 € + TVA pe an", "450 €/lună", "2% + TVA din prețul de vânzare", "2.350 €/m²"]) expect(oldForms(fine), fine).toEqual([]);
    expect(STRICT.test("{price}€")).toBe(true);
    expect(STRICT.test("5 € + TVA /lună")).toBe(true);
  });

  it("în niciun fișier al site-ului, al platformei sau al aplicației de telefon", () => {
    const found = [...files("src"), ...files("expo/app"), ...files("expo/components"), ...files("expo/lib")]
      .flatMap((path) => source(path).split("\n").flatMap((line, i) => oldForms(line).map((name) => `${path}:${i + 1} ${name}`)));
    expect(found).toEqual([]);
  });

  it("în locurile unde apare o sumă de plan nu rămâne niciun „/lună” și niciun „€” lipit", () => {
    const found = PLAN_SURFACES.flatMap((path) => source(path).split("\n").flatMap((line, i) => (STRICT.test(line) ? [`${path}:${i + 1}`] : [])));
    expect(found).toEqual([]);
  });
});
