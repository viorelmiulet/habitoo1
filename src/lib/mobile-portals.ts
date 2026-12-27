import { publicPortalLogoSrc } from "@/components/app/PortalLogo";
import { portalLogoIds } from "@/lib/portals/registry";
import { sortPromotionPortals } from "@/lib/promotion-portal-order";

/** Adresele absolute ale logo-urilor unui portal, din aceeași sursă ca pe site; perechile (Storia + OLX) le trimit pe toate. */
export function mobilePortalLogos(portalId: string, origin: string): string[] {
  const base = origin.replace(/\/+$/, "");
  return portalLogoIds(portalId as Parameters<typeof portalLogoIds>[0]).flatMap((id) => {
    const src = publicPortalLogoSrc(id);
    if (!src) return [];
    if (/^(https?:|data:)/i.test(src)) return [src];
    return [`${base}${src.startsWith("/") ? "" : "/"}${src}`];
  });
}

/** Ordinea cardurilor din fila Publicare de pe site: VDI ia locul Imobiliare.ro, care rămâne ultimul. */
export function sortPublishingPortals<T>(items: readonly T[], portalIdOf: (item: T) => string): T[] {
  const ordered = [...items];
  const imobiliare = ordered.findIndex((item) => portalIdOf(item) === "imobiliare_ro");
  const vdi = ordered.findIndex((item) => portalIdOf(item) === "vdi");
  if (imobiliare >= 0 && vdi >= 0) [ordered[imobiliare], ordered[vdi]] = [ordered[vdi] as T, ordered[imobiliare] as T];
  return sortPromotionPortals(ordered, portalIdOf);
}

type Cell = {
  portalId: string;
  portalName: string;
  availability: string;
  selected: boolean;
  state: string;
  configured: boolean;
  lastError: string | null;
  mediaWarning: string | null;
  publicUrl: string | null;
  missingRequirements: string[];
};

/** Portalurile activate ale agenției, în ordinea de pe site, cu logo-urile lor. */
export function mobilePortalRows<C extends Cell>(cells: readonly C[], scheduled: ReadonlySet<string>, origin: string) {
  return sortPublishingPortals(
    cells.filter((cell) => cell.availability === "available"),
    (cell) => cell.portalId,
  ).map((cell) => ({
    id: cell.portalId,
    name: cell.portalName,
    logos: mobilePortalLogos(cell.portalId, origin),
    selected: cell.selected,
    state: cell.state as C["state"],
    configured: cell.configured,
    error: cell.lastError,
    warning: cell.mediaWarning,
    publicUrl: cell.publicUrl,
    missing: cell.missingRequirements,
    scheduled: scheduled.has(cell.portalId),
  }));
}
