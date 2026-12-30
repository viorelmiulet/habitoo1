import { Link } from "@tanstack/react-router";
import { PageCover } from "@/components/marketing/Cover";
import { Benefits, Block, EndBand, PageHero, Prose, PublicPage, Questions, Steps } from "@/components/marketing/PageParts";
import { heroParts } from "@/lib/marketing/answer-content";
import { splitSentences } from "@/lib/marketing/sentences";
import { PAGE_COVERS } from "@/lib/marketing/page-covers";
import { PHONE_SHOT_SIZE, phoneShotUrl } from "@/lib/marketing/site-shots";
import {
  ANDROID_APP_URL, IOS_APP_SOON_LABEL, MOBILE_APP_BROWSER_LINK, MOBILE_APP_CTA, MOBILE_APP_DESCRIPTION, MOBILE_APP_FEATURES_TITLE, MOBILE_APP_HERO_NOTE, MOBILE_APP_PATH,
  MOBILE_APP_SHOTS_NOTE, MOBILE_APP_SHOTS_TITLE, MOBILE_APP_SITE_TEXT, MOBILE_APP_SITE_TITLE, MOBILE_APP_STEPS_TITLE, MOBILE_APP_TITLE, MOBILE_BROWSER_SLUG,
  mobileAppFaq, mobileAppFeatureNotes, mobileAppFeatures, mobileAppShotAlts, mobileAppSteps,
} from "@/components/marketing/mobile-app-content";

/** Capturile din aplicație, făcute din interfața nouă cu date inventate (`scripts/site-shots`), în ordinea textelor alternative. */
const SHOTS = (["tel-azi", "tel-lea", "tel-cli"] as const).map((shot, index) => ({ src: phoneShotUrl(shot), alt: mobileAppShotAlts[index] ?? "" }));

const GLYPHS = ["cal", "lea", "cli", "pro", "cam", "por", "blo", "habi", "bel"] as const;

/** Restul răspunsului scurt, pentru „Pe larg”, fără propoziția pe care o spune deja nota de sub butoane. */
const REST = heroParts(MOBILE_APP_PATH).rest
  .map((paragraph) => splitSentences(paragraph).filter((sentence) => !MOBILE_APP_HERO_NOTE.includes(sentence)).join(" "))
  .filter(Boolean);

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
        habi="Habi – asistentul AI, și în aplicația de telefon"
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
              <img src={shot.src} alt={shot.alt} {...PHONE_SHOT_SIZE} loading="lazy" decoding="async" />
            </li>
          ))}
        </ul>
      </Block>
      <Prose title="Pe larg" paragraphs={REST} />
      <Prose title={MOBILE_APP_SITE_TITLE} paragraphs={[MOBILE_APP_SITE_TEXT]}>
        <p><Link to="/functionalitati/$slug" params={{ slug: MOBILE_BROWSER_SLUG }} className="sp-link">{MOBILE_APP_BROWSER_LINK}</Link></p>
      </Prose>
      <Questions items={mobileAppFaq} />
      <EndBand />
    </PublicPage>
  );
}
