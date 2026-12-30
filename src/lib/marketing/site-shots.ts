/**
 * Capturile din interfața nouă arătate pe site-ul public (SP4). Sunt făcute din componentele reale, cu date inventate,
 * de `scripts/site-shots/shoot.py`, în `public/assets/site-shots/`: `<cheie>-l.webp` și `<cheie>-d.webp`, pentru tema
 * luminoasă și cea întunecată, la web și la telefon (CP1). După refacerea lor se schimbă versiunea de mai jos, ca
 * browserele și mesageriile să nu păstreze imaginea veche. Amprenta interfeței fiecărei capturi stă în
 * `site-shots.manifest.json` (scris de script); `site-shots.test.ts` numește capturile rămase mai vechi decât interfața.
 */
export const SITE_SHOT_VERSION = "3";

/** Ecranele platformei web; cheia este desenul (`HbGlyph`) al paginii care arată captura. */
export const WEB_SHOTS = ["hom", "pro", "lea", "ans", "cli", "cer", "mat", "act", "cal", "obi", "rap", "con", "usr", "col", "com", "acp", "own", "web", "ext"] as const;
export type WebShot = (typeof WEB_SHOTS)[number];
/** Ecranele aplicației de telefon. */
export const PHONE_SHOTS = ["tel", "tel-azi", "tel-lea", "tel-cli"] as const;
export type PhoneShot = (typeof PHONE_SHOTS)[number];

/** Mărimile fișierelor, scrise pe fiecare imagine ca pagina să nu sară. */
export const WEB_SHOT_SIZE = { width: 1600, height: 1000 } as const;
export const PHONE_SHOT_SIZE = { width: 614, height: 1264 } as const;

const file = (name: string) => `/assets/site-shots/${name}.webp?v=${SITE_SHOT_VERSION}`;
export const webShotUrl = (shot: WebShot, theme: "light" | "dark") => file(`${shot}-${theme === "dark" ? "d" : "l"}`);
export const phoneShotUrl = (shot: PhoneShot, theme: "light" | "dark" = "light") => file(`${shot}-${theme === "dark" ? "d" : "l"}`);

/**
 * Cele două adrese ale unei capturi web, ca variabile CSS: foaia de stil alege una după temă (`.sp-shot` în
 * `src/styles.css`), deci browserul descarcă numai varianta temei curente.
 */
export const webShotVars = (shot: WebShot) => ({ "--shot-l": `url("${webShotUrl(shot, "light")}")`, "--shot-d": `url("${webShotUrl(shot, "dark")}")` }) as Record<string, string>;

/** La fel pentru o captură de telefon (`.sp-phshot`): o singură variantă descărcată, după temă. */
export const phoneShotVars = (shot: PhoneShot) => ({ "--shot-l": `url("${phoneShotUrl(shot, "light")}")`, "--shot-d": `url("${phoneShotUrl(shot, "dark")}")` }) as Record<string, string>;

/** Ce captură arată coperta unei pagini: un ecran web, unul de telefon sau amândouă (`duo`, pagina principală); `screen` îi dă numele. */
export type CoverShot = { web?: WebShot; phone?: PhoneShot; screen: string };
