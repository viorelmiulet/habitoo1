import { createFileRoute, Link } from "@tanstack/react-router";
import { Check } from "lucide-react";
import { useState } from "react";
import { PageCover } from "@/components/marketing/Cover";
import { LAUNCH_OFFER } from "@/components/marketing/LaunchOfferBadge";
import { faqPageJsonLd, type FaqItem } from "@/components/marketing/FaqSection";
import { Block, EndBand, PageHero, Prose, PublicPage, Questions } from "@/components/marketing/PageParts";
import { pageJsonLd, planOffersJsonLd } from "@/components/marketing/structured-data";
import { publicHead } from "@/components/marketing/public-head";
import { heroParts } from "@/lib/marketing/answer-content";
import { PAGE_COVERS } from "@/lib/marketing/page-covers";
import { PLAN_LABELS, PRICING_INTRO, agentLimitAnswer, annualDiscountAnswer, capitalized, planCardAmount, planCardPrice, publicPlanSeats, type Cycle, type PlanKey } from "@/lib/marketing/plan-copy";
import { cn } from "@/lib/utils";
import { Stagger, SwapText } from "@/components/motion";
import { useInViewOnce } from "@/components/motion/use-in-view-once";

const TITLE = "Prețuri CRM imobiliar: Solo, Basic, Pro, Unlimited";
const DESCRIPTION =
  "Planurile Habitoo CRM: Solo, Basic, Pro și Unlimited, cu preț pe agenție, nu pe agent. Plată lunară sau anuală și 90 de zile gratuite, fără card bancar.";


export const Route = createFileRoute("/preturi")({
  head: () =>
    publicHead({
      path: "/preturi",
      title: TITLE,
      description: DESCRIPTION,
      jsonLd: [
        ...pageJsonLd({ path: "/preturi", name: "Prețuri", description: DESCRIPTION }),
        planOffersJsonLd(),
        faqPageJsonLd(faq),
      ],
    }),
  component: PricingPage,
});

const plans = [
  {
    key: "solo" as PlanKey,
    audience: "Pentru agentul imobiliar care lucrează singur și vrea ordine în portofoliu și în clienți.",
    highlights: [
      "Publicare pe portalurile imobiliare",
      "Colaborare între agenții",
      "Suport prin tichete în aplicație",
    ],
    featured: false,
  },
  {
    key: "basic" as PlanKey,
    audience:
      "Pentru agenții mici care vor ordine în portofoliu și în clienți.",
    highlights: [
      "Publicare pe portalurile imobiliare",
      "Colaborare între agenții",
      "Suport prin tichete în aplicație",
    ],
    featured: false,
  },
  {
    key: "pro" as PlanKey,
    audience:
      "Pentru echipe care lucrează zilnic în CRM și au nevoie de pipeline, obiective și rapoarte.",
    highlights: [
      "Toate portalurile activate pentru agenție",
      "Colaborare și comisioane partajate",
      "Suport prioritar",
    ],
    featured: true,
  },
  {
    key: "unlimited" as PlanKey,
    audience: "Pentru agenții cu mai multe birouri și echipe care cresc fără plafon de locuri.",
    highlights: [
      "Portaluri și feeduri fără restricții",
      "Colaborare la nivel de rețea",
      "Suport dedicat la implementare",
    ],
    featured: false,
  },
];


const included = [
  "Proprietăți cu media manager, statusuri, filtre și vederi salvate",
  "Contacte 360° și cereri structurate",
  "Pipeline de lead-uri cu istoric complet",
  "Matching automat cerere ↔ proprietate",
  "Activități, calendar și notificări",
  "Dashboard pe rol, obiective și rapoarte",
  "Echipă, roluri și date separate pentru fiecare agenție",
  "Căutare globală și adăugare rapidă",
];

const faq: FaqItem[] = [
  {
    q: "Cum funcționează perioada gratuită?",
    a: "După aprobarea cererii de înscriere, orice agenție nouă primește 90 de zile de acces gratuit, fără card bancar, indiferent de planul ales. La final, plătești planul dorit pentru a continua.",
  },
  {
    q: "Cum funcționează reducerea la plata anuală?",
    a: annualDiscountAnswer(),
  },

  {
    q: "Ce înseamnă limita de agenți?",
    a: agentLimitAnswer(),
  },
  {
    q: "Pot plăti online din aplicație?",
    a: "Nu încă. Plata se face prin factură. După perioada gratuită, trimiți cererea de abonament, iar echipa Habitoo activează manual planul ales.",
  },
  {
    q: "Pot crea agenția și testa aplicația acum?",
    a: "Poți crea contul acum. Confirmi emailul dacă ți se solicită, completezi datele firmei, alegi planul și trimiți cererea de înscriere. Echipa Habitoo verifică datele și îți activează accesul după aprobare; atunci încep cele 90 de zile gratuite, fără card bancar. După aprobare îți poți invita colegii și poți adăuga proprietăți, contacte, cereri și lead-uri.",
  },
  {
    q: "Datele agenției mele sunt separate de ale altor agenții?",
    a: "Da. Fiecare agenție are propriul spațiu de lucru, iar accesul este controlat prin roluri (administrator de agenție și agent). Utilizatorii văd doar datele agenției din care fac parte.",
  },
];


