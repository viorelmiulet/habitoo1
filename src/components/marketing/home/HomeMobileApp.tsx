import { ArrowRight, Check } from "lucide-react";
import markDark from "@/assets/brand/habitoo-mark-dark.png.asset.json";
import { ANDROID_APP_NAME, ANDROID_APP_URL, HOME_MOBILE_APP, IOS_APP_SOON_LABEL, MOBILE_APP_PATH } from "@/components/marketing/mobile-app-content";
import { Container, Eyebrow } from "@/components/marketing/Section";
import { Reveal } from "@/components/motion";

/** Secțiunea de pe prima pagină care anunță aplicația de Android; același card ca „Habitoo Catch”. */
export function HomeMobileApp() {
  return (
    <section id={HOME_MOBILE_APP.id} className="py-12 sm:py-16">
      <Container>
        <Reveal>
          <div className="grid items-center gap-10 rounded-[28px] border border-[color:rgba(224,178,92,0.3)] bg-gradient-to-br from-[color:rgba(224,178,92,0.07)] to-transparent p-6 sm:p-10 lg:grid-cols-[1.2fr_1fr] lg:p-12">
            <div>
              <Eyebrow className="text-gold">{HOME_MOBILE_APP.eyebrow}</Eyebrow>
              <h2 className="mt-4 text-3xl text-balance sm:text-4xl">{HOME_MOBILE_APP.title}</h2>
              <p className="mt-4 text-base leading-relaxed ds-text-2">{HOME_MOBILE_APP.description}</p>
              <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:[&>*]:whitespace-nowrap">
                <a href={ANDROID_APP_URL} target="_blank" rel="noopener noreferrer" className="ds-btn ds-btn-primary btn-lift">
                  {HOME_MOBILE_APP.cta} <ArrowRight className="size-4" aria-hidden />
                </a>
                <button type="button" disabled aria-disabled="true" className="ds-btn ds-btn-ghost cursor-not-allowed border-[color:rgba(224,178,92,0.4)] opacity-60">
                  {IOS_APP_SOON_LABEL}
                </button>
                <a href={MOBILE_APP_PATH} className="ds-btn ds-btn-ghost border-[color:rgba(224,178,92,0.4)]">{HOME_MOBILE_APP.more}</a>
              </div>
            </div>
            <div className="ds-card lift p-5">
              <div className="flex items-center gap-2.5">
                <img src={markDark.url} alt="" width={24} height={23} loading="lazy" className="h-6 w-auto" />
                <span className="font-display font-semibold">{ANDROID_APP_NAME}</span>
              </div>
              <ul className="mt-4 space-y-3">
                {HOME_MOBILE_APP.bullets.map((bullet) => (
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
  );
}
