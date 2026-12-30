import { Link } from "@tanstack/react-router";
import shotToday from "@/assets/mobile-app/aplicatie-habitoo-azi.webp.asset.json";
import shotLeads from "@/assets/mobile-app/aplicatie-habitoo-lead-uri.webp.asset.json";
import shotClient from "@/assets/mobile-app/aplicatie-habitoo-fisa-client.webp.asset.json";
import { PageCover } from "@/components/marketing/Cover";
import { Benefits, Block, EndBand, PageHero, Prose, PublicPage, Questions, Steps } from "@/components/marketing/PageParts";
import { PAGE_COVERS } from "@/lib/marketing/page-covers";
import {
  ANDROID_APP_URL, IOS_APP_SOON_LABEL, MOBILE_APP_BROWSER_LINK, MOBILE_APP_CTA, MOBILE_APP_DESCRIPTION, MOBILE_APP_FEATURES_TITLE, MOBILE_APP_HERO_NOTE, MOBILE_APP_PATH,
  MOBILE_APP_SHOTS_NOTE, MOBILE_APP_SHOTS_TITLE, MOBILE_APP_SITE_TEXT, MOBILE_APP_SITE_TITLE, MOBILE_APP_STEPS_TITLE, MOBILE_APP_TITLE, MOBILE_BROWSER_SLUG,
  mobileAppFaq, mobileAppFeatureNotes, mobileAppFeatures, mobileAppShotAlts, mobileAppSteps,
} from "@/components/marketing/mobile-app-content";

/** Capturile din aplicație (date demonstrative), în ordinea textelor alternative. */
const SHOTS = [shotToday, shotLeads, shotClient].map((shot, index) => ({ src: shot.url, alt: mobileAppShotAlts[index] ?? "" }));
const SHOT_WIDTH = 540;
const SHOT_HEIGHT = 960;

const GLYPHS = ["cal", "lea", "cli", "pro", "cam", "por", "blo", "habi", "bel"] as const;

/** Pagina publică /aplicatie-mobila, după vederea `fn` din `docs/model-site.html`; titlurile ei sunt texte fixe. */
export function MobileAppPage() {
  const cover = PAGE_COVERS[MOBILE_APP_PATH]!;
  return (
    <PublicPage>
      <PageHero
        path={MOBILE_APP_PATH}
        crumbs={[{ label: "Acasă", to: "/" }, { label: "Funcționalități", to: "/functionalitati" }, { label: "Aplicația mobilă" }]}
        title={MOBILE_APP_TITLE}
        note={MOBILE_APP_HERO_NOTE}
        actions={
          <>
            <a href={ANDROID_APP_URL} target="_blank" rel="noopener noreferrer" className="sp-gb">{MOBILE_APP_CTA}</a>
            <button type="button" className="sp-gh" disabled aria-disabled="true">{IOS_APP_SOON_LABEL}</button>
          </>
        }
        cover={<PageCover cover={cover} />}
      />
      <Benefits title={MOBILE_APP_FEATURES_TITLE} text={MOBILE_APP_DESCRIPTION} items={mobileAppFeatures.map((feature, index) => ({ glyph: GLYPHS[index] ?? "tel", title: feature.title, text: feature.text }))}>
        <div className="sp-prose sp-prose-after">
          {mobileAppFeatureNotes.map((note) => <p key={note}>{note}</p>)}
        </div>
      </Benefits>
      <Steps title={MOBILE_APP_STEPS_TITLE} glyph={cover.glyph} items={mobileAppSteps} />
      <Block title={MOBILE_APP_SHOTS_TITLE} text={MOBILE_APP_SHOTS_NOTE}>
        <ul className="sp-shots">
          {SHOTS.map((shot) => (
            <li key={shot.src}>
              <img src={shot.src} alt={shot.alt} width={SHOT_WIDTH} height={SHOT_HEIGHT} loading="lazy" decoding="async" />
            </li>
          ))}
        </ul>
      </Block>
      <Prose title={MOBILE_APP_SITE_TITLE} paragraphs={[MOBILE_APP_SITE_TEXT]}>
        <p><Link to="/functionalitati/$slug" params={{ slug: MOBILE_BROWSER_SLUG }} className="sp-link">{MOBILE_APP_BROWSER_LINK}</Link></p>
      </Prose>
      <Questions items={mobileAppFaq} />
      <EndBand />
    </PublicPage>
  );
}
