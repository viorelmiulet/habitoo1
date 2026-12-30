import { HbIcon } from "@/components/icons/HbIcon";
import { ANDROID_APP_URL, ANDROID_BADGE_ALT, HOME_MOBILE_APP, IOS_APP_SOON_LABEL, IOS_APP_URL, IOS_BADGE_ALT, MOBILE_APP_PATH } from "@/components/marketing/mobile-app-content";
import { STORE_BADGE_HEIGHT, STORE_BADGES, type StoreBadge } from "@/components/marketing/store-badges";

const BULLET_GLYPHS = ["cal", "wha", "por"] as const;

/** Insigna oficială a unui magazin, ca link în filă nouă; fișierul se afișează neschimbat, la înălțimea comună. */
function StoreBadgeLink({ href, badge, alt }: { href: string; badge: StoreBadge; alt: string }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className="sp-store">
      <img src={badge.src} alt={alt} height={STORE_BADGE_HEIGHT} width={Math.round((badge.width / badge.height) * STORE_BADGE_HEIGHT)} decoding="async" />
    </a>
  );
}

/**
 * Secțiunea de pe prima pagină care anunță aplicația de telefon (MB1): insigna oficială Google Play și, până la publicarea
 * aplicației pentru iPhone, textul inactiv „App Store · în curând”. Când `IOS_APP_URL` și `STORE_BADGES.appStore` sunt
 * completate, insigna App Store apare singură, prima, cum cere Apple, la aceeași înălțime cu cea Google Play.
 */
export function HomeMobileApp() {
  const appStore = IOS_APP_URL && STORE_BADGES.appStore ? { href: IOS_APP_URL, badge: STORE_BADGES.appStore } : null;
  return (
    <section id={HOME_MOBILE_APP.id}>
      <div className="sp-w sp-tw">
        <div>
          <h2>{HOME_MOBILE_APP.title}</h2>
          <p>{HOME_MOBILE_APP.description}</p>
          <div className="sp-stores">
            {appStore ? <StoreBadgeLink href={appStore.href} badge={appStore.badge} alt={IOS_BADGE_ALT} /> : null}
            <StoreBadgeLink href={ANDROID_APP_URL} badge={STORE_BADGES.googlePlay} alt={ANDROID_BADGE_ALT} />
            {appStore ? null : <button type="button" disabled aria-disabled="true" className="sp-store-soon">{IOS_APP_SOON_LABEL}</button>}
          </div>
          <p className="sp-store-more"><a href={MOBILE_APP_PATH} className="sp-link">{HOME_MOBILE_APP.more}</a></p>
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
