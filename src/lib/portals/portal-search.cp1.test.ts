// CP1: potrivirea comună a căutării din listele de portaluri de pe web.
import { describe, expect, it } from "vitest";
import { agencyVisiblePortals } from "@/lib/dynamic-feed-portals";
import { PORTAL_SEARCH_MIN, filterPortalsBySearch, portalMatchesSearch, selectAllLabel, tickedPortalsLabel } from "./portal-search";

const LIST = [
  { id: "storia", name: "Storia.ro + OLX.ro" },
  { id: "romimo", name: "Publi24.ro + Romimo.ro" },
  { id: "cauta-ro", name: "cauta.ro" },
  { id: "dealalert", name: "DealAlert" },
  { id: "altimox", name: "Alt portal" },
  { id: "imobiliare_ro", name: "Imobiliare.ro" },
  { id: "primul_anunt", name: "PrimulAnunț.ro" },
];
const found = (query: string, list = LIST) => filterPortalsBySearch(list, query, (p) => p).map((p) => p.id);

describe("CP1 potrivirea", () => {
  it("nume și identificator, fără majuscule, diacritice, spații, puncte sau cratime", () => {
    for (const query of ["cauta ro", "cauta.ro", "Căuta", "CAUTA-RO", "  cauta_ro "]) expect(found(query), query).toEqual(["cauta-ro"]);
    expect(found("olx")).toEqual(["storia"]);
    expect(found("publi24")).toEqual(["romimo"]);
    expect(found("romimo")).toEqual(["romimo"]);
    expect(found("primul anunt")).toEqual(["primul_anunt"]);
    expect(found("imobiliare_ro")).toEqual(["imobiliare_ro"]);
  });

  it("perechea se găsește după eticheta ei chiar când lista arată numele scurt", () => {
    expect(portalMatchesSearch("olx", { id: "storia", name: "Storia.ro" })).toBe(true);
    expect(portalMatchesSearch("publi24", { id: "romimo", name: "Romimo.ro" })).toBe(true);
    expect(portalMatchesSearch("olx", { id: "vdi", name: "VDI" })).toBe(false);
  });

  it("păstrează ordinea, iar căutarea goală arată tot", () => {
    expect(found("ro")).toEqual(["storia", "romimo", "cauta-ro", "imobiliare_ro", "primul_anunt"]);
    expect(found("")).toEqual(LIST.map((p) => p.id));
    expect(found(" . - ")).toEqual(LIST.map((p) => p.id));
    expect(found("zzz")).toEqual([]);
  });

  it("sub 6 portaluri lista nu se filtrează", () => {
    expect(PORTAL_SEARCH_MIN).toBe(6);
    const short = LIST.slice(0, 5);
    expect(found("olx", short)).toEqual(short.map((p) => p.id));
  });

  it("portalul ascuns nu poate fi găsit de agenție, dar SuperAdmin îl găsește", () => {
    const rows = [
      ...LIST.slice(0, 6).map((p) => ({ ...p, agency_visible: true })),
      { id: "imox", name: "imox.ro", agency_visible: false },
    ];
    const agency = agencyVisiblePortals(rows);
    expect(filterPortalsBySearch(agency, "imox", (p) => p).map((p) => p.id)).toEqual(["altimox"]);
    expect(filterPortalsBySearch(agency, "imox.ro", (p) => p)).toEqual([]);
    expect(filterPortalsBySearch(rows, "imox.ro", (p) => p).map((p) => p.id)).toEqual(["imox"]);
  });

  it("textele butonului și ale numărului de bifate", () => {
    expect(selectAllLabel(false, 7)).toBe("Selectează toate");
    expect(selectAllLabel(true, 3)).toBe("Selectează cele 3 găsite");
    expect(selectAllLabel(true, 1)).toBe("Selectează portalul găsit");
    expect(tickedPortalsLabel(0)).toBe("0 portaluri bifate");
    expect(tickedPortalsLabel(1)).toBe("1 portal bifat");
    expect(tickedPortalsLabel(3)).toBe("3 portaluri bifate");
    expect(tickedPortalsLabel(20)).toBe("20 de portaluri bifate");
  });
});
