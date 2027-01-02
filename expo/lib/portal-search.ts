// MA1 — search in the phone's portal lists, by the site's rule (`src/lib/portals/portal-search.ts`, CP1).
// Pure and with no imports, so the site's tests compare the two (`src/lib/portals/portal-search-mobile.test.ts`).
// It only hides rows the screen already has: ticks are never touched and nothing is asked from the server.

/** The field shows only from this many portals up, as on the site. */
export const PORTAL_SEARCH_MIN = 6;
export const PORTAL_SEARCH_LABEL = "Caută un portal";
export const PORTAL_SEARCH_EMPTY = "Niciun portal găsit";
export const PORTAL_SEARCH_SHOW_ALL = "Arată toate";
export const PORTAL_SEARCH_CLEAR = "Golește căutarea";

/** The site's pairs (`PORTAL_GROUPS`): the pair's name finds its card even when the card shows the short name. */
export const PORTAL_PAIR_LABELS: Readonly<Record<string, string>> = {
  storia: "Storia.ro + OLX.ro",
  romimo: "Publi24.ro + Romimo.ro",
};

/** No capitals, diacritics, spaces, dots, hyphens or other signs. */
export function searchKey(value: string | null | undefined): string {
  return (value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "");
}

export type PortalSearchTarget = { id?: string | null; name?: string | null };

export function portalMatchesSearch(query: string, target: PortalSearchTarget): boolean {
  const needle = searchKey(query);
  if (!needle) return true;
  const id = target.id ?? "";
  return [target.name, id, id ? PORTAL_PAIR_LABELS[id] : null].map(searchKey).some((term) => term !== "" && term.includes(needle));
}

export type PortalSearch<T> = {
  /** Whether the field stands above the list. */
  shown: boolean;
  searching: boolean;
  /** The rows to draw, in the list's order. */
  visible: T[];
  /** A search that found nothing: the message and „Arată toate” take the list's place. */
  empty: boolean;
};

/**
 * What the list draws for a search text. `total` is how many portals the list counts for the threshold
 * (the property's first three cards are not portals); under it there is no field and nothing is hidden.
 */
export function searchPortals<T extends PortalSearchTarget>(items: readonly T[], query: string, total: number = items.length): PortalSearch<T> {
  const shown = total >= PORTAL_SEARCH_MIN;
  const searching = shown && searchKey(query) !== "";
  const visible = searching ? items.filter((item) => portalMatchesSearch(query, item)) : [...items];
  return { shown, searching, visible, empty: searching && visible.length === 0 };
}
