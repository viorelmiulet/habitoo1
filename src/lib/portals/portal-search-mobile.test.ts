// MA1: căutarea din aplicația de telefon potrivește exact ca cea de pe site. Doar portaluri inventate.
import { describe, expect, it } from "vitest";
import * as phone from "../../../expo/lib/portal-search";
import { PORTAL_GROUPS } from "./registry";
import * as site from "./portal-search";

const LIST = [
  { id: "storia", name: "Storia.ro" },
  { id: "storia", name: "Storia.ro + OLX.ro" },
  { id: "romimo", name: "Romimo.ro" },
  { id: "cauta-ro", name: "cauta.ro" },
  { id: "primul_anunt", name: "PrimulAnunț.ro" },
  { id: "portal-fictiv", name: "Portal Fictiv Ștefănești" },
  { id: "alt_portal", name: "ALT-PORTAL 24" },
  { id: "", name: "Fără identificator" },
];
const QUERIES = ["", " . - ", "olx", "OLX.ro", "publi24", "romimo", "cauta ro", "Căuta", "CAUTA-RO", "primul anunt", "anunț", "stefanesti", "ȘTEFĂNEȘTI", "alt portal", "24", "ro", "portal", "zzz", "fara", "storia + olx"];

describe("MA1 potrivirea de pe telefon", () => {
  it("aceleași texte și același prag ca pe site", () => {
    expect([phone.PORTAL_SEARCH_MIN, phone.PORTAL_SEARCH_LABEL, phone.PORTAL_SEARCH_EMPTY, phone.PORTAL_SEARCH_SHOW_ALL])
      .toEqual([site.PORTAL_SEARCH_MIN, site.PORTAL_SEARCH_LABEL, site.PORTAL_SEARCH_EMPTY, site.PORTAL_SEARCH_SHOW_ALL]);
  });

  it("aceleași perechi ca în lista portalurilor", () => {
    expect(phone.PORTAL_PAIR_LABELS).toEqual(Object.fromEntries(PORTAL_GROUPS.map((group) => [group.primary, group.label])));
  });

  it("aceeași cheie și același rezultat pentru fiecare căutare", () => {
    for (const query of QUERIES) {
      expect(phone.searchKey(query), query).toBe(site.searchKey(query));
      for (const portal of LIST) expect(phone.portalMatchesSearch(query, portal), `${query} / ${portal.name}`).toBe(site.portalMatchesSearch(query, portal));
      expect(phone.searchPortals(LIST, query).visible, query).toEqual(site.filterPortalsBySearch(LIST, query, (portal) => portal));
      // Sub prag: nimic ascuns, în ambele locuri.
      const few = LIST.slice(0, 5);
      expect(phone.searchPortals(few, query).visible, query).toEqual(site.filterPortalsBySearch(few, query, (portal) => portal));
    }
  });
});
