/** A portal box is ticked only when the saved publication says so; a row with enabled=false is unticked. */
export function publicationSelected(publication: { enabled?: boolean | null } | null | undefined): boolean {
  return publication?.enabled === true;
}

/**
 * Deselection is saved when the withdrawal job is queued, so by the time the
 * worker runs the publication is already disabled. A withdrawal job therefore
 * counts as "was selected", otherwise the portal call would be skipped.
 */
export function selectionWasEnabled(input: { savedEnabled: boolean | null | undefined; wantedEnabled: boolean; deselectedAtEnqueue?: boolean }): boolean {
  return input.savedEnabled === true || (input.deselectedAtEnqueue === true && !input.wantedEnabled);
}
