// AB2 — planurile noi pe site-ul public: niciun preț sau limită veche, aceleași valori ca `plans.ts` peste tot,
// comutatorul Lunar/Anual la cele patru planuri și îndrumarea după numărul de agenți.
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { buildLlmsTxt } from "@/lib/blog-discovery";
import { MAIN_ANSWERS } from "@/lib/marketing/answer-content";
import { ALTERNATIVE_PAGE, COMPARISON_HUB, COST_CALCULATOR, compareCost, planForAgents } from "@/lib/marketing/comparison-content";
import { buildLlmsFullTxt } from "@/lib/marketing/llms-full";
import {
  ANNUAL_DISCOUNT_SENTENCE, PRICING_INTRO, PRICING_MAIN_ANSWER, agentLimitAnswer, annualDiscountAnswer, annualDiscountFaqAnswer, annualDiscountPercent,
  planCardPrice, planChoiceAnswer, planCostAnswer, planLlmsLine, plansOverviewAnswer, publicPlanSeats,
} from "@/lib/marketing/plan-copy";
import { PUBLIC_FAQ_GROUPS } from "@/lib/marketing/public-faq";
import { PLAN_AGENT_LIMITS, PLAN_KEYS, PLAN_LABELS, PLAN_PRICES, planAnnualTotal } from "@/lib/plans";
import { Route as Home } from "@/routes/index";
import { Route as Pricing } from "@/routes/preturi";
import { HOME_FAQ } from "./home/home-content";
import { HomePricingSection } from "./HomePricingSection";
import { planOffersJsonLd } from "./structured-data";

vi.mock("@tanstack/react-router", async (original) => ({
  ...(await original<typeof import("@tanstack/react-router")>()),
  Link: ({ to, children }: { to: string; children: React.ReactNode }) => <a href={to}>{children}</a>,
}));

