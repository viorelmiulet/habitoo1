import { needsDe } from "@/lib/ro-numbers";
import { Link } from "@tanstack/react-router";
import { ArrowRight, Check, ShieldCheck } from "lucide-react";
import markDark from "@/assets/brand/habitoo-mark-dark.png.asset.json";
import { CookieConsent } from "@/components/marketing/CookieConsent";
import { CrmLink } from "@/components/marketing/CrmLink";
import { FaqSection } from "@/components/marketing/FaqSection";
import { IntegratedPortalsSection } from "@/components/marketing/IntegratedPortalsSection";
import { HomeHeader } from "@/components/marketing/HomeHeader";
import { useApplyPublicTheme } from "@/hooks/use-theme";
import { HomePricingSection } from "@/components/marketing/HomePricingSection";
import { PublicFooter } from "@/components/marketing/PublicFooter";
import { CountUp, Reveal, Stagger } from "@/components/motion";
import { cn } from "@/lib/utils";
import { HomeHero } from "./HomeHero";
import { PhoneTour } from "./PhoneTour";
import { HabiChat } from "./HabiChat";
import { HomeMobileApp } from "./HomeMobileApp";
import { DesktopTour } from "./DesktopTour";
import { Container, Eyebrow, Section } from "@/components/marketing/Section";
import { AI_CARDS, HOME_EXTENSION, homeFaq, HOME_FEATURES, HOME_STEPS } from "./home-content";
import { CHROME_EXTENSION_PATH, CHROME_EXTENSION_URL } from "@/components/marketing/chrome-extension-content";
import { publicPortalCount } from "@/lib/portals/integration-pages";
import type { PortalDefinition } from "@/lib/portals/registry";

