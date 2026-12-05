/**
 * Shared Storia image policy; never affects another portal.
 * OLX Group RE API documents no maximum for `images`; Storia displays 20,
 * so anything beyond that would be silently dropped (releveul included).
 */
export const STORIA_MAX_IMAGES = 20;

/** `count` = all publishable photos, floor plan included. */
export function storiaImageWarning(count: number): string | null {
  const omitted = count - STORIA_MAX_IMAGES;
  if (omitted <= 0) return null;
  return `Storia acceptă maximum ${STORIA_MAX_IMAGES} poze; ${omitted} ${omitted === 1 ? "poză nu a fost trimisă" : "poze nu au fost trimise"}.`;
}

/**
 * `ordered` = regular photos, cover first then CRM order. The floor plan, when
 * present, always takes the last place; regular photos are the ones trimmed.
 */
export function selectStoriaImages<T>(ordered: T[], floorPlan: T | null): T[] {
  return floorPlan
    ? [...ordered.slice(0, STORIA_MAX_IMAGES - 1), floorPlan]
    : ordered.slice(0, STORIA_MAX_IMAGES);
}
