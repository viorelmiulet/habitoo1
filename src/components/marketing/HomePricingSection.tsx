import { Link } from "@tanstack/react-router";
import { useState } from "react";
import type { Cycle } from "@/lib/marketing/plan-copy";
import { LAUNCH_OFFER } from "./LaunchOfferBadge";
import { CycleToggle, PlanCards } from "./PlanCards";

/**
 * Prețurile de pe prima pagină (PR1): aceleași carduri și același comutator Lunar/Anual ca pe pagina Prețuri
 * (`PlanCards`), sub titlul „Prețuri simple”. Pentru această secțiune, cardurile înlocuiesc panoul din model.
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
          <CycleToggle cycle={cycle} onChange={setCycle} />
        </div>
        <PlanCards cycle={cycle} heading="h3" />
        <Link to="/preturi" className="sp-more">Vezi toate detaliile</Link>
      </div>
    </section>
  );
}
