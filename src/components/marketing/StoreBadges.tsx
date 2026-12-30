import { ANDROID_APP_URL, ANDROID_BADGE_ALT, IOS_APP_SOON_ALT, IOS_APP_SOON_NOTE, IOS_BADGE_ALT } from "@/components/marketing/mobile-app-content";
import { IOS_APP_URL, STORE_BADGE_HEIGHT, STORE_BADGES, type StoreBadge } from "@/components/marketing/store-badges";

/** Fișierul oficial al insignei, afișat neschimbat, la înălțimea comună. */
function StoreBadgeImage({ badge, alt }: { badge: StoreBadge; alt: string }) {
  return <img src={badge.src} alt={alt} height={STORE_BADGE_HEIGHT} width={Math.round((badge.width / badge.height) * STORE_BADGE_HEIGHT)} decoding="async" />;
}

/** Insigna unui magazin, ca link în filă nouă. */
function StoreBadgeLink({ href, badge, alt }: { href: string; badge: StoreBadge; alt: string }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className="sp-store">
      <StoreBadgeImage badge={badge} alt={alt} />
    </a>
  );
}

/**
 * Cele două magazine, la fel peste tot unde se descarcă aplicația (MB1–MB3): prima pagină, pagina Aplicația mobilă și
 * cardul de pe Acasă din platformă. App Store este prima, Google Play a doua, la aceeași înălțime. Până la publicarea
 * aplicației pentru iPhone, insigna App Store este inactivă (nici link, nici buton, în afara ordinii de tastatură), cu
 * „În curând” scris dedesubt. Când `IOS_APP_URL` este completată în `store-badges.ts`, insigna devine link și „În curând”
 * dispare, în toate cele trei locuri.
 */
export function StoreBadges() {
  return (
    <div className="sp-stores" data-store-badges>
      {IOS_APP_URL ? (
        <StoreBadgeLink href={IOS_APP_URL} badge={STORE_BADGES.appStore} alt={IOS_BADGE_ALT} />
      ) : (
        <div className="sp-store-off">
          <span className="sp-store" data-store-soon>
            <StoreBadgeImage badge={STORE_BADGES.appStore} alt={IOS_APP_SOON_ALT} />
          </span>
          {/* Textul alternativ al insignei spune deja „în curând”; nota vizibilă nu se citește a doua oară. */}
          <span className="sp-store-note" aria-hidden="true">{IOS_APP_SOON_NOTE}</span>
        </div>
      )}
      <StoreBadgeLink href={ANDROID_APP_URL} badge={STORE_BADGES.googlePlay} alt={ANDROID_BADGE_ALT} />
    </div>
  );
}
