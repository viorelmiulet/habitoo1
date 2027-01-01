/**
 * Potrivirea unică pentru căutarea de portaluri: /integrari și, din CP1, listele din platformă.
 * Pură și fără cereri la server: filtrează numai ce lista a primit deja,
 * deci un portal ascuns agențiilor nu poate fi găsit de o agenție.
 */
import { portalGroupFor, type PortalId } from "@/lib/portals/registry";

/** Câmpul de căutare apare numai de la atâtea portaluri în sus. */
export const PORTAL_SEARCH_MIN = 6;
export const PORTAL_SEARCH_LABEL = "Caută un portal";
export const PORTAL_SEARCH_EMPTY = "Niciun portal găsit";
export const PORTAL_SEARCH_SHOW_ALL = "Arată toate";

/** Fără majuscule, diacritice, spații, puncte, cratime sau alte semne. Aceeași cheie ca pe /integrari. */
export function searchKey(value: string): string {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "");
}

/** Un nume se potrivește când conține textul căutat; căutarea goală potrivește tot. */
export function matchesPortalSearch(name: string, query: string): boolean {
  const wanted = searchKey(query);
  return wanted === "" || searchKey(name).includes(wanted);
}

export function normalizePortalSearch(text: string | null | undefined): string {
  return searchKey(text ?? "");
}

export type PortalSearchTarget = { id?: string | null; name?: string | null; extra?: readonly (string | null | undefined)[] };

/** Numele afișat, identificatorul și, la perechi, eticheta perechii („Storia.ro + OLX.ro”). */
export function portalSearchTerms(target: PortalSearchTarget): string[] {
  const id = target.id ?? "";
  const known = id ? (id as PortalId) : null;
  return [
    target.name,
    id,
    known ? portalGroupFor(known)?.label : null,
    ...(target.extra ?? []),
  ].map(normalizePortalSearch).filter(Boolean);
}

export function portalMatchesSearch(query: string, target: PortalSearchTarget): boolean {
  const needle = normalizePortalSearch(query);
  if (!needle) return true;
  return portalSearchTerms(target).some((term) => term.includes(needle));
}

/** Păstrează ordinea listei; o listă sub prag nu se filtrează niciodată. */
export function filterPortalsBySearch<T>(items: readonly T[], query: string, target: (item: T) => PortalSearchTarget): T[] {
  if (items.length < PORTAL_SEARCH_MIN || !normalizePortalSearch(query)) return [...items];
  return items.filter((item) => portalMatchesSearch(query, target(item)));
}

/** Textul butonului „Selectează toate” când există o căutare. */
export function selectAllLabel(searching: boolean, found: number): string {
  if (!searching) return "Selectează toate";
  return found === 1 ? "Selectează portalul găsit" : `Selectează cele ${found} găsite`;
}

/** „3 portaluri bifate”, „1 portal bifat”, „20 de portaluri bifate”. */
export function tickedPortalsLabel(count: number): string {
  if (count === 1) return "1 portal bifat";
  const tail = count % 100;
  return `${count} ${count > 0 && (tail === 0 || tail >= 20) ? "de " : ""}portaluri bifate`;
}
