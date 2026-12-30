import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { buildLlmsTxt } from "@/lib/blog-discovery";
import { buildLlmsFullTxt } from "@/lib/marketing/llms-full";
import { PUBLIC_FAQ_GROUPS } from "@/lib/marketing/public-faq";
import { PLAN_KEYS, PLAN_PRICES, planCardPrice } from "@/lib/marketing/plan-copy";
import { Route as Home } from "@/routes/index";
import { Route as Pricing } from "@/routes/preturi";
import { HomePricingSection } from "./HomePricingSection";
import { planOffersJsonLd } from "./structured-data";

vi.mock("@tanstack/react-router", async (original) => ({
  ...(await original<typeof import("@tanstack/react-router")>()),
  Link: ({ to, children }: { to: string; children: React.ReactNode }) => <a href={to}>{children}</a>,
}));

/** Toate sumele de abonament: lunar, echivalent lunar la plata anuală și total anual. */
const AMOUNTS = [...new Set(PLAN_KEYS.flatMap((key) => {
  const p = PLAN_PRICES[key];
  return [p.monthly, p.annualMonthly, p.annualMonthly * 12, p.monthly === null ? null : p.monthly * 12].filter((n): n is number => n !== null);
}))];
/** O sumă de abonament în euro care NU este urmată de „+ TVA" (direct sau după „/an"). */
const WITHOUT_VAT = new RegExp(`(?<![\\d.,])(?:${AMOUNTS.join("|")})\\s?€(?!\\s*(?:\\/an)?\\s*\\+ TVA)`, "g");
const missingVat = (text: string) => text.replace(/<!-- -->/g, "").match(WITHOUT_VAT) ?? [];
const read = (path: string) => readFileSync(path, "utf8");

type Head = { meta: Record<string, string>[]; scripts: { children: string }[] };
const head = (route: { options: { head?: unknown } }) => (route.options.head as (c: unknown) => Head)({});
const metaContent = (h: Head, key: string) => h.meta.find((m) => m["name"] === key || m["property"] === key)?.["content"] ?? "";

