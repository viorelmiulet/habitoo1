import { Link } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import shotToday from "@/assets/mobile-app/aplicatie-habitoo-azi.webp.asset.json";
import shotLeads from "@/assets/mobile-app/aplicatie-habitoo-lead-uri.webp.asset.json";
import shotClient from "@/assets/mobile-app/aplicatie-habitoo-fisa-client.webp.asset.json";
import { PublicLayout } from "@/components/marketing/PublicLayout";
import { FaqSection } from "@/components/marketing/FaqSection";
import { Container, Section, SectionHeading } from "@/components/marketing/Section";
import { CtaBand } from "@/components/marketing/CtaBand";
import {
  ANDROID_APP_URL, IOS_APP_SOON_LABEL, MOBILE_APP_BROWSER_LINK, MOBILE_APP_CTA, MOBILE_APP_DESCRIPTION, MOBILE_APP_EYEBROW, MOBILE_APP_FEATURES_TITLE, MOBILE_APP_HERO_NOTE,
  MOBILE_APP_SHOTS_NOTE, MOBILE_APP_SHOTS_TITLE, MOBILE_APP_SITE_TEXT, MOBILE_APP_SITE_TITLE, MOBILE_APP_STEPS_TITLE, MOBILE_APP_TITLE, MOBILE_BROWSER_SLUG,
  mobileAppFaq, mobileAppFeatureNotes, mobileAppFeatures, mobileAppShotAlts, mobileAppSteps,
} from "@/components/marketing/mobile-app-content";

/** Capturile din aplicație (date demonstrative), în ordinea textelor alternative. */
const SHOTS = [shotToday, shotLeads, shotClient].map((shot, index) => ({ src: shot.url, alt: mobileAppShotAlts[index] ?? "" }));
const SHOT_WIDTH = 540;
const SHOT_HEIGHT = 960;

/** Pagina publică /aplicatie-mobila. */
export function MobileAppPage() {
  return (
    <PublicLayout>
      <section className="mk-page-hero border-b">
        <Container className="py-14 sm:py-20">
          <SectionHeading as="h1" eyebrow={MOBILE_APP_EYEBROW} title={MOBILE_APP_TITLE} text={MOBILE_APP_DESCRIPTION} />
          <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <Button size="lg" asChild className="btn-lift">
              <a href={ANDROID_APP_URL} target="_blank" rel="noopener noreferrer">{MOBILE_APP_CTA}<ArrowRight aria-hidden /></a>
            </Button>
            <Button type="button" size="lg" variant="outline" disabled aria-disabled="true" className="cursor-not-allowed opacity-60 disabled:opacity-60">{IOS_APP_SOON_LABEL}</Button>
          </div>
          <p className="mt-4 text-center text-sm text-muted-foreground">{MOBILE_APP_HERO_NOTE}</p>
        </Container>
      </section>
      <Section className="py-12 sm:py-16 lg:py-16">
        <Container>
          <SectionHeading title={MOBILE_APP_FEATURES_TITLE} />
          <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {mobileAppFeatures.map((feature) => (
              <li key={feature.title} className="rounded-[14px] border border-border bg-card p-6">
                <h3 className="text-lg font-semibold text-navy">{feature.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{feature.text}</p>
              </li>
            ))}
          </ul>
          <div className="mx-auto mt-6 max-w-3xl space-y-1 text-center text-sm text-muted-foreground">
            {mobileAppFeatureNotes.map((note) => <p key={note}>{note}</p>)}
          </div>
        </Container>
      </Section>
      <Section tone="muted" className="py-12 sm:py-16 lg:py-16">
        <Container>
          <SectionHeading title={MOBILE_APP_STEPS_TITLE} />
          <ol className="mt-8 grid gap-4 md:grid-cols-3">
            {mobileAppSteps.map((step, index) => (
              <li key={step.title} className="rounded-[14px] border border-border bg-card p-6">
                <span className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-accent font-bold text-accent-foreground">{index + 1}</span>
                <h3 className="mt-4 text-lg font-semibold text-navy">{step.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{step.text}</p>
              </li>
            ))}
          </ol>
        </Container>
      </Section>
      <Section className="py-12 sm:py-16 lg:py-16">
        <Container>
          <SectionHeading title={MOBILE_APP_SHOTS_TITLE} />
          <ul className="mx-auto mt-8 grid max-w-4xl grid-cols-1 gap-6 sm:grid-cols-3">
            {SHOTS.map((shot) => (
              <li key={shot.src} className="mx-auto w-full max-w-[270px] overflow-hidden rounded-[24px] border border-border bg-card">
                <img src={shot.src} alt={shot.alt} width={SHOT_WIDTH} height={SHOT_HEIGHT} loading="lazy" decoding="async" className="block h-auto w-full" />
              </li>
            ))}
          </ul>
          <p className="mt-6 text-center text-sm text-muted-foreground">{MOBILE_APP_SHOTS_NOTE}</p>
        </Container>
      </Section>
      <Section tone="muted" className="py-12 sm:py-16 lg:py-16">
        <Container className="max-w-3xl">
          <SectionHeading align="left" title={MOBILE_APP_SITE_TITLE} text={MOBILE_APP_SITE_TEXT} />
          <Button asChild variant="link" className="mt-4 h-auto whitespace-normal px-0 text-left">
            <Link to="/functionalitati/$slug" params={{ slug: MOBILE_BROWSER_SLUG }}>{MOBILE_APP_BROWSER_LINK}<ArrowRight className="shrink-0" /></Link>
          </Button>
        </Container>
      </Section>
      <FaqSection title="Întrebări frecvente" items={mobileAppFaq} />
      <CtaBand />
    </PublicLayout>
  );
}
