import { Link } from "@tanstack/react-router";
import { ArrowRight, Sparkles } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { PLAN_KEYS, PLAN_LABELS, planCardPrice, publicPlanSeats, type Cycle } from "@/lib/marketing/plan-copy";
import { Reveal, Stagger } from "@/components/motion";
import { cn } from "@/lib/utils";
import { CrmLink } from "./CrmLink";
import { LaunchOfferBadge } from "./LaunchOfferBadge";
import { navyButton } from "./PublicHeader";
import { Container, Section, SectionHeading } from "./Section";

export function HomePricingSection() {
  const [cycle, setCycle] = useState<Cycle>("monthly");

  return (
    <Section id="preturi" className="bg-background">
      <Container>
        <SectionHeading eyebrow="Prețuri" title="Prețuri simple, fără surprize" />
        <LaunchOfferBadge className="mt-8" />
        <div className="mt-8 flex justify-center">
          <div role="group" aria-label="Perioada de plată" className="inline-flex items-center gap-1 rounded-[14px] border border-border bg-muted p-1">
            {(["monthly", "annual"] as const).map((value) => (
              <Button
                key={value}
                type="button"
                variant="ghost"
                size="sm"
                aria-pressed={cycle === value}
                onClick={() => setCycle(value)}
                className={cn(
                  "min-h-11 px-4 text-sm font-semibold",
                  cycle === value ? "bg-[color:var(--ds-cyan)] text-[color:var(--ds-cyan-ink)] hover:bg-[color:var(--ds-cyan)] hover:text-[color:var(--ds-cyan-ink)]" : "text-muted-foreground",
                )}
              >
                {value === "monthly" ? "Lunar" : "Anual"}
              </Button>
            ))}
          </div>
        </div>
        <Stagger className="mt-9 grid min-w-0 gap-5 sm:grid-cols-2 xl:grid-cols-4">
          {PLAN_KEYS.map((key) => {
            const featured = key === "pro";
            const shown = planCardPrice(key, cycle);
            return (
              <Reveal key={key} className="h-full min-w-0">
              <div
                className={cn(
                  "lift relative flex h-full min-w-0 flex-col rounded-[28px] border p-6",
                  featured ? "ds-card border-[color:var(--ds-cyan)] shadow-[0_30px_90px_-40px_rgba(91,228,255,0.45)]" : "ds-card",
                )}
              >
                {featured ? <span className="absolute top-6 right-6 rounded-full bg-[color:var(--ds-cyan)] px-2.5 py-1 font-mono text-[10px] font-medium tracking-wider text-[color:var(--ds-cyan-ink)] uppercase">Recomandat</span> : null}
                <h3 className={cn("text-xl font-semibold", featured ? "text-navy-foreground" : "text-navy")}>{PLAN_LABELS[key]}</h3>
                <p className={cn("mt-5 flex flex-wrap items-baseline gap-x-1.5 text-5xl font-bold font-display tracking-[-0.04em]", featured ? "text-navy-foreground" : "text-navy")}>
                  {shown.amount} €{" "}
                  <span className={cn("text-base font-medium whitespace-nowrap", featured ? "text-navy-muted" : "text-muted-foreground")}>{shown.unit}</span>
                </p>
                <p className={cn("mt-2 text-sm", cycle === "annual" && "sm:min-h-10 xl:min-h-[3.75rem]", featured ? "text-navy-muted" : "text-muted-foreground")}>
                  {shown.note}
                </p>
                <p className={cn("mt-6 text-sm font-medium", featured ? "text-navy-foreground" : "text-foreground")}>
                  {publicPlanSeats(key)}
                </p>
                <p className={cn("mt-2 text-sm", "ds-ai")}>90 de zile gratuit, fără card bancar</p>
                <p className={cn("mt-2 inline-flex items-center gap-1.5 text-sm font-semibold", featured ? "text-gold" : "text-gold-dark")}>
                  <Sparkles className="size-4 ds-ai" aria-hidden /> Habi – asistentul AI inclus
                </p>
              </div>
              </Reveal>
            );
          })}
        </Stagger>
        <div className="mt-9 flex flex-col justify-center gap-3 sm:flex-row">
          <Button asChild variant="outline" className="ds-btn ds-btn-ghost w-full sm:w-auto">
            <Link to="/preturi">Vezi toate detaliile</Link>
          </Button>
          <Button asChild className={cn(navyButton, "w-full sm:w-auto")}>
            <CrmLink to="/register">Începe acum <ArrowRight /></CrmLink>
          </Button>
        </div>
      </Container>
    </Section>
  );
}