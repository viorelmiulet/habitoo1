import { createFileRoute } from "@tanstack/react-router";
import { faqPageJsonLd } from "@/components/marketing/FaqSection";
import { EndBand, MoreLinks, PageHero, Prose, PublicPage, Questions } from "@/components/marketing/PageParts";
import { PageCover } from "@/components/marketing/Cover";
import { PAGE_COVERS } from "@/lib/marketing/page-covers";
import { useState } from "react";
import { pageJsonLd } from "@/components/marketing/structured-data";
import { SITE_URL, publicHead } from "@/components/marketing/public-head";
import { annualBilledPrice } from "@/lib/marketing/plan-copy";
import { planAmountLabel, type PlanPeriod } from "@/lib/plans";
import { CALCULATOR_EXAMPLE, COST_CALCULATOR as P, compareCost, exampleSentence, formatEur } from "@/lib/marketing/comparison-content";

export const Route = createFileRoute("/comparatie/cost-crm-pe-agentie-vs-pe-agent")({
  head: () => publicHead({
    path: P.path, title: P.seoTitle, description: P.description,
    jsonLd: [
      ...pageJsonLd({ path: P.path, name: P.title, description: P.description }),
      { "@type": "WebApplication", "@id": `${SITE_URL}${P.path}#calculator`, name: "Calculator cost CRM: preț pe agenție vs preț pe agent", url: `${SITE_URL}${P.path}`, applicationCategory: "BusinessApplication", operatingSystem: "Web", inLanguage: "ro", isAccessibleForFree: true, offers: { "@type": "Offer", price: 0, priceCurrency: "EUR" } },
      faqPageJsonLd(P.faq),
    ],
  }),
  component: CostCalculatorPage,
});

const example = compareCost(CALCULATOR_EXAMPLE.agents, CALCULATOR_EXAMPLE.pricePerAgent);

/** Suma unui plan, scrisă de aceeași funcție ca la Abonament; ca până acum, „pe lună”/„pe an” rămâne în afara aldinelor. */
function PlanSum({ amount, period }: { amount: number; period: PlanPeriod }) {
  const label = planAmountLabel(amount, period);
  const cut = label.lastIndexOf(" pe ");
  return <><strong>{label.slice(0, cut)}</strong>{label.slice(cut)}</>;
}

function CostCalculatorPage() {
  const [agents, setAgents] = useState<string>(String(CALCULATOR_EXAMPLE.agents));
  const [price, setPrice] = useState<string>(String(CALCULATOR_EXAMPLE.pricePerAgent));
  const r = compareCost(Number(agents), Number(price.replace(",", ".")));
  return (
    <PublicPage>
      <PageHero path={P.path} title={P.title} text={P.intro} cover={<PageCover cover={PAGE_COVERS[P.path]!} />} />
      <section className="sp-sec-top0" id="calculator">
        <div className="sp-w">
          <div className="sp-calcbox">
            <div className="sp-fields">
              <label htmlFor="agents">Număr de agenți, cu administratorul<input id="agents" className="sp-q" type="number" min={1} inputMode="numeric" value={agents} onChange={(e) => setAgents(e.target.value)} /></label>
              <label htmlFor="price">Preț pe agent pe lună (€)<input id="price" className="sp-q" type="number" min={0} step="0.01" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} /></label>
            </div>
            <div className="sp-result" aria-live="polite">
              <div>
                <h2>Acum, preț pe agent</h2>
                <p>Lunar: <strong>{formatEur(r.currentMonthly)}</strong></p>
                <p>Anual: <strong>{formatEur(r.currentAnnual)}</strong></p>
              </div>
              <div className="sp-result__on">
                <h2>Habitoo {r.planLabel}, preț pe agenție</h2>
                {r.habitooMonthly === null || r.habitooAnnualMonthlyBilling === null
                  ? <p><strong>{annualBilledPrice(r.plan)}</strong></p>
                  : <>
                      <p>Plată lunară: <PlanSum amount={r.habitooMonthly} period="lună" /> ({planAmountLabel(r.habitooAnnualMonthlyBilling, "an")})</p>
                      <p>Plată anuală{r.annualDiscount === null ? "" : `, −${r.annualDiscount}%`}: <PlanSum amount={r.habitooAnnual} period="an" /></p>
                    </>}
              </div>
            </div>
            <p className="sp-calcbox__sum">
              {r.annualSavings > 0 ? `Cu plata anuală, diferența este de ${formatEur(r.annualSavings)} pe an în favoarea Habitoo.` : "Pentru această echipă, prețul actual pe agent este mai mic sau egal cu planul Habitoo la plata anuală."}
            </p>
            <p className="sp-calcbox__ex">{exampleSentence(example)}</p>
          </div>
        </div>
      </section>
      <Prose title="Preț pe agent sau preț pe agenție?" paragraphs={P.explanation} />
      <Questions items={P.faq} />
      <MoreLinks title="Continuă cu" links={[{ label: "Toate prețurile", href: "/preturi" }, { label: "Cum alegi un CRM imobiliar", href: "/comparatie" }, { label: "Cum treci la Habitoo", href: "/alternative" }]} />
      <EndBand title="Testează Habitoo cu toată echipa." text="90 de zile de acces gratuit, fără card bancar." />
    </PublicPage>
  );
}