export function HomeContent({ dynamic }: { dynamic: PortalDefinition[] }) {
  const portalCount = publicPortalCount(dynamic);
  const facts = [
    { value: portalCount, suffix: "", label: `${needsDe(portalCount) ? "de " : ""}portaluri integrate` },
    { value: 90, suffix: " de zile", label: "gratuit, fără card bancar" },
    { value: 1, suffix: " clic", label: "preluare cu Habitoo Catch" },
    { value: 100, suffix: "%", label: "date separate pentru fiecare agenție" },
  ];
  useApplyPublicTheme();
  return (
    <div className="mk-root min-h-screen overflow-x-hidden">
      <a href="#continut" className="sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:not-sr-only focus:rounded-lg focus:bg-background focus:px-4 focus:py-2">
        Sari la conținut
      </a>
      <HomeHeader />
      <main id="continut">
        <HomeHero portalCount={portalCount} />

        <section aria-label="Pe scurt" className="border-y border-border bg-[color:var(--ds-wash)]">
          <Container>
            <Stagger as="ul" className="grid grid-cols-2 gap-3 py-10 lg:grid-cols-4 lg:gap-4">
              {facts.map((f, index) => (
                <li key={f.label}>
                  <Reveal className="h-full">
                    <div className={cn("lift h-full p-5", index === 0 ? "ds-card ds-fact-navy" : "ds-card")}>
                      <p className="ds-fact__value font-display text-4xl font-bold tracking-[-0.03em] sm:text-[44px]"><CountUp value={f.value} suffix={f.suffix} /></p>
                      <p className="ds-fact__label mt-2 font-mono text-xs ds-text-3">{f.label}</p>
                    </div>
                  </Reveal>
                </li>
              ))}
            </Stagger>
          </Container>
        </section>

        <PhoneTour />

        <DesktopTour />

        <Section id="habitoo-ai">
          <Container>
            <div className="grid gap-6 lg:grid-cols-2 lg:items-end">
              <div>
                <Eyebrow>Habi – asistentul AI</Eyebrow>
                <h2 className="mt-4 text-3xl text-balance sm:text-5xl">AI-ul lucrează pentru agent, agentul decide.</h2>
              </div>
              <p className="text-base leading-relaxed ds-text-2 sm:text-lg">Funcții AI incluse în Habitoo, gândite pentru munca de zi cu zi a agenției.</p>
            </div>
            <Stagger cycle={3} className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {AI_CARDS.map((card, index) => (
                <Reveal key={card.title} className="h-full">
                  <article className="ds-card lift h-full p-6">
                    <div className="flex items-start justify-between">
                      <span className="grid size-11 place-items-center rounded-xl border border-[color:rgba(91,228,255,0.3)] bg-[color:rgba(91,228,255,0.06)] ds-ai">
                        <card.icon className="size-5" aria-hidden />
                      </span>
                      <span className="font-mono text-[11px] ds-text-3">AI·{String(index + 1).padStart(2, "0")}</span>
                    </div>
                    <h3 className="mt-5 text-lg">{card.title}</h3>
                    <p className="mt-2 text-sm leading-relaxed ds-text-2">{card.text}</p>
                  </article>
                </Reveal>
              ))}
            </Stagger>
            <HabiChat />
            <p className="mt-6 flex items-start gap-3 rounded-[20px] border border-[color:rgba(91,228,255,0.25)] bg-[color:rgba(91,228,255,0.04)] px-5 py-4 text-[15px]">
              <ShieldCheck className="mt-0.5 size-5 shrink-0 ds-ai" aria-hidden />
              <span><strong>AI-ul propune, tu aprobi.</strong> Nimic nu se trimite fără acordul tău.</span>
            </p>
          </Container>
        </Section>

        <Section id="cum-functioneaza" className="pt-0 sm:pt-0 lg:pt-0">
          <Container>
            <Eyebrow>Flux</Eyebrow>
            <h2 className="mt-4 max-w-3xl text-3xl text-balance sm:text-5xl">De la anunț la tranzacție, în patru pași.</h2>
            <Stagger as="ol" cycle={4} className="mt-14 grid gap-10 sm:grid-cols-2 lg:grid-cols-4 lg:gap-6">
              {HOME_STEPS.map(([title, text], index) => (
                <li key={title} className="relative">
                  <Reveal>
                  <div className="flex items-center">
                    <span className="grid size-14 shrink-0 place-items-center rounded-full border border-[color:rgba(91,228,255,0.35)] bg-background font-mono text-sm ds-ai">{String(index + 1).padStart(2, "0")}</span>
                    <span aria-hidden className={`hidden h-px flex-1 lg:block ${index === HOME_STEPS.length - 1 ? "bg-gradient-to-r from-[color:rgba(224,178,92,0.6)] to-transparent" : "bg-gradient-to-r from-[color:rgba(91,228,255,0.5)] to-[color:rgba(91,228,255,0.2)]"}`} />
                  </div>
                  <h3 className="mt-6 text-xl">{title}</h3>
                  <p className="mt-2 text-sm leading-relaxed ds-text-2">{text}</p>
                  </Reveal>
                </li>
              ))}
            </Stagger>
          </Container>
        </Section>

        <Section id="functionalitati" className="pt-0 sm:pt-0 lg:pt-0">
          <Container>
            <Eyebrow className="text-gold">Platforma</Eyebrow>
            <div className="mt-4 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
              <h2 className="max-w-3xl text-3xl text-balance sm:text-5xl">Tot ce folosește agenția, într-un singur loc.</h2>
              <Link to="/functionalitati" className="inline-flex min-h-11 items-center gap-2 text-[15px] font-medium text-gold">Toate funcționalitățile <ArrowRight className="size-4" /></Link>
            </div>
            <ul className="mt-12 grid overflow-hidden rounded-[24px] border border-border sm:grid-cols-2 lg:grid-cols-4">
              {HOME_FEATURES.map((feature, index) => (
                <li key={feature.title} className="lift border-b border-border p-6 sm:border-r [&:nth-child(2n)]:sm:border-r-0 lg:[&:nth-child(2n)]:border-r lg:[&:nth-child(4n)]:border-r-0">
                  <p className="font-mono text-[11px] ds-text-3">{String(index + 1).padStart(2, "0")}</p>
                  <h3 className="mt-4 text-lg">{feature.to ? <a href={feature.to} className="hover:underline">{feature.title}</a> : feature.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed ds-text-2">{feature.text}</p>
                </li>
              ))}
            </ul>
          </Container>
        </Section>

        <IntegratedPortalsSection dynamic={dynamic} />

        <HomeMobileApp />

        <section id="habitoo-catch" className="py-12 sm:py-16">
          <Container>
            <Reveal>
            <div className="grid items-center gap-10 rounded-[28px] border border-[color:rgba(224,178,92,0.3)] bg-gradient-to-br from-[color:rgba(224,178,92,0.07)] to-transparent p-6 sm:p-10 lg:grid-cols-[1.2fr_1fr] lg:p-12">
              <div>
                <Eyebrow className="text-gold">Extensie Chrome</Eyebrow>
                <h2 className="mt-4 text-3xl text-balance sm:text-4xl">{HOME_EXTENSION.title}</h2>
                <p className="mt-4 text-base leading-relaxed ds-text-2">{HOME_EXTENSION.description}</p>
                <div className="mt-7 flex flex-col gap-3 sm:flex-row">
                  <a href={CHROME_EXTENSION_URL} target="_blank" rel="noopener noreferrer" className="ds-btn ds-btn-primary btn-lift">Adaugă în Chrome <ArrowRight className="size-4" /></a>
                  <a href={CHROME_EXTENSION_PATH} className="ds-btn ds-btn-ghost border-[color:rgba(224,178,92,0.4)]">Află mai multe</a>
                </div>
              </div>
              <div className="ds-card lift p-5">
                <div className="flex items-center gap-2.5">
                  <img src={markDark.url} alt="" width={24} height={23} loading="lazy" className="h-6 w-auto" />
                  <span className="font-display font-semibold">Habitoo Catch</span>
                </div>
                <ul className="mt-4 space-y-3">
                  {HOME_EXTENSION.bullets.map((bullet) => (
                    <li key={bullet} className="flex items-center gap-3 text-sm">
                      <Check className="size-4 shrink-0 ds-ai" aria-hidden /> {bullet}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
            </Reveal>
          </Container>
        </section>

        <HomePricingSection />
        <FaqSection items={homeFaq(dynamic)} />

        <section className="pb-16 sm:pb-20 lg:pb-28">
          <Container>
            <Reveal>
            <div className="ds-panel relative overflow-hidden px-6 py-16 text-center sm:px-12 lg:py-20">
              <div aria-hidden className="pointer-events-none absolute inset-0 bg-[radial-gradient(40%_60%_at_50%_30%,rgba(91,228,255,0.1),transparent_70%)]" />
              <div className="relative mx-auto max-w-3xl">
                <img src={markDark.url} alt="" width={64} height={62} loading="lazy" className="mx-auto mb-8 h-16 w-auto" />
                <h2 className="text-3xl text-balance sm:text-5xl">Gata să-ți organizezi agenția?</h2>
                <p className="mx-auto mt-5 max-w-xl text-base ds-text-2 sm:text-lg">Începe cu echipa ta, cu Habi – asistentul AI inclus, și păstrează fiecare oportunitate aproape.</p>
                <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
                  <CrmLink to="/register" className="ds-btn ds-btn-primary btn-lift h-12 px-6">Începe gratuit <ArrowRight className="size-4" /></CrmLink>
                  <CrmLink to="/login" className="ds-btn ds-btn-ghost h-12 px-6">Autentificare</CrmLink>
                </div>
              </div>
            </div>
            </Reveal>
          </Container>
        </section>
      </main>
      <PublicFooter />
      <CookieConsent />
    </div>
  );
}
