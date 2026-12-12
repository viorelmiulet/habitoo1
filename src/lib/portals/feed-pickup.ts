/**
 * FD1 — Preluarea feedului de către portalurile pe index.
 *
 * Portalurile de aici nu primesc nimic de la Habitoo: își citesc singure
 * indexul (`portal.<portal>.index` în `site_feed_access_logs`). Un anunț bifat
 * e „în feed”, dar apare pe portal doar dacă portalul chiar citește indexul.
 * Modul e pur și sigur pentru browser; schimbă numai afișarea.
 */

/** Aceleași portaluri ca `INDEX_PORTALS` (`clickimob/index-feed.ts`); un test le compară. */
export const FIXED_INDEX_FEED_PORTALS = [
  "clickimob",
  "imobli",
  "imobiliaremilitari",
  "locuit",
  "imobiliareplus",
  "imove",
  "bazaruldecase",
] as const;

/** O preluare mai veche de atât nu mai contează ca preluare curentă. */
export const FEED_PICKUP_STALE_MS = 48 * 60 * 60 * 1000;

export const FEED_NOT_PICKED_LABEL = "În feed – nepreluat de portal";

export type FeedNotPicked = { lastAt: string | null };

type PortalLike = { id: string; dynamic_feed?: boolean; integration_mode?: string };

/**
 * Portal care preia anunțurile prin indexul de feed: cele fixe și portalurile
 * adăugate din SuperAdmin în modul „feed”. Portalurile cu Partner API
 * (`api`/`both`) pot prelua fără să citească indexul, deci nu intră aici.
 */
export function isIndexFeedPortal(portal: PortalLike): boolean {
  if ((FIXED_INDEX_FEED_PORTALS as readonly string[]).includes(portal.id)) return true;
  return portal.dynamic_feed === true && (portal.integration_mode ?? "feed") === "feed";
}

export function indexFeedEndpoint(portalId: string): string {
  return `portal.${portalId}.index`;
}

/** Adevărat când ultima citire reușită lipsește sau e mai veche de 48 de ore. */
export function feedPickupStale(lastAt: string | null | undefined, now: Date): boolean {
  if (!lastAt) return true;
  const at = Date.parse(lastAt);
  if (Number.isNaN(at)) return true;
  return now.getTime() - at > FEED_PICKUP_STALE_MS;
}

/**
 * Celula din fila Publicare: întoarce ultima preluare doar când anunțul e
 * bifat, apare ca trimis (publicat / în feed), portalul e pe index, ultima
 * citire e cunoscută ca veche sau lipsă și portalul nu a răspuns prin API.
 * `pickups` conține numai portalurile pe index citite cu succes din jurnal:
 * un portal absent (inclusiv la o citire eșuată a jurnalului) rămâne neschimbat.
 */
export function feedNotPicked(input: {
  pickups: Readonly<Record<string, string | null>>;
  portalId: string;
  selected: boolean;
  state: string;
  hasPortalFeedback: boolean;
  now: Date;
}): FeedNotPicked | null {
  if (!Object.prototype.hasOwnProperty.call(input.pickups, input.portalId)) return null;
  if (!input.selected || input.hasPortalFeedback) return null;
  if (input.state !== "published" && input.state !== "in_feed") return null;
  const lastAt = input.pickups[input.portalId] ?? null;
  return feedPickupStale(lastAt, input.now) ? { lastAt } : null;
}

const DATE = new Intl.DateTimeFormat("ro-RO", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Bucharest" });
const TIME = new Intl.DateTimeFormat("ro-RO", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Europe/Bucharest" });

/** Data în ora României, ex. „3 noiembrie 2026”. */
export function formatPickupDate(iso: string): string {
  return DATE.format(new Date(iso));
}

/** Propoziția explicativă din fila Publicare. */
export function feedNotPickedSentence(portalName: string, lastAt: string | null): string {
  const first = lastAt
    ? `Anunțul e în feedul Habitoo, dar ${portalName} nu a mai preluat feedul din ${formatPickupDate(lastAt)}.`
    : `Anunțul e în feedul Habitoo, dar ${portalName} nu a preluat încă feedul.`;
  return `${first} Anunțul nu apare pe portal până când portalul reia preluarea.`;
}

/** SuperAdmin → Portaluri: „Ultima preluare a indexului: <data și ora>” sau „Niciodată”. */
export function indexPickupLine(lastAt: string | null): string {
  if (!lastAt) return "Ultima preluare a indexului: Niciodată";
  const at = new Date(lastAt);
  return `Ultima preluare a indexului: ${DATE.format(at)}, ${TIME.format(at)}`;
}
