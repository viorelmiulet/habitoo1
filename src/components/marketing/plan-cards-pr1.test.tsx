/**
 * PR1 — aceleași carduri de plan pe prima pagină și pe Prețuri: un singur component, o singură sursă de date,
 * butonul „Testează gratuit 90 de zile” spre înscriere și fără textul mic de sub buton.
 */
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-router", async () => {
  const React = await import("react");
  return {
    Link: ({ to, search, children, className }: { to: string; search?: Record<string, string>; children: React.ReactNode; className?: string }) =>
      React.createElement("a", { href: search ? `${to}?${new URLSearchParams(search)}` : to, className }, children),
  };
});
import { HomePricingSection } from "./HomePricingSection";
import { CycleToggle, PlanCards } from "./PlanCards";
import { PLAN_CARD_CTA, PLAN_CARDS } from "@/lib/marketing/plan-cards";
import { PLAN_KEYS } from "@/lib/marketing/plan-copy";

const read = (path: string) => readFileSync(path, "utf8");
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
const panel = (html: string) => html.slice(html.indexOf('<div class="sp-pr sp-pr-full">'), html.lastIndexOf("</div>") + 6);
const home = renderToStaticMarkup(<HomePricingSection />);
const prices = renderToStaticMarkup(<PlanCards cycle="monthly" heading="h2" />);
const homeCards = home.slice(home.indexOf('<div class="sp-pr sp-pr-full">'), home.indexOf('<a href="/preturi"'));

describe("PR1 — cardurile de preț", () => {
  it("butonul fiecărui plan scrie „Testează gratuit 90 de zile” și duce la /register", () => {
    expect(PLAN_CARD_CTA).toBe("Testează gratuit 90 de zile");
    for (const html of [homeCards, prices]) {
      const buttons = [...html.matchAll(/<a href="([^"]+)" class="sp-plan__cta[^"]*">([^<]+)<\/a>/g)].map((m) => [m[1], m[2]]);
      expect(buttons).toEqual(PLAN_KEYS.map(() => ["/register", "Testează gratuit 90 de zile"]));
    }
  });

  it("textul vechi al butonului și textul mic de sub el nu mai apar în carduri; „Vorbește cu noi” rămâne", () => {
    for (const html of [homeCards, prices]) {
      expect(html).not.toContain("Cere un cont");
      expect(text(html)).not.toContain("90 de zile gratuit, fără card bancar");
      expect(html).not.toContain("<small");
      expect(html.match(/<a href="\/contact\?interes=preturi" class="sp-link">Vorbește cu noi<\/a>/g)).toHaveLength(4);
    }
  });

  it("prima pagină arată același card ca Prețuri; diferă doar nivelul titlului de plan", () => {
    expect(homeCards.replaceAll("<h3>", "<h2>").replaceAll("</h3>", "</h2>")).toBe(panel(prices));
    expect([...homeCards.matchAll(/<h3>([^<]+)<\/h3>/g)].map((m) => m[1])).toEqual(["Solo", "Basic", "Pro", "Unlimited"]);
    expect([...prices.matchAll(/<h2>([^<]+)<\/h2>/g)].map((m) => m[1])).toEqual(["Solo", "Basic", "Pro", "Unlimited"]);
    expect(homeCards).not.toContain("<h2");
    // „Recomandat” numai la Pro, cu descriere și patru bife la fiecare plan.
    expect(homeCards.match(/Recomandat/g)).toHaveLength(1);
    expect(homeCards).toMatch(/data-plan="pro"><div class="sp-plan__top"><h3>Pro<\/h3><span class="sp-rec">Recomandat<\/span>/);
    for (const card of PLAN_CARDS) expect(text(homeCards)).toContain(card.audience);
    expect(homeCards.match(/<li/g)).toHaveLength(16);
  });

  it("prima pagină păstrează titlul, propoziția de sub el și „Vezi toate detaliile”", () => {
    expect(home).toContain("<h2>Prețuri simple</h2>");
    expect(home).toContain("<p>Plătești pe agenție, nu pe agent. Toate planurile încep cu 90 de zile gratuite.</p>");
    expect(home).toContain('<a href="/preturi" class="sp-more">Vezi toate detaliile</a>');
    expect(home.match(/<h2/g)).toHaveLength(1);
  });

  it("comutatorul Lunar/Anual este același component în ambele pagini", () => {
    const toggle = renderToStaticMarkup(<CycleToggle cycle="monthly" onChange={() => undefined} />);
    expect(toggle).toContain('class="cycle-toggle sp-cycle"');
    expect(home).toContain(toggle);
    expect(home).not.toContain("sp-seg");
    const page = read("src/routes/preturi.tsx");
    expect(page).toContain("<CycleToggle cycle={cycle} onChange={setCycle} />");
    expect(page).toContain('<PlanCards cycle={cycle} heading="h2" />');
  });

  it("un singur component și o singură sursă de date: paginile nu își mai descriu singure planurile", () => {
    for (const file of ["src/routes/preturi.tsx", "src/components/marketing/HomePricingSection.tsx"]) {
      const source = read(file);
      expect(source, file).toMatch(/import \{ CycleToggle, PlanCards \} from "(@\/components\/marketing|\.)\/PlanCards";/);
      expect(source, file).not.toMatch(/highlights|audience|sp-plan|planCardPrice|PLAN_KEYS\.map/);
    }
    expect(PLAN_CARDS.map((card) => card.key)).toEqual([...PLAN_KEYS]);
    expect(PLAN_CARDS.filter((card) => card.featured).map((card) => card.key)).toEqual(["pro"]);
  });

  it("stilul ține butonul pe un rând și aliniază rândurile cardurilor", () => {
    const css = read("src/styles.css");
    expect(css).toMatch(/\.sp-gb, \.sp-gh \{[^}]*white-space: nowrap/);
    expect(css).toMatch(/\.sp-pr-full > \.sp-plan \{[^}]*grid-row: span 7; grid-template-rows: subgrid/);
    // Cardul nu poate fi container de măsură: și-ar pierde rândurile comune cu vecinii.
    expect(css).not.toMatch(/\.sp-pr-full > \.sp-plan \{[^}]*container-type/);
    expect(css).toMatch(/\.sp-plan__end \.sp-plan__cta \{[^}]*font-size: clamp\(/);
  });

  it.each(["home.md", "preturi.md"])("versiunea text %s are butonul nou la fiecare plan și nu mai are textul vechi", (file) => {
    const md = read(`src/lib/marketing/content/${file}`);
    expect(md.match(/^\[Testează gratuit 90 de zile\]\(\/register\) \[Vorbește cu noi\]\(\/contact\?interes=preturi\)$/gm)).toHaveLength(4);
    expect(md).not.toContain("Cere un cont");
    expect(md).not.toContain("90 de zile gratuit, fără card bancar");
  });
});