describe("prețurile abonamentelor au „+ TVA” pe site-ul public", () => {
  it("regula de verificare prinde un preț fără TVA", () => {
    expect(missingVat("Basic la 30 €/lună și 180 €/an")).toHaveLength(2);
    expect(missingVat("Basic la 30 € + TVA pe lună și 180 € + TVA pe an")).toHaveLength(0);
    expect(missingVat("Solo la 60 € pe an")).toHaveLength(1);
    expect(missingVat("Solo la 5 € + TVA pe lună, facturat anual, 60 € + TVA pe an")).toHaveLength(0);
  });

  it("pagina /preturi: meta description, og:description și întrebări frecvente", () => {
    const h = head(Pricing);
    const description = metaContent(h, "description");
    expect(description).toContain("Solo, Basic, Pro și Unlimited, cu preț pe agenție, nu pe agent");
    expect(missingVat(description)).toEqual([]);
    expect(metaContent(h, "og:description")).toBe(description);
    const faq = h.scripts.map((s) => s.children).join("\n");
    expect(faq).toContain("180 € + TVA pe an pentru Basic, 300 € + TVA pe an pentru Pro și 1.200 € + TVA pe an pentru Unlimited");
    expect(faq).toContain("Solo se plătește o dată pe an: 5 € + TVA pe lună, facturat anual, 60 € + TVA pe an.");
    expect(missingVat(faq)).toEqual([]);
  });

  it("homepage: carduri și întrebări frecvente", () => {
    const html = renderToStaticMarkup(<HomePricingSection />);
    for (const key of PLAN_KEYS) expect(html.replace(/<[^>]+>/g, "")).toContain(`${planCardPrice(key, "monthly").amount} € ${planCardPrice(key, "monthly").unit}`);
    expect(missingVat(html.replace(/<[^>]+>/g, " "))).toEqual([]);
    const scripts = head(Home).scripts.map((s) => s.children).join("\n");
    expect(scripts).toContain("Pro la 50 € + TVA pe lună");
    expect(scripts).toContain("Solo la 5 € + TVA pe lună, facturat anual, 60 € + TVA pe an");
    expect(missingVat(scripts)).toEqual([]);
  });

  it("întrebările frecvente comune", () => {
    const text = JSON.stringify(PUBLIC_FAQ_GROUPS);
    expect(text).toContain("30 € + TVA pe lună");
    expect(text).toContain("180 € + TVA pe an pentru Basic");
    expect(text).toContain("Planul Solo costă 5 € + TVA pe lună, facturat anual, 60 € + TVA pe an");
    expect(missingVat(text)).toEqual([]);
  });

  it.each(["src/lib/marketing/content/preturi.md", "src/lib/marketing/content/home.md"])("conținutul extras %s", (path) => {
    const text = read(path);
    expect(text).toContain("50 € + TVA pe lună");
    expect(text).toMatch(/5 € \+ TVA pe lună\n\n[Uu]n singur cont\n\nFacturat anual: 60 € \+ TVA pe an\n/); // SP5: ordinea paginii
    expect(text).not.toContain("+ TVA /an");
    expect(missingVat(text)).toEqual([]);
  });

  it("llms.txt și llms-full.txt", () => {
    const llms = buildLlmsTxt([], new Date("2026-12-04T12:00:00Z"), false, null);
    expect(llms).toContain("Basic: 30 € + TVA pe lună");
    expect(llms).toContain("Solo: 5 € + TVA pe lună, facturat anual, 60 € + TVA pe an");
    expect(missingVat(llms)).toEqual([]);
    const full = buildLlmsFullTxt();
    expect(full).toContain("Basic: 30 € + TVA pe lună, până la 5 agenți, inclusiv administratorul; plata anuală: 180 € + TVA pe an");
    expect(full).toContain("Unlimited: 200 € + TVA pe lună, agenți fără limită; plata anuală: 1.200 € + TVA pe an");
    expect(full).toMatch(/Cu Habitoo \w+: [\d.]+ € \+ TVA pe lună la plata lunară sau [\d.]+ € \+ TVA pe an/);
    // Exemplul calculatorului conține și prețul pe agent al altui CRM, care nu este un preț Habitoo.
    const habitooOnly = full.replace(/Exemplu: .*?(?=Cu Habitoo)/g, "");
    expect(missingVat(habitooOnly)).toEqual([]);
  });

  it("datele structurate păstrează prețul numeric și declară TVA neinclus", () => {
    const offers = planOffersJsonLd()["offers"] as { name: string; price: number; priceSpecification: Record<string, unknown> }[];
    expect(offers.map((o) => o.price)).toEqual([60, 30, 50, 200]);
    for (const offer of offers) {
      expect(offer.priceSpecification["price"]).toBe(offer.price);
      expect(offer.priceSpecification["valueAddedTaxIncluded"]).toBe(false);
    }
  });
});

describe("prețurile demo de proprietăți rămân fără „+ TVA”", () => {
  it.each(["src/lib/marketing/content/functionalitati.md", "src/lib/marketing/content/integrari.md"])("%s nu conține „+ TVA”", (path) => {
    expect(read(path)).not.toContain("TVA");
  });

  it("anunțul demo din integrări nu mai ajunge în textul pentru llms (SP5: exemplele desenate rămân pe dinafară)", () => {
    expect(read("src/lib/marketing/content/integrari.md")).not.toContain("73.000");
  });

  it("datele demo ale capturilor (ex.: 129.000 EUR) nu conțin TVA", () => {
    const mock = read("src/components/marketing/mock-data.ts");
    expect(mock).toContain("price: 129_000");
    expect(mock).toContain('currency: "EUR"');
    expect(mock).not.toContain("TVA");
  });
});
