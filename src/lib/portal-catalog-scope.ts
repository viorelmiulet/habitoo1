/**
 * Ce listă de portaluri primește o cerere, după adresa ei. Portalurile adăugate din SuperAdmin (feed și Partner API)
 * nu sunt în cod: fără lista completă, `PORTALS` nu le conține și orice stare sau nume calculat le pierde.
 *
 * - `complete`: funcțiile de server ale site-ului, operațiile aplicației de telefon, conversația cu Habi și lucrătorii de publicare.
 * - `public`: paginile publice, numai portalurile cu afișare publică.
 * - `none`: celelalte rute `/api/public/*` (feeduri, Partner API, media), care își rezolvă singure portalul.
 */
export type PortalCatalogScope = "complete" | "public" | "none";

/** Toate operațiile telefonului stau sub acest prefix; o rută nouă de acolo primește lista completă fără nimic în plus. */
export const MOBILE_API_PREFIX = "/api/public/mobile/";

/**
 * HP3: conversația cu Habi (răspunsul transmis pe măsură ce este scris și oprirea lui) stă sub acest prefix, în afara
 * funcțiilor de server. Uneltele lui citesc și schimbă portaluri, deci primesc lista completă.
 */
export const HABI_API_PREFIX = "/api/public/habi/";

const PORTAL_WORKER = /^\/api\/public\/cron\/(portal-(publish|bulk|slot-withdraw|status-withdraw|schedules)|account-deletion|development-clone)$/;

/** PI2: numai lucrătorii de publicare văd și portalurile ascunse agențiilor (în probe). */
export function portalCatalogShowsHidden(pathname: string): boolean {
  return PORTAL_WORKER.test(pathname);
}

export function portalCatalogScope(pathname: string): PortalCatalogScope {
  if (pathname.startsWith("/_serverFn/") || pathname.startsWith(MOBILE_API_PREFIX) || pathname.startsWith(HABI_API_PREFIX) || PORTAL_WORKER.test(pathname)) return "complete";
  if (pathname.startsWith("/api/public/") || pathname.startsWith("/lovable/")) return "none";
  return "public";
}