type Head = { meta: Record<string, string>[]; scripts: { children: string }[] };
const head = (route: { options: { head?: unknown } }) => (route.options.head as (c: unknown) => Head)({});
const headText = (route: { options: { head?: unknown } }) => {
  const h = head(route);
  return [...h.meta.map((m) => m["title"] ?? m["content"] ?? ""), ...h.scripts.map((s) => s.children)].join("\n");
};
const plain = (html: string) => html.replace(/<!-- -->/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
const CONTENT = "src/lib/marketing/content";
const markdown = Object.fromEntries(readdirSync(CONTENT).map((file) => [file, readFileSync(`${CONTENT}/${file}`, "utf8")]));
const llms = buildLlmsTxt([], new Date("2026-12-29T12:00:00Z"), false, null);
const llmsFull = buildLlmsFullTxt();
const homeCards = plain(renderToStaticMarkup(<HomePricingSection />));

/** Toate textele publice despre planuri, fiecare cu numele locului din care vine. */
const PUBLIC_TEXTS: Record<string, string> = {
  ...Object.fromEntries(Object.entries(markdown).map(([file, text]) => [`content/${file}`, text])),
  "llms.txt": llms,
  "llms-full.txt": llmsFull,
  "prima pagină: carduri": homeCards,
  "prima pagină: întrebări": JSON.stringify(HOME_FAQ),
  "prima pagină: head": headText(Home),
  "prețuri: head": headText(Pricing),
  "prețuri: sursa paginii": readFileSync("src/routes/preturi.tsx", "utf8"),
  "prima pagină: sursa secțiunii": readFileSync("src/components/marketing/HomePricingSection.tsx", "utf8"),
  "întrebări frecvente": JSON.stringify(PUBLIC_FAQ_GROUPS),
  "răspunsuri scurte": JSON.stringify(MAIN_ANSWERS),
  "comparație": JSON.stringify([COMPARISON_HUB, COST_CALCULATOR, ALTERNATIVE_PAGE]),
  "calculator: sursa paginii": readFileSync("src/routes/comparatie.cost-crm-pe-agentie-vs-pe-agent.tsx", "utf8"),
  "date structurate": JSON.stringify(planOffersJsonLd()),
};

/** Prețurile și limitele dinaintea planurilor noi. „100 €/lună echivalent” este prețul nou al planului Unlimited la plata anuală. */
const OLD: [string, RegExp][] = [
  ["10 €, 40 €, 240 € sau 600 €", /(?<![\d.,])(?:10|40|240|600) ?€/],
  ["100 € pe lună", /(?<![\d.,])100 ?€ ?\+ TVA ?(?:\/| pe )lună(?! echivalent)/],
  ["3 agenți", /(?<!\d)3 agenți/],
  ["trei planuri", /trei planuri/i],
  ["reducere anunțată pentru toate planurile", /Anual · -50%|toate planurile[^.]*(?:reducere|50 ?%)|(?:reducere|50 ?%)[^.]*toate planurile/i],
];
/** Unde poate apărea „60 €”: numai ca total anual al planului Solo (pe cardul lui: „Facturat anual: 60 € + TVA pe an”). */
const sixtyOutsideSolo = (text: string) => text.split(/\n|(?<=[.;])\s/).filter((line) => /(?<![\d.,])60 ?€/.test(line) && !/Solo/.test(line) && line.trim() !== "Facturat anual: 60 € + TVA pe an");

describe("AB2: niciun text public nu mai conține prețurile sau limitele vechi", () => {
  it("regulile prind valorile vechi și lasă valorile noi", () => {
    const old = "Basic la 10 € + TVA pe lună, pentru până la 3 agenți; Pro la 40 €; 240 €/an; 600 €/an; Unlimited la 100 € + TVA pe lună. Habitoo are trei planuri. Anual · -50%";
    for (const [name, rule] of OLD) expect(rule.test(old), name).toBe(true);
    const fresh = [plansOverviewAnswer(), planCostAnswer(), annualDiscountAnswer(), agentLimitAnswer(), ...PLAN_KEYS.map(planLlmsLine), "1.200 € + TVA pe an", "13 agenți"].join("\n");
    for (const [name, rule] of OLD) expect(rule.test(fresh), name).toBe(false);
    expect(sixtyOutsideSolo("60 € + TVA pe an pentru Basic.")).toHaveLength(1);
    expect(sixtyOutsideSolo(fresh)).toEqual([]);
  });
  it.each(Object.keys(PUBLIC_TEXTS))("%s", (name) => {
    const text = PUBLIC_TEXTS[name] ?? "";
    for (const [label, rule] of OLD) expect(text.match(rule)?.[0] ?? null, label).toBeNull();
    expect(sixtyOutsideSolo(text)).toEqual([]);
  });
  it("fișierul cu valorile vechi nu mai există și nimic nu îl mai folosește", () => {
    expect(existsSync("src/lib/marketing/public-plans.ts")).toBe(false);
    for (const [name, text] of Object.entries(PUBLIC_TEXTS)) expect(text, name).not.toContain("public-plans");
  });
});

describe("AB2: aceleași prețuri ca plans.ts", () => {
  it("valorile din plans.ts sunt cele stabilite", () => {
    expect(PLAN_KEYS).toEqual(["solo", "basic", "pro", "unlimited"]);
    expect(PLAN_KEYS.map((key) => [PLAN_PRICES[key].monthly, planAnnualTotal(key), PLAN_AGENT_LIMITS[key]])).toEqual([[null, 60, 1], [30, 180, 5], [50, 300, 10], [200, 1200, null]]);
    expect(PLAN_KEYS.map(publicPlanSeats)).toEqual(["un singur cont", "până la 5 agenți, inclusiv administratorul", "până la 10 agenți, inclusiv administratorul", "agenți fără limită"]);
  });
  it.each(PLAN_KEYS)("%s: carduri, markdown, llms.txt, llms-full și date structurate", (key) => {
    const card = planCardPrice(key, "monthly");
    const cardText = `${card.amount} € ${card.unit}`;
    // SP1: ordinea din modelul aprobat — prețul, câte conturi, apoi cum se facturează.
    // PR1: cardul comun scrie locurile cu majusculă, ca pe Prețuri.
    expect(homeCards.toLowerCase()).toContain(`${cardText} ${publicPlanSeats(key)} ${card.note}`.toLowerCase());
    for (const file of ["preturi.md", "home.md"]) {
      const text = markdown[file] ?? "";
      const section = text.slice(text.search(new RegExp(`^#{2,3} ${PLAN_LABELS[key]}$`, "m")));
      // SP5: fișierele urmează pagina — prețul, câte conturi, apoi cum se facturează.
      expect(section.toLowerCase(), file).toContain(`\n${cardText}\n\n${publicPlanSeats(key)}\n\n${card.note}\n\n`.toLowerCase());
    }
    expect(llms).toContain(`- ${planLlmsLine(key)}`);
    expect(llmsFull).toContain(planLlmsLine(key));
    const offer = (planOffersJsonLd()["offers"] as { name: string; price: number; priceSpecification: { unitText: string; price: number } }[]).find((o) => o.name === PLAN_LABELS[key]);
    expect(offer?.price).toBe(PLAN_PRICES[key].monthly ?? planAnnualTotal(key));
    expect(offer?.priceSpecification).toMatchObject({ price: offer?.price, unitText: PLAN_PRICES[key].monthly === null ? "YEAR" : "MONTH", valueAddedTaxIncluded: false });
  });
  it("cardurile sunt în ordinea Solo, Basic, Pro, Unlimited pe prima pagină, în markdown și în datele structurate", () => {
    const names = PLAN_KEYS.map((key) => PLAN_LABELS[key]);
    expect([...renderToStaticMarkup(<HomePricingSection />).matchAll(/<h3[^>]*>([^<]+)<\/h3>/g)].map((m) => m[1])).toEqual(names);
    expect([...(markdown["preturi.md"] ?? "").matchAll(/^## (Solo|Basic|Pro|Unlimited)$/gm)].map((m) => m[1])).toEqual(names);
    expect([...(markdown["home.md"] ?? "").matchAll(/^### (Solo|Basic|Pro|Unlimited)$/gm)].map((m) => m[1])).toEqual(names);
    expect((planOffersJsonLd()["offers"] as { name: string }[]).map((o) => o.name)).toEqual(names);
    expect(readFileSync("src/lib/marketing/plan-cards.ts", "utf8").match(/key: "(\w+)" as PlanKey/g)).toEqual(PLAN_KEYS.map((key) => `key: "${key}" as PlanKey`));
  });
  it("întrebările, răspunsurile și titlurile folosesc propozițiile calculate din plans.ts", () => {
    expect(JSON.stringify(HOME_FAQ)).toContain(plansOverviewAnswer());
    expect(markdown["home.md"]).toContain(plansOverviewAnswer());
    expect(JSON.stringify(PUBLIC_FAQ_GROUPS)).toContain(planCostAnswer());
    expect(JSON.stringify(PUBLIC_FAQ_GROUPS)).toContain(annualDiscountFaqAnswer());
    expect(llmsFull).toContain(planCostAnswer());
    const pricingHead = headText(Pricing);
    for (const sentence of [annualDiscountAnswer(), agentLimitAnswer()]) {
      expect(pricingHead).toContain(JSON.stringify(sentence).slice(1, -1));
      expect(markdown["preturi.md"]).toContain(sentence);
    }
    expect(markdown["preturi.md"]).toContain(PRICING_INTRO);
    expect(MAIN_ANSWERS["/preturi"]).toBe(PRICING_MAIN_ANSWER);
    expect(pricingHead).toContain("Prețuri CRM imobiliar: Solo, Basic, Pro, Unlimited");
    expect(llms).toContain("Solo, Basic, Pro și Unlimited, abonamente lunare și anuale.");
    expect(JSON.stringify(COMPARISON_HUB)).toContain("cu planurile Solo, Basic, Pro și Unlimited.");
  });
  it("textele exacte", () => {
    expect(plansOverviewAnswer()).toBe("Habitoo are patru planuri: Solo la 5 € + TVA pe lună, facturat anual, 60 € + TVA pe an, cu un singur cont; Basic la 30 € + TVA pe lună, pentru până la 5 agenți, inclusiv administratorul; Pro la 50 € + TVA pe lună, pentru până la 10 agenți, inclusiv administratorul; Unlimited la 200 € + TVA pe lună, fără limită de agenți. La plata anuală, prețul lunar scade cu 50% la Basic, Pro și Unlimited; Solo se plătește o dată pe an. Toate planurile încep cu 90 de zile gratuite, fără card bancar.");
    expect(planCostAnswer()).toBe("Planul Solo costă 5 € + TVA pe lună, facturat anual, 60 € + TVA pe an, și are un singur cont. Planul Basic costă 30 € + TVA pe lună, Pro 50 € + TVA pe lună, iar Unlimited 200 € + TVA pe lună. Basic include până la 5 agenți, inclusiv administratorul; Pro include până la 10 agenți, inclusiv administratorul; Unlimited nu are limită de agenți. Detaliile sunt pe pagina Prețuri.");
    expect(annualDiscountAnswer()).toBe("La plata anuală, tariful lunar este cu 50% mai mic la Basic, Pro și Unlimited, dar factura se emite o singură dată, pentru 12 luni: 180 € + TVA pe an pentru Basic, 300 € + TVA pe an pentru Pro și 1.200 € + TVA pe an pentru Unlimited. Solo se plătește o dată pe an: 5 € + TVA pe lună, facturat anual, 60 € + TVA pe an.");
    expect(agentLimitAnswer()).toBe("Limita este numărul total de conturi active ale agenției. Administratorul agenției se numără ca orice alt cont. Solo are un singur cont, al administratorului. Basic include până la 5 agenți, inclusiv administratorul; Pro include până la 10 agenți, inclusiv administratorul; Unlimited nu are limită de agenți. Poți schimba planul oricând, iar locurile se recalculează imediat.");
    expect(PLAN_KEYS.map(planLlmsLine)).toEqual([
      "Solo: 5 € + TVA pe lună, facturat anual, 60 € + TVA pe an, un singur cont.",
      "Basic: 30 € + TVA pe lună, până la 5 agenți, inclusiv administratorul; plata anuală: 180 € + TVA pe an (15 € + TVA pe lună echivalent), reducere 50%.",
      "Pro: 50 € + TVA pe lună, până la 10 agenți, inclusiv administratorul; plata anuală: 300 € + TVA pe an (25 € + TVA pe lună echivalent), reducere 50%.",
      "Unlimited: 200 € + TVA pe lună, agenți fără limită; plata anuală: 1.200 € + TVA pe an (100 € + TVA pe lună echivalent), reducere 50%.",
    ]);
  });
});

describe("AB2: comutatorul Lunar/Anual", () => {
  it("la „Lunar”: Solo arată același preț ca la „Anual” (AB5), celelalte prețul pe lună", () => {
    expect(PLAN_KEYS.map((key) => planCardPrice(key, "monthly"))).toEqual([
      { amount: 5, unit: "+ TVA pe lună", note: "Facturat anual: 60 € + TVA pe an", discount: null },
      { amount: 30, unit: "+ TVA pe lună", note: "Facturat lunar", discount: null },
      { amount: 50, unit: "+ TVA pe lună", note: "Facturat lunar", discount: null },
      { amount: 200, unit: "+ TVA pe lună", note: "Facturat lunar", discount: null },
    ]);
  });
  it("la „Anual”: Solo 5 € + TVA pe lună, facturat anual 60 € + TVA pe an, fără reducere; 50% numai la Basic, Pro și Unlimited", () => {
    expect(PLAN_KEYS.map((key) => planCardPrice(key, "annual"))).toEqual([
      { amount: 5, unit: "+ TVA pe lună", note: "Facturat anual: 60 € + TVA pe an", discount: null },
      { amount: 15, unit: "+ TVA pe lună", note: "Facturat anual: 180 € + TVA pe an, cu 50% reducere (în loc de 30 € + TVA pe lună)", discount: 50 },
      { amount: 25, unit: "+ TVA pe lună", note: "Facturat anual: 300 € + TVA pe an, cu 50% reducere (în loc de 50 € + TVA pe lună)", discount: 50 },
      { amount: 100, unit: "+ TVA pe lună", note: "Facturat anual: 1.200 € + TVA pe an, cu 50% reducere (în loc de 200 € + TVA pe lună)", discount: 50 },
    ]);
    expect(PLAN_KEYS.map(annualDiscountPercent)).toEqual([null, 50, 50, 50]);
  });
  it("fiecare preț are „TVA”, iar butoanele comutatorului nu promit o reducere pentru toate planurile", () => {
    for (const key of PLAN_KEYS) for (const cycle of ["monthly", "annual"] as const) {
      const card = planCardPrice(key, cycle);
      expect(card.unit).toContain("TVA");
      for (const amount of card.note.match(/\d+ €[^,(]*/g) ?? []) expect(amount, `${key} ${cycle}`).toContain("TVA");
    }
    const html = renderToStaticMarkup(<HomePricingSection />);
    expect([...html.matchAll(/<button[^>]*aria-pressed="(?:true|false)"[^>]*>([^<]+)<\/button>/g)].map((m) => m[1])).toEqual(["Lunar", "Anual"]);
    expect(readFileSync("src/components/marketing/PlanCards.tsx", "utf8")).toContain('{c === "monthly" ? "Lunar" : "Anual"}');
    expect(ANNUAL_DISCOUNT_SENTENCE).toBe("La plata anuală, prețul lunar scade cu 50% la Basic, Pro și Unlimited; Solo se plătește o dată pe an.");
    expect(PRICING_INTRO).toBe("Alege plata lunară sau anuală. La plata anuală, tariful lunar scade cu 50% la Basic, Pro și Unlimited, iar factura se emite o singură dată pentru 12 luni. Solo se plătește o dată pe an. Toate planurile încep cu 90 de zile gratuite.");
  });
});

describe("AB2: îndrumarea după numărul de agenți", () => {
  it("1 → Solo, 2 și 5 → Basic, 6 și 10 → Pro, 11 → Unlimited", () => {
    expect([1, 2, 5, 6, 10, 11].map(planForAgents)).toEqual(["solo", "basic", "basic", "pro", "pro", "unlimited"]);
    expect([1, 2, 5, 6, 10, 11].map((agents) => compareCost(agents, 20).planLabel)).toEqual(["Solo", "Basic", "Basic", "Pro", "Pro", "Unlimited"]);
  });
  it("întrebarea „Cum aleg planul Habitoo potrivit?” spune aceleași praguri", () => {
    expect(planChoiceAnswer()).toBe("Planul depinde de numărul de agenți, cu administratorul inclus: Solo pentru un singur agent, Basic pentru 2–5 agenți, Pro pentru 6–10 agenți și Unlimited pentru mai mult de 10 agenți.");
    expect(COST_CALCULATOR.faq.find((f) => f.q === "Cum aleg planul Habitoo potrivit?")?.a).toBe(planChoiceAnswer());
    expect(llmsFull).toContain(planChoiceAnswer());
  });
});
