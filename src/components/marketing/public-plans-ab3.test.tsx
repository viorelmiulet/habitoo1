// AB3 — site-ul public spune aceeași regulă peste tot: limita de agenți numără și administratorul.
import { readFileSync, readdirSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { buildLlmsTxt } from "@/lib/blog-discovery";
import { MAIN_ANSWERS } from "@/lib/marketing/answer-content";
import { ALTERNATIVE_PAGE, COMPARISON_HUB, COST_CALCULATOR, compareCost, planForAgents } from "@/lib/marketing/comparison-content";
import { buildLlmsFullTxt } from "@/lib/marketing/llms-full";
import { ADMIN_COUNTS_SENTENCE, agentLimitAnswer, planChoiceAnswer, planCostAnswer, planLlmsLine, plansOverviewAnswer, publicPlanSeats } from "@/lib/marketing/plan-copy";
import { PUBLIC_FAQ_GROUPS } from "@/lib/marketing/public-faq";
import { ADMIN_INCLUDED, PLAN_KEYS, PLAN_LABELS, planAgentLimitLabel } from "@/lib/plans";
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
const headText = (route: { options: { head?: unknown } }) => {
  const h = (route.options.head as (c: unknown) => Head)({});
  return [...h.meta.map((m) => m["title"] ?? m["content"] ?? ""), ...h.scripts.map((s) => s.children)].join("\n");
};
const plain = (html: string) => html.replace(/<!-- -->/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
const CONTENT = "src/lib/marketing/content";
const markdown = Object.fromEntries(readdirSync(CONTENT).map((file) => [file, readFileSync(`${CONTENT}/${file}`, "utf8")]));
const llms = buildLlmsTxt([], new Date("2026-12-29T12:00:00Z"), false, null);
const llmsFull = buildLlmsFullTxt();
const homeCards = plain(renderToStaticMarkup(<HomePricingSection />));

const PUBLIC_TEXTS: Record<string, string> = {
  ...Object.fromEntries(Object.entries(markdown).map(([file, text]) => [`content/${file}`, text])),
  "llms.txt": llms,
  "llms-full.txt": llmsFull,
  "prima pagină: carduri": homeCards,
  "prima pagină: întrebări": JSON.stringify(HOME_FAQ),
  "prima pagină: head": headText(Home),
  "prețuri: head": headText(Pricing),
  "prețuri: sursa paginii": readFileSync("src/routes/preturi.tsx", "utf8"),
  "întrebări frecvente": JSON.stringify(PUBLIC_FAQ_GROUPS),
  "răspunsuri scurte": JSON.stringify(MAIN_ANSWERS),
  "comparație": JSON.stringify([COMPARISON_HUB, COST_CALCULATOR, ALTERNATIVE_PAGE]),
  "calculator: sursa paginii": readFileSync("src/routes/comparatie.cost-crm-pe-agentie-vs-pe-agent.tsx", "utf8"),
  "date structurate": JSON.stringify(planOffersJsonLd()),
};

/** Orice limită numerică de agenți care nu spune „inclusiv administratorul” imediat după ea. */
const BARE_LIMIT = /până la (?:5|10) agenți(?!, inclusiv administratorul)/i;
/** Formulări după care administratorul nu s-ar număra. */
const ADMIN_EXCLUDED: [string, RegExp][] = [
  ["fără administrator", /fără administrator/i],
  ["plus administratorul", /(?:\+|plus|și) administratorul(?: agenției)?(?: separat| în plus)|agenți \+ administrator|administrator \+ (?:\d+ )?agenți/i],
  ["administratorul nu se numără", /administratorul[^.]{0,40}nu (?:se numără|ocupă|intră)/i],
  ["limită numai pe agenți activi", /include (?:5|10) agenți activi|(?:5|10) agenți activi/i],
];

describe("AB3: limita de agenți include administratorul în toate textele publice", () => {
  it("regulile prind formulările vechi și lasă formulările noi", () => {
    expect(BARE_LIMIT.test("Basic la 30 € + TVA/lună, pentru până la 5 agenți; Pro")).toBe(true);
    expect(BARE_LIMIT.test("până la 10 agenți")).toBe(true);
    const old = "Basic include 5 agenți activi, fără administrator. 5 agenți + administrator. Administratorul agenției nu se numără.";
    for (const [name, rule] of ADMIN_EXCLUDED) expect(rule.test(old), name).toBe(true);
    const fresh = [plansOverviewAnswer(), planCostAnswer(), agentLimitAnswer(), planChoiceAnswer(), ...PLAN_KEYS.map(planLlmsLine)].join("\n");
    expect(BARE_LIMIT.test(fresh)).toBe(false);
    for (const [name, rule] of ADMIN_EXCLUDED) expect(rule.test(fresh), name).toBe(false);
  });
  it.each(Object.keys(PUBLIC_TEXTS))("%s", (name) => {
    const text = PUBLIC_TEXTS[name] ?? "";
    expect(text.match(BARE_LIMIT)?.[0] ?? null).toBeNull();
    for (const [label, rule] of ADMIN_EXCLUDED) expect(text.match(rule)?.[0] ?? null, label).toBeNull();
  });
  it("textele exacte ale limitelor", () => {
    expect(ADMIN_INCLUDED).toBe("inclusiv administratorul");
    expect(PLAN_KEYS.map(publicPlanSeats)).toEqual(["un singur cont", "până la 5 agenți, inclusiv administratorul", "până la 10 agenți, inclusiv administratorul", "agenți fără limită"]);
    expect(PLAN_KEYS.map(publicPlanSeats)).toEqual(PLAN_KEYS.map((key) => planAgentLimitLabel(key)));
    expect(ADMIN_COUNTS_SENTENCE).toBe("Administratorul agenției se numără ca orice alt cont.");
    expect(agentLimitAnswer()).toContain(ADMIN_COUNTS_SENTENCE);
    expect(planCostAnswer()).toContain("Planul Solo costă 5 € + TVA pe lună, facturat anual, 60 € + TVA pe an, și are un singur cont.");
  });
});

describe("AB3: prețuri, prima pagină, markdown, llms și date structurate spun aceeași regulă", () => {
  it.each(["basic", "pro"] as const)("%s", (key) => {
    const seats = publicPlanSeats(key);
    expect(seats).toMatch(/, inclusiv administratorul$/);
    expect(homeCards.toLowerCase()).toContain(seats);
    for (const file of ["preturi.md", "home.md"]) expect((markdown[file] ?? "").toLowerCase(), file).toContain(`\n${seats}\n`);
    expect(llms).toContain(planLlmsLine(key));
    expect(llmsFull).toContain(planLlmsLine(key));
    expect(planLlmsLine(key)).toContain(seats);
    const offer = (planOffersJsonLd()["offers"] as { name: string; description: string }[]).find((o) => o.name === PLAN_LABELS[key]);
    expect(offer?.description).toContain(seats);
    expect(readFileSync("src/components/marketing/PlanCards.tsx", "utf8")).toContain("publicPlanSeats(p.key)");
  });
  it("Solo rămâne „un singur cont” peste tot", () => {
    expect(homeCards).toContain("Un singur cont");
    expect(markdown["preturi.md"]).toContain("\nUn singur cont\n");
    expect(markdown["home.md"]).toContain("\nUn singur cont\n");
    expect(llms).toContain(planLlmsLine("solo"));
    for (const [name, text] of Object.entries(PUBLIC_TEXTS)) expect(text, name).not.toMatch(/până la 1 agen|\b1 agent\b(?! ×)/);
  });
  it("întrebările frecvente și markdown-ul folosesc propozițiile calculate", () => {
    expect(markdown["preturi.md"]).toContain(agentLimitAnswer());
    expect(headText(Pricing)).toContain(JSON.stringify(agentLimitAnswer()).slice(1, -1));
    expect(markdown["home.md"]).toContain(plansOverviewAnswer());
    expect(JSON.stringify(HOME_FAQ)).toContain(plansOverviewAnswer());
    expect(JSON.stringify(PUBLIC_FAQ_GROUPS)).toContain(planCostAnswer());
    expect(llmsFull).toContain(planCostAnswer());
    expect(llmsFull).toContain(planChoiceAnswer());
  });
});

describe("AB3: îndrumarea după mărimea echipei, cu administratorul inclus", () => {
  it("1 → Solo, 2–5 → Basic, 6–10 → Pro, peste 10 → Unlimited", () => {
    expect([1, 2, 5, 6, 10, 11, 25].map(planForAgents)).toEqual(["solo", "basic", "basic", "pro", "pro", "unlimited", "unlimited"]);
    expect([5, 6].map((team) => compareCost(team, 20).planLabel)).toEqual(["Basic", "Pro"]);
  });
  it("textele spun că administratorul intră în numărul echipei", () => {
    expect(planChoiceAnswer()).toBe("Planul depinde de numărul de agenți, cu administratorul inclus: Solo pentru un singur agent, Basic pentru 2–5 agenți, Pro pentru 6–10 agenți și Unlimited pentru mai mult de 10 agenți.");
    expect(COST_CALCULATOR.faq.find((f) => f.q === "Cum aleg planul Habitoo potrivit?")?.a).toBe(planChoiceAnswer());
    expect(COST_CALCULATOR.intro).toContain("numărul de agenți, cu administratorul inclus");
    expect(PUBLIC_TEXTS["calculator: sursa paginii"]).toContain("Număr de agenți, cu administratorul");
  });
});
