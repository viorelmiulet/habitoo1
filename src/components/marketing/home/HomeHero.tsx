import { useState } from "react";
import { ArrowRight, Pause, Play } from "lucide-react";
import { AiRobot } from "@/components/app/ai-bubble/AiRobot";
import { CrmLink } from "@/components/marketing/CrmLink";
import { Container } from "@/components/marketing/Section";
import { DrawLine, Stagger } from "@/components/motion";
import { portalsLabel } from "@/lib/portals/integration-pages";
import { HeroDemo } from "./HeroDemo";

/** Exemple generice pentru fluxul de activitate din hero (fără date reale de clienți). */
export const HERO_ACTIVITY = [
  "Habi a completat 19 câmpuri",
  "Lead nou de pe Storia",
  "Anunț publicat pe 17 portaluri",
  "Vizionare confirmată mâine, 11:00",
  "Descriere corectată și aprobată",
] as const;

export function HomeHero({ portalCount }: { portalCount: number }) {
  const [paused, setPaused] = useState(false);

  return (
    <section className="relative pt-[88px] lg:pt-[104px]" data-hero-paused={paused}>
      <div aria-hidden className="hero-grid"><div className="hero-grid__lines" /></div>
      <Container className="relative grid items-center gap-12 pb-20 pt-8 lg:grid-cols-[1.05fr_1fr] lg:gap-14 lg:pb-28 lg:pt-14">
        <Stagger className="max-w-2xl">
          <span className="anim-in inline-flex items-center gap-2 rounded-full border border-[color:var(--ds-line-strong)] bg-[color:var(--ds-wash)] px-3.5 py-1.5 font-mono text-xs ds-text-2">
            <span className="ds-live-dot" /> Habi – asistentul AI lucrează acum
          </span>
          <h1 className="anim-in mt-7 text-[40px] leading-[1.04] text-balance sm:text-[52px] xl:text-[68px]">
            CRM-ul imobiliar{" "}
            <span className="relative inline-block whitespace-nowrap ds-ai">
              full AI.
              <DrawLine immediate delay={1000} path="M2 4.5 Q50 1 98 3.5" viewBox="0 0 100 6" strokeWidth={2.5} className="hero-underline" />
            </span>{" "}
            Tu decizi. AI-ul execută.
          </h1>
          <p className="anim-in mt-6 max-w-xl text-base leading-relaxed ds-text-2 sm:text-lg">
            Introduci proprietatea o dată. AI-ul completează fișa din text, poze și istoricul agenției, corectează anunțul, alege cea mai bună copertă și îl pregătește pentru {portalsLabel(portalCount)}. Tu doar aprobi.
          </p>
          <div className="anim-in mt-8 flex flex-col gap-3 sm:flex-row">
            <CrmLink to="/register" className="ds-btn ds-btn-primary btn-lift h-12 px-6">Începe gratuit 90 de zile <ArrowRight className="size-4" /></CrmLink>
            <a href="#habitoo-ai" className="ds-btn ds-btn-ghost h-12 px-6"><Play className="size-4" /> Vezi AI-ul în acțiune</a>
          </div>
          <div className="anim-in mt-6 flex items-center gap-2.5 font-mono text-xs ds-text-2">
            <span aria-hidden className="pulse-dot text-gold" />
            <div className="hero-ticker__window min-w-0 flex-1" aria-live="off">
              <ul className="hero-ticker__list">
                {HERO_ACTIVITY.map((item) => (
                  <li key={item}>{item}</li>
                ))}
                <li aria-hidden="true">{HERO_ACTIVITY[0]}</li>
              </ul>
            </div>
            <button
              type="button"
              onClick={() => setPaused((value) => !value)}
              aria-label={paused ? "Pornește animațiile" : "Oprește animațiile"}
              className="motion-toggle relative grid size-7 shrink-0 place-items-center rounded-md border border-[color:var(--ds-line-strong)] ds-text-2 after:absolute after:-inset-2 hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              {paused ? <Play className="size-3.5" aria-hidden /> : <Pause className="size-3.5" aria-hidden />}
            </button>
          </div>
          <p className="anim-in mt-4 font-mono text-xs leading-relaxed ds-text-3">
            Fără card bancar · Habi – asistentul AI inclus în toate planurile · Date separate pentru fiecare agenție
          </p>
        </Stagger>
        <div className="relative min-w-0">
          <AiRobot variant="full" className="hero-robot absolute -top-11 right-2 z-10 w-12 lg:-top-[70px] lg:-right-2 lg:w-[76px]" />
          <HeroDemo paused={paused} />
        </div>
      </Container>
    </section>
  );
}
