import {
  portalStateBucket,
  type PortalFilterBucket,
  type PortalSelectionState,
} from '@/lib/portals/portal-state';

export type DevelopmentPortalStateCell = {
  portalId: string;
  state: PortalSelectionState;
  selected: boolean;
};

export type DevelopmentPortalStatus = {
  portalId: string;
  total: number;
  published: number;
  errors: number;
  unpublished: number;
  /** False when the shared property-state rule does not cover this grid portal. */
  covered: boolean;
  /** Used only for an uncovered portal: units with an enabled publication. */
  selected: number;
  /** Active units of a ticked portal that are not ticked on it yet; absent when there are none. */
  remaining?: number;
  /** Storia's investment state, kept separate so it never inflates unit totals. */
  developmentState?: PortalFilterBucket;
  /** Housera: the box publishes only the development, so unit counts do not apply. */
  parentOnly?: boolean;
  /** The development's own listing on a parent-only portal. */
  development?: { status: string; label: string; url: string | null; error: string | null; note: string | null };
};

export type DevelopmentPublicationRow = { status: string; public_url: string | null; last_error: string | null; portal_env: string | null; external_uuid: string | null; photos_hash: string | null };
export const HOUSERA_DEVELOPMENT_LABELS: Record<string, string> = {
  pending: 'În moderare Housera', published: 'Publicat', rejected: 'Respins de Housera', withdrawn: 'Retras', error: 'Eroare',
};
export const HOUSERA_DEVELOPMENT_PHOTO_NOTE = 'Housera trimite ansamblul la moderare abia după prima poză. Adaugă o fotografie în galeria ansamblului.';

/** Housera publishes the development itself; a row from the other Housera environment counts as unpublished. */
export function summarizeHouseraDevelopment(row: DevelopmentPublicationRow | null, env: string): DevelopmentPortalStatus {
  const mine = row && row.portal_env === env ? row : null;
  const status = mine?.status ?? 'draft';
  return {
    portalId: 'housera', total: 0, published: 0, errors: 0, unpublished: 0, covered: true, selected: 0, parentOnly: true,
    developmentState: status === 'published' ? 'published' : status === 'error' || status === 'rejected' ? 'error' : 'unpublished',
    development: {
      status,
      label: HOUSERA_DEVELOPMENT_LABELS[status] ?? 'Nepublicat',
      url: mine && (status === 'published' || status === 'pending') && mine.public_url?.startsWith('https://') ? mine.public_url : null,
      error: mine?.last_error ?? null,
      note: mine && status === 'pending' && mine.external_uuid && !mine.photos_hash ? HOUSERA_DEVELOPMENT_PHOTO_NOTE : null,
    },
  };
}

function counts(total: number) {
  return { total, published: 0, errors: 0, unpublished: total };
}

/** Aggregate one grid portal using the exact buckets shared with the property filter. */
export function summarizeDevelopmentPortal(input: {
  portalId: string;
  unitIds: string[];
  states: ReadonlyMap<string, DevelopmentPortalStateCell[]>;
  selectedCount?: number;
}): DevelopmentPortalStatus {
  const cells = input.unitIds.map(id => input.states.get(id)?.find(cell => cell.portalId === input.portalId));
  if (cells.some(cell => !cell)) {
    return {
      portalId: input.portalId,
      ...counts(input.unitIds.length),
      published: 0,
      unpublished: 0,
      covered: false,
      selected: input.selectedCount ?? 0,
    };
  }

  const result: DevelopmentPortalStatus = {
    portalId: input.portalId,
    ...counts(input.unitIds.length),
    covered: true,
    selected: cells.filter(cell => cell?.selected).length,
  };
  for (const cell of cells) {
    const bucket = portalStateBucket(cell!.state);
    if (bucket === 'published') {
      result.published += 1;
      result.unpublished -= 1;
    } else if (bucket === 'error') {
      result.errors += 1;
      result.unpublished -= 1;
    }
  }
  return result;
}

/** One unit can have sale and rent rows; an error wins, then a published row. */
export function summarizeStoriaDevelopment(input: {
  unitIds: string[];
  rows: { property_id: string; status: string }[];
  developmentStatus: string | null;
}): DevelopmentPortalStatus {
  const ids = new Set(input.unitIds);
  const statuses = new Map<string, string[]>();
  for (const row of input.rows) {
    if (!ids.has(row.property_id)) continue;
    statuses.set(row.property_id, [...(statuses.get(row.property_id) ?? []), row.status]);
  }
  const result: DevelopmentPortalStatus = {
    portalId: 'storia',
    ...counts(input.unitIds.length),
    covered: true,
    selected: input.unitIds.length,
    developmentState: input.developmentStatus === 'published'
      ? 'published'
      : input.developmentStatus === 'error' ? 'error' : 'unpublished',
  };
  for (const id of input.unitIds) {
    const bucket = storiaUnitBucket(statuses.get(id) ?? []);
    if (bucket === 'error') {
      result.errors += 1;
      result.unpublished -= 1;
    } else if (bucket === 'published') {
      result.published += 1;
      result.unpublished -= 1;
    }
  }
  return result;
}

/** Storia state of one unit from its investment rows (sale and rent): an error wins, then a published row. */
export function storiaUnitBucket(statuses: readonly string[]): PortalFilterBucket {
  if (statuses.includes('error')) return 'error';
  return statuses.includes('published') ? 'published' : 'unpublished';
}
