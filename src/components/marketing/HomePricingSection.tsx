import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { PLAN_KEYS, PLAN_LABELS, planCardAmount, planCardPrice, publicPlanSeats, type Cycle } from "@/lib/marketing/plan-copy";
import { LAUNCH_OFFER } from "./LaunchOfferBadge";

/**
 * Prețurile de pe prima pagină, ca `price` din `docs/model-site.html`: un singur panou cu cele patru planuri,
 * citite din aceeași sursă ca pagina Prețuri, plus comutatorul Lunar/Anual. Prețurile sunt text fix, niciodată animate.
 */
export function HomePricingSection() {
  const [cycle, setCycle] = useState<Cycle>("monthly");

  return (
    <section id="preturi">
      <div className="sp-w">
        {LAUNCH_OFFER ? <p className="sp-offer">{LAUNCH_OFFER.text}</p> : null}
        <div className="sp-prh">
          <div className="sp-sh">
            <h2>Prețuri simple</h2>
            <p>Plătești pe agenție, nu pe agent. Toate planurile încep cu 90 de zile gratuite.</p>
          </div>
          <div role="group" aria-label="Perioada de plată" className="sp-seg">
            {(["monthly", "annual"] as const).map((value) => (
              <button key={value} type="button" aria-pressed={cycle === value} onClick={() => setCycle(value)}>
                {value === "monthly" ? "Lunar" : "Anual"}
              </button>
            ))}
          </div>
        </div>
        <div className="sp-pr">
          {PLAN_KEYS.map((key) => {
            const shown = planCardPrice(key, cycle);
            return (
              <div key={key} className={key === "pro" ? "sp-on" : undefined} data-plan={key}>
                <h3>{PLAN_LABELS[key]}</h3>
                <p className="sp-price">
                  <strong>{planCardAmount(shown.amount)}</strong> <span>{shown.unit}</span>
                </p>
                <p>{publicPlanSeats(key)}</p>
                <p>{shown.note}</p>
              </div>
            );
          })}
        </div>
        <Link to="/preturi" className="sp-more">Vezi toate detaliile</Link>
      </div>
    </section>
  );
}
