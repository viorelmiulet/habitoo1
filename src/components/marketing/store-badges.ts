// Insignele oficiale ale magazinelor de aplicații (MB1, MB2), afișate numai prin `StoreBadges`. Fișierele sunt cele date de Google și de Apple, folosite exact
// cum sunt: fără recolorare, decupare, umbră, colțuri schimbate sau animație.
import googlePlayRo from "@/assets/store-badges/google-play-ro.svg.asset.json";

export type StoreBadge = { src: string; width: number; height: number };

/**
 * Google Play, „Descarcă de pe Google Play” (ro-RO, digital, color), luată din pagina oficială de insigne
 * https://play.google.com/intl/ro/badges/ (Partner Marketing Hub, „Badge_GetItOnGP_roro_Digital_Fullcolor_GooglePlay”, .svg).
 * `width`/`height` sunt mărimile fișierului; proporția lor nu se schimbă la afișare.
 *
 * App Store: `null` până la publicarea aplicației pentru iPhone. Atunci se pun aici, în acest fișier, fișierul oficial
 * Apple („Download on the App Store”, română), cu mărimile lui, și adresa din App Store în `IOS_APP_URL`. Insigna apare
 * apoi peste tot unde este `StoreBadges`.
 */
export const STORE_BADGES: { googlePlay: StoreBadge; appStore: StoreBadge | null } = {
  googlePlay: { src: googlePlayRo.url, width: 238.96, height: 70.87 },
  appStore: null,
};

/** Adresa aplicației din App Store. Rămâne `null` până la publicare; până atunci nu există niciun link către App Store. */
export const IOS_APP_URL: string | null = null;

/** Înălțimea comună a insignelor, în px (Google cere cel puțin 28). Spațiul liber din jur este un sfert din ea. */
export const STORE_BADGE_HEIGHT = 48;
