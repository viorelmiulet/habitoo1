/** Căutarea de portaluri de pe /integrari: fără diacritice, fără majuscule, fără spații sau puncte în plus. */
export function searchKey(value: string): string {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "");
}

/** Un nume se potrivește când conține textul căutat; căutarea goală potrivește tot. */
export function matchesPortalSearch(name: string, query: string): boolean {
  const wanted = searchKey(query);
  return wanted === "" || searchKey(name).includes(wanted);
}
