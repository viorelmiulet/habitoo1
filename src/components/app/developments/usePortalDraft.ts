import { useCallback } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { PortalDraft } from '@/lib/developments/portal-draft';

const EMPTY: PortalDraft = {};
export const portalDraftKey = (id: string) => ['development-portal-draft', id] as const;
export const developmentSaveKey = (id: string) => ['development-save', id] as const;

/**
 * Unsaved portal ticks live in the query cache, not in component state: the Publicare tab unmounts on a tab
 * change and the whole card remounts after its data is saved, and neither may lose them.
 */
export function usePortalDraft(id: string) {
  const qc = useQueryClient();
  const { data } = useQuery({
    queryKey: portalDraftKey(id),
    // A broad invalidation re-runs this: it must hand back the draft, never reset it.
    queryFn: () => qc.getQueryData<PortalDraft>(portalDraftKey(id)) ?? EMPTY,
    initialData: EMPTY,
    staleTime: Infinity,
  });
  const setDraft = useCallback((update: (current: PortalDraft) => PortalDraft) => {
    qc.setQueryData<PortalDraft>(portalDraftKey(id), current => update(current ?? EMPTY));
  }, [qc, id]);
  return [data, setDraft] as const;
}
