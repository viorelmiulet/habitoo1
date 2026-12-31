import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';
import { unitPublishedPortals, type StoriaUnitRow } from './unit-portals';

type Db = SupabaseClient<Database>;

/** Câte unități intră într-o citire: lista de id-uri rămâne scurtă și la ansambluri cu sute de unități. */
export const UNIT_PORTALS_CHUNK = 100;

/**
 * MP2: portalurile publicate pentru unitățile unui ansamblu, în lot. Apelantul trimite numai unități citite deja cu
 * drepturile utilizatorului. Stările vin din aceeași citire ca la anunțurile obișnuite (`computeOrgPortalStates`, cu
 * paginarea ei peste limita de rânduri), iar unitățile Storia din investiție se citesc complet, pagină cu pagină.
 */
export async function loadUnitPublishedPortals(db: Db, organizationId: string, unitIds: readonly string[]): Promise<Map<string, string[]>> {
  const ids = [...new Set(unitIds)];
  if (ids.length === 0) return new Map();
  // Telefonul nu primește singur portalurile adăugate din SuperAdmin; site-ul le are deja.
  const { withCompletePortalCatalog } = await import('@/lib/portal-catalog.server');
  return withCompletePortalCatalog(() => readUnitPublishedPortals(db, organizationId, ids));
}

async function readUnitPublishedPortals(db: Db, organizationId: string, ids: string[]): Promise<Map<string, string[]>> {
  const { computeOrgPortalStates, activatedPortalIds } = await import('@/lib/portals.functions');
  const { readCompleteRows } = await import('@/lib/site-feed/complete-read.server');
  const portalIds = await activatedPortalIds(organizationId);
  // Loturile se citesc pe rând: cel mult șapte citiri deschise odată, oricâte unități are ansamblul.
  const result = new Map<string, string[]>();
  for (let from = 0; from < ids.length; from += UNIT_PORTALS_CHUNK) {
    const chunk = ids.slice(from, from + UNIT_PORTALS_CHUNK);
    const [states, storiaRows] = await Promise.all([
      computeOrgPortalStates(organizationId, { propertyIds: chunk, portalIds }),
      readCompleteRows<StoriaUnitRow>((a, b) => db.from('storia_development_units').select('id,property_id,status')
        .eq('organization_id', organizationId).in('property_id', chunk).order('id').range(a, b)),
    ]);
    for (const [id, names] of unitPublishedPortals({ unitIds: chunk, states, storiaRows })) result.set(id, names);
  }
  return result;
}
