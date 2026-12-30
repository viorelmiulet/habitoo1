import { HbIcon } from "@/components/icons/HbIcon";
import { ANDROID_APP_URL, HOME_MOBILE_APP, IOS_APP_SOON_LABEL, MOBILE_APP_PATH } from "@/components/marketing/mobile-app-content";

const BULLET_GLYPHS = ["cal", "wha", "por"] as const;

/** Secțiunea compactă de pe prima pagină care anunță aplicația de Android; butonul spre Google Play este text, fără siglă. */
export function HomeMobileApp() {
  return (
    <section id={HOME_MOBILE_APP.id}>
      <div className="sp-w sp-tw">
        <div>
          <h2>{HOME_MOBILE_APP.title}</h2>
          <p>{HOME_MOBILE_APP.description}</p>
          <div className="sp-act">
            <a href={ANDROID_APP_URL} target="_blank" rel="noopener noreferrer" className="sp-gb">{HOME_MOBILE_APP.cta}</a>
            <button type="button" disabled aria-disabled="true" className="sp-gh">{IOS_APP_SOON_LABEL}</button>
            <a href={MOBILE_APP_PATH} className="sp-gh">{HOME_MOBILE_APP.more}</a>
          </div>
        </div>
        <ul className="sp-list">
          {HOME_MOBILE_APP.bullets.map((bullet, index) => (
            <li key={bullet} className="hb-h">
              <HbIcon glyph={BULLET_GLYPHS[index % BULLET_GLYPHS.length] ?? "tel"} size="m" />
              {bullet}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
