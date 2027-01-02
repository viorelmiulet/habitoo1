// MB3 — the listings chosen in the property list, handed to the group screen. Kept in memory only, for one visit:
// a list of up to a thousand ids does not fit an address, and nothing about a selection is worth storing.
let held: string[] = [];

export function holdSelection(ids: readonly string[]): void {
  held = [...ids];
}

export function heldSelection(): string[] {
  return [...held];
}
