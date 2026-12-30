import { ANDROID_APP_URL, ANDROID_BADGE_ALT, IOS_APP_SOON_LABEL, IOS_BADGE_ALT } from "@/components/marketing/mobile-app-content";
import { IOS_APP_URL, STORE_BADGE_HEIGHT, STORE_BADGES, type StoreBadge } from "@/components/marketing/store-badges";

/** Insigna oficială a unui magazin, ca link în filă nouă; fișierul se afișează neschimbat, la înălțimea comună. */
function StoreBadgeLink({ href, badge, alt }: { href: string; badge: StoreBadge; alt: string }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className="sp-store">
      <img src={badge.src} alt={alt} height={STORE_BADGE_HEIGHT} width={Math.round((badge.width / badge.height) * STORE_BADGE_HEIGHT)} decoding="async" />
    </a>
  );
}

/**
 * Cele două magazine, la fel peste tot unde se descarcă aplicația (MB1, MB2): prima pagină, pagina Aplicația mobilă și
 * cardul de pe Acasă din platformă. Insigna oficială Google Play și, până la publicarea aplicației pentru iPhone, textul
 * inactiv „App Store · în curând”, fără sigla Apple. Când `IOS_APP_URL` și `STORE_BADGES.appStore` sunt completate în
 * `store-badges.ts`, insigna App Store apare singură, prima, cum cere Apple, la aceeași înălțime, în toate cele trei locuri.
 */
export function StoreBadges() {
  const appStore = IOS_APP_URL && STORE_BADGES.appStore ? { href: IOS_APP_URL, badge: STORE_BADGES.appStore } : null;
  return (
    <div className="sp-stores" data-store-badges>
      {appStore ? <StoreBadgeLink href={appStore.href} badge={appStore.badge} alt={IOS_BADGE_ALT} /> : null}
      <StoreBadgeLink href={ANDROID_APP_URL} badge={STORE_BADGES.googlePlay} alt={ANDROID_BADGE_ALT} />
      {appStore ? null : <button type="button" disabled aria-disabled="true" className="sp-store-soon">{IOS_APP_SOON_LABEL}</button>}
    </div>
  );
}
