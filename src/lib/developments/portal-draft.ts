/** Unsaved portal ticks of a development card, shared by the Publicare tab and the single header save button. */
export type PortalDraft = Record<string, boolean>;
export type PendingPortalChange = { portalKey: string; enabled: boolean };
type DraftPortal = { id: string; name: string; parentOnly?: boolean | undefined };
type DraftSelections = {
  portals: DraftPortal[];
  selections: { portal_key: string; enabled: boolean }[];
  activeJobs?: { changes: { portal_key: string }[] }[] | undefined;
};

/** Draft ticks that differ from the saved selection, in the order of the portal list. */
export function pendingPortalChanges(data: DraftSelections, draft: PortalDraft): PendingPortalChange[] {
  const saved = new Map(data.selections.map(selection => [selection.portal_key, selection.enabled]));
  return data.portals.flatMap(portal => {
    const previous = saved.get(portal.id) ?? false;
    const enabled = draft[portal.id] ?? previous;
    return enabled === previous ? [] : [{ portalKey: portal.id, enabled }];
  });
}

/** Portals of an open operation: their ticks are kept in the draft but never sent. */
export function busyPortalKeys(data: Pick<DraftSelections, 'activeJobs'>): Set<string> {
  return new Set((data.activeJobs ?? []).flatMap(job => job.changes.map(change => change.portal_key)));
}

export function freePortalChanges(data: DraftSelections, draft: PortalDraft): PendingPortalChange[] {
  const busy = busyPortalKeys(data);
  return pendingPortalChanges(data, draft).filter(change => !busy.has(change.portalKey));
}

/** The confirmation asked before unticked portals are saved; empty when nothing is withdrawn. */
export function withdrawalQuestion(changes: PendingPortalChange[], portals: DraftPortal[]): string {
  const find = (portalKey: string) => portals.find(portal => portal.id === portalKey);
  const name = (portalKey: string) => find(portalKey)?.name ?? portalKey;
  const off = changes.filter(change => !change.enabled);
  const withdrawals = off.filter(change => find(change.portalKey)?.parentOnly !== true).map(change => name(change.portalKey));
  const parents = off.filter(change => find(change.portalKey)?.parentOnly === true).map(change => name(change.portalKey));
  return [
    withdrawals.length ? `Retragi unitățile ansamblului de pe: ${withdrawals.join(', ')}?` : null,
    parents.length ? `Retragi ansamblul de pe: ${parents.join(', ')}? Unitățile publicate rămân neschimbate.` : null,
  ].filter(Boolean).join('\n');
}

export function heldChangesNote(held: number): string {
  return held === 1
    ? '1 modificare așteaptă terminarea operației de pe portalul ei.'
    : `${held} modificări așteaptă terminarea operațiilor de pe portalurile lor.`;
}
