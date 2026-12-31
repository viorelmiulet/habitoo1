import { publishedPortalNames, type PortalStateCell } from '@/lib/mobile-published-portals';
import { storiaUnitBucket } from './portal-status';

export type StoriaUnitRow = { property_id: string; status: string };

/**
 * MP2: portalurile pe care e publicată fiecare unitate a unui ansamblu, pentru tabelul de pe site și lista de pe telefon.
 * Regula este cea a anunțurilor obișnuite (`publishedPortalNames`, deci `portalStateBucket` peste stările site-ului), cu o
 * singură excepție: Storia. O unitate ajunge pe Storia numai prin contul de dezvoltator, deci starea ei vine din rândurile
 * unității în investiție (`storiaUnitBucket`), nu din celula obișnuită. Publicarea ansamblului însuși (Housera) nu apare
 * aici: nu este o stare a unității.
 */
export function unitPublishedPortals(input: {
  unitIds: readonly string[];
  states: ReadonlyMap<string, readonly PortalStateCell[]>;
  storiaRows: readonly StoriaUnitRow[];
}): Map<string, string[]> {
  const storia = new Map<string, string[]>();
  for (const row of input.storiaRows) storia.set(row.property_id, [...(storia.get(row.property_id) ?? []), row.status]);
  const result = new Map<string, string[]>();
  for (const id of input.unitIds) {
    const cells: PortalStateCell[] = (input.states.get(id) ?? []).filter((cell) => cell.portalId !== 'storia');
    if (storiaUnitBucket(storia.get(id) ?? []) === 'published') cells.push({ portalId: 'storia', state: 'published' });
    result.set(id, publishedPortalNames(cells));
  }
  return result;
}
