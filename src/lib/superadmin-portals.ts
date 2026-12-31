/** Secțiunea „Portaluri” din Superadmin → Dashboard: reguli pure. */

import type { PortalHealthState } from "@/lib/portal-connection-health";
import { portalStateBucket, type PortalSelectionState } from "@/lib/portals/portal-state";

/**
 * `published` este `null` până sosește numărătoarea (citită separat, ca să nu țină pe loc restul paginii) sau când ea
 * a eșuat. `inFeed`: numărul este de anunțuri eligibile din feed, neconfirmate de portal.
 */
export type PortalCard = { portal: string; agencies: number; published: number | null; inFeed?: boolean; failingAgencies: number; state: PortalHealthState };

export type PortalPublishedTally = { confirmed: number; inFeed: number };
export type PortalPublishedFigure = { published: number; inFeed: boolean };

/** Adună celulele unui anunț: contează numai grupa „Publicate” a site-ului (`portalStateBucket`). */
export function tallyPublishedCells(tally: Map<string, PortalPublishedTally>, cells: readonly { portalId: string; state: PortalSelectionState }[]): void {
  for (const cell of cells) {
    if (portalStateBucket(cell.state) !== "published") continue;
    const t = tally.get(cell.portalId) ?? { confirmed: 0, inFeed: 0 };
    if (cell.state === "in_feed") t.inFeed += 1;
    else t.confirmed += 1;
    tally.set(cell.portalId, t);
  }
}

/** Portalul care trimite confirmări are numărate confirmările; celălalt, anunțurile din feed, marcate „în feed”. */
export function publishedFigure(tally: PortalPublishedTally | undefined, sendsConfirmations: boolean): PortalPublishedFigure {
  if (!tally) return { published: 0, inFeed: false };
  if (sendsConfirmations || tally.inFeed === 0) return { published: tally.confirmed, inFeed: false };
  return { published: tally.confirmed + tally.inFeed, inFeed: true };
}

const STATE_ORDER: Record<PortalHealthState, number> = { integration: 0, agencies: 1, ok: 2 };

export function buildPortalCardsFrom(rows: PortalCard[]): PortalCard[] {
  return rows
    .filter((r) => r.portal !== "facebook_catalog" && r.agencies > 0)
    .sort((a, b) => STATE_ORDER[a.state] - STATE_ORDER[b.state] || b.failingAgencies - a.failingAgencies || (b.published ?? 0) - (a.published ?? 0) || a.portal.localeCompare(b.portal));
}

export const agenciesLabel = (n: number) => (n === 1 ? "1 agenție" : `${n} ${n >= 20 ? "de " : ""}agenții`);

/** Pune numărătoarea pe carduri și le reordonează; un portal fără niciun anunț publicat are zero. */
export function withPublishedCounts(cards: readonly PortalCard[], counts: Readonly<Record<string, PortalPublishedFigure>>): PortalCard[] {
  return buildPortalCardsFrom(
    cards.map(({ inFeed: _inFeed, ...card }) => {
      const figure = counts[card.portal];
      return { ...card, published: figure?.published ?? 0, ...(figure?.inFeed ? { inFeed: true } : {}) };
    }),
  );
}

export function publishedLabel(c: PortalCard): string {
  if (c.published === null) return "–";
  if (c.published === 0) return "fără publicări";
  const de = c.published % 100 === 0 || c.published % 100 >= 20 ? "de " : "";
  if (c.inFeed) return c.published === 1 ? "1 anunț în feed" : `${c.published} ${de}anunțuri în feed`;
  return `${c.published} ${de}publicate`;
}