const includedAi = [
  "Completare automată a fișei din text, poze și istoric",
  "Corectarea titlului și a descrierii",
  "Reordonarea pozelor și alegerea copertei",
  "AI Marketing, Studio AI și Habi – asistentul AI",
];

/** O coloană de plan din panoul de prețuri (`.pr` din model); perioada vine din comutatorul comun al paginii. */
function PlanCard({ plan: p, cycle }: { plan: (typeof plans)[number]; cycle: Cycle }) {
  const shown = planCardPrice(p.key, cycle);
  // Bifele apar pe rând o singură dată, când lista ajunge pe ecran; textul lor e mereu vizibil.
  const ticks = useInViewOnce<HTMLDivElement>({ includeVisible: true });

  return (
    <div className={cn("sp-plan", p.featured && "sp-on plan-glow")} data-plan={p.key}>
      <div className="sp-plan__top">
        <h2>{PLAN_LABELS[p.key]}</h2>
        {p.featured ? <span className="sp-rec">Recomandat</span> : null}
      </div>
      <p className="sp-price">
        <strong className="font-display"><SwapText value={planCardAmount(shown.amount)} /></strong>{" "}
        <span><SwapText cross={false} value={shown.unit} /></span>
      </p>
      <p>{capitalized(publicPlanSeats(p.key))}</p>
      <p className="sp-plan__note">
        <SwapText cross={false} value={shown.note} />
      </p>
      <p>{p.audience}</p>
      <div ref={ticks.ref} className={ticks.phase === "in" ? "ticks-in" : undefined}>
        <Stagger as="ul" start={200} className="sp-ticks">
          {[...p.highlights, "Habi – asistentul AI inclus"].map((h) => (
            <li key={h}>
              <span className="tick mt-0.5 shrink-0"><Check className="size-4" aria-hidden /></span>
              {h}
            </li>
          ))}
        </Stagger>
      </div>
      <div className="sp-plan__end">
        <Link to="/register" className={p.featured ? "sp-gb" : "sp-gh"}>Cere un cont</Link>
        <small>90 de zile gratuit, fără card bancar</small>
        <Link to="/contact" search={{ interes: "preturi" }} className="sp-link">Vorbește cu noi</Link>
      </div>
    </div>
  );
}

/** Pagina Prețuri, după vederea `pr` din `docs/model-site.html`. */
function PricingPage() {
  const [cycle, setCycle] = useState<Cycle>("monthly");
  return (
    <PublicPage>
      <PageHero
        path="/preturi"
        title="Un preț pe agenție. AI-ul e inclus."
        above={LAUNCH_OFFER ? <p className="sp-offer">{LAUNCH_OFFER.text}</p> : null}
        note="Plata se face pe factură."
        habi="Habi – asistentul AI, inclus în fiecare plan"
        cover={<PageCover cover={PAGE_COVERS["/preturi"]!} />}
      />
      <section className="sp-sec-top0">
        <div className="sp-w">
          <div className="sp-prh">
            <p className="sp-prh__text">{PRICING_INTRO}</p>
            <div role="group" aria-label="Perioada de plată" data-cycle={cycle} className="cycle-toggle sp-cycle">
              <span aria-hidden className="cycle-toggle__thumb" />
              {(["monthly", "annual"] as const).map((c) => (
                <button key={c} type="button" aria-pressed={cycle === c} onClick={() => setCycle(c)}>
                  {c === "monthly" ? "Lunar" : "Anual"}
                </button>
              ))}
            </div>
          </div>
          <div className="sp-pr sp-pr-full">
            {plans.map((p) => <PlanCard key={p.key} plan={p} cycle={cycle} />)}
          </div>
          <p className="sp-calc">
            Plătești acum pe agent?{" "}
            <Link to="/comparatie/cost-crm-pe-agentie-vs-pe-agent" className="sp-link">Calculează diferența față de prețul pe agenție</Link>.
          </p>
        </div>
      </section>

      {/* Răspunsul scurt al paginii, întreg, sub panoul de prețuri (SP5): sub titlu stau numai cele două propoziții din model. */}
      <div data-public-answer>
        <Prose title="Pe scurt" paragraphs={heroParts("/preturi").rest} />
      </div>

      <Block
        title="Toate planurile includ modulele de bază ale CRM-ului"
        text="Diferențele dintre planuri țin de dimensiunea echipei, de nevoile de configurare și de suport, nu de funcționalitățile esențiale."
      >
        <ul className="sp-inc">
          {[...includedAi.map((t) => ["AI", t] as const), ...included.map((t) => ["CRM", t] as const)].map(([tag, item]) => (
            <li key={item}>
              <span className={tag === "AI" ? "sp-inc__ai" : undefined}>{tag}</span>
              {item}
            </li>
          ))}
        </ul>
      </Block>

      <Questions items={faq} title="Întrebări despre prețuri" />

      <EndBand
        title="Hai să găsim împreună planul potrivit pentru agenția ta."
        text="Îți prezentăm platforma pe un scenariu apropiat de activitatea ta și discutăm despre echipă, volum și nevoile de configurare."
      />
    </PublicPage>
  );
}
