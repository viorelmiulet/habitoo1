// Insignele oficiale ale magazinelor de aplicații (MB1–MB3), afișate numai prin `StoreBadges`. Fișierele sunt cele date de Google și de Apple, folosite exact
// cum sunt: fără recolorare, decupare, umbră, colțuri schimbate sau animație.
import appStoreRo from "@/assets/store-badges/app-store-ro.svg.asset.json";
import googlePlayRo from "@/assets/store-badges/google-play-ro.svg.asset.json";

export type StoreBadge = { src: string; width: number; height: number };

/**
 * Google Play, „Descarcă de pe Google Play” (ro-RO, digital, color), luată din pagina oficială de insigne
 * https://play.google.com/intl/ro/badges/ (Partner Marketing Hub, „Badge_GetItOnGP_roro_Digital_Fullcolor_GooglePlay”, .svg).
 * `width`/`height` sunt mărimile fișierului; proporția lor nu se schimbă la afișare.
 *
 * App Store, „Download on the App Store” în română, varianta neagră, luată din instrumentul oficial de marketing al Apple
 * (https://toolbox.marketingtools.apple.com/api/v2/badges/download-on-the-app-store/black/ro-ro,
 * „Download_on_the_App_Store_Badge_RO_RGB_blk_100317”, .svg). Cât `IOS_APP_URL` este `null`, insigna este inactivă, cu
 * „În curând” dedesubt; adresa din App Store se pune numai aici și insigna devine link peste tot unde este `StoreBadges`.
 */
export const STORE_BADGES: { googlePlay: StoreBadge; appStore: StoreBadge } = {
  googlePlay: { src: googlePlayRo.url, width: 238.96, height: 70.87 },
  appStore: { src: appStoreRo.url, width: 119.66407, height: 40 },
};

/** Adresa aplicației din App Store. Rămâne `null` până la publicare; până atunci nu există niciun link către App Store. */
export const IOS_APP_URL: string | null = null;

/** Înălțimea comună a insignelor, în px (Google cere cel puțin 28, Apple cel puțin 40). Spațiul liber din jur este un sfert din ea. */
export const STORE_BADGE_HEIGHT = 48;
