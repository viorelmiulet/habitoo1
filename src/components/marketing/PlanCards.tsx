import { Link } from "@tanstack/react-router";
import { Check } from "lucide-react";
import { PLAN_CARD_AI, PLAN_CARD_CTA, PLAN_CARDS, type PlanCardData } from "@/lib/marketing/plan-cards";
import { PLAN_LABELS, capitalized, planCardAmount, planCardPrice, publicPlanSeats, type Cycle } from "@/lib/marketing/plan-copy";
import { cn } from "@/lib/utils";
import { Stagger, SwapText } from "@/components/motion";
import { useInViewOnce } from "@/components/motion/use-in-view-once";

/** Nivelul titlului de plan: `h2` pe pagina Prețuri, `h3` sub „Prețuri simple” pe prima pagină. */
type Heading = "h2" | "h3";

/** Comutatorul Lunar/Anual, același pe Prețuri și pe prima pagină. */
export function CycleToggle({ cycle, onChange }: { cycle: Cycle; onChange: (cycle: Cycle) => void }) {
  return (
    <div role="group" aria-label="Perioada de plată" data-cycle={cycle} className="cycle-toggle sp-cycle">
      <span aria-hidden className="cycle-toggle__thumb" />
      {(["monthly", "annual"] as const).map((c) => (
        <button key={c} type="button" aria-pressed={cycle === c} onClick={() => onChange(c)}>
          {c === "monthly" ? "Lunar" : "Anual"}
        </button>
      ))}
    </div>
  );
}

/** Un card de plan; perioada vine din comutatorul comun. Prețul se schimbă doar prin `SwapText`, niciodată numărat. */
function PlanCard({ plan: p, cycle, heading: Title }: { plan: PlanCardData; cycle: Cycle; heading: Heading }) {
  const shown = planCardPrice(p.key, cycle);
  // Bifele apar pe rând o singură dată, când lista ajunge pe ecran; textul lor e mereu vizibil.
  const ticks = useInViewOnce<HTMLDivElement>({ includeVisible: true });

  return (
    <div className={cn("sp-plan", p.featured && "sp-on plan-glow")} data-plan={p.key}>
      <div className="sp-plan__top">
        <Title>{PLAN_LABELS[p.key]}</Title>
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
          {[...p.highlights, PLAN_CARD_AI].map((h) => (
            <li key={h}>
              <span className="tick mt-0.5 shrink-0"><Check className="size-4" aria-hidden /></span>
              {h}
            </li>
          ))}
        </Stagger>
      </div>
      <div className="sp-plan__end">
        <Link to="/register" className={cn("sp-plan__cta", p.featured ? "sp-gb" : "sp-gh")}>{PLAN_CARD_CTA}</Link>
        <Link to="/contact" search={{ interes: "preturi" }} className="sp-link">Vorbește cu noi</Link>
      </div>
    </div>
  );
}

/** Cele patru carduri de plan, aceleași pe Prețuri și pe prima pagină (PR1). */
export function PlanCards({ cycle, heading }: { cycle: Cycle; heading: Heading }) {
  return (
    <div className="sp-pr sp-pr-full">
      {PLAN_CARDS.map((p) => <PlanCard key={p.key} plan={p} cycle={cycle} heading={heading} />)}
    </div>
  );
}
