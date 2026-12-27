/**
 * Filtrul „Promovare” din lista de proprietăți — logica pură, fără DB.
 *
 * Opțiunile se construiesc DIN REGISTRU: serviciile Imobiliare.ro care se pot
 * porni din Habitoo (`manageableImobiliarePromotions`, doar cele cu writeField)
 * și portalurile cu `supports_promoted_flag` (ex. Romimo/Publi24). Un portal
 * nou cu promovări apare automat în filtru odată adăugat în registru.
 *
 * Sursa datelor: starea locală `imobiliare_promotion_states` (doar servicii
 * pornite: true / valoare > 0) și flagul `portal_publications.promoted`.
 * Contează doar anunțurile PUBLICATE pe portalul respectiv.
 */
import { PORTALS, portalDisplayName } from "@/lib/portals/registry";
import { manageableImobiliarePromotions } from "@/lib/portals/imobiliare/promotions";
import { effectiveStoriaAutoRenew, storiaAutoRenewVisible } from "@/lib/portals/storia/auto-renew";

/** Valori speciale ale filtrului (nu aparțin unui portal). */
export const PROMOTION_FILTER_ANY = "any";
export const PROMOTION_FILTER_NONE = "none";
/** Prelungirea automată Storia: NU e promovare (nu intră în „Orice”/„Fără”). */
export const STORIA_AUTO_RENEW_ON = "storia:auto_renew_on";
export const STORIA_AUTO_RENEW_OFF = "storia:auto_renew_off";
/** Anunțuri debifate automat la expirarea confirmată de Storia (regula ST1c). */
export const STORIA_EXPIRED = "storia:expired";

export type PromotionFilterOption = { value: string; label: string };
export type PromotionFilterGroup = {
  portalId: string;
  portalName: string;
  options: PromotionFilterOption[];
  /** Prefixul din chip, dacă diferă de portalName (ex. „Storia”). */
  chipName?: string;
};

/**
 * Grupele de opțiuni pentru portalurile conectate ale agenției. Ordinea:
 * Imobiliare.ro, portalurile cu promovări, Storia + OLX, apoi restul alfabetic.
 */
export function promotionFilterGroups(
  connectedPortalIds: ReadonlySet<string>,
): PromotionFilterGroup[] {
  const groups: PromotionFilterGroup[] = [];
  if (connectedPortalIds.has("imobiliare_ro")) {
    groups.push({
      portalId: "imobiliare_ro",
      portalName: portalDisplayName("imobiliare_ro"),
      options: manageableImobiliarePromotions().map((promotion) => ({
        value: `imobiliare_ro:${promotion.id}`,
        label: promotion.label,
      })),
    });
  }
  for (const portal of PORTALS) {
    if (portal.supports_promoted_flag === true && connectedPortalIds.has(portal.id)) {
      groups.push({
        portalId: portal.id,
        portalName: portalDisplayName(portal.id),
        options: [{ value: `${portal.id}:promoted`, label: "Promovat" }],
      });
    }
  }
  if (connectedPortalIds.has("storia")) {
    groups.push({
      portalId: "storia",
      portalName: "Storia + OLX",
      chipName: "Storia",
      options: [
        { value: STORIA_AUTO_RENEW_ON, label: "Prelungire automată activată" },
        { value: STORIA_AUTO_RENEW_OFF, label: "Prelungire automată dezactivată" },
        { value: STORIA_EXPIRED, label: "Expirate" },
      ],
    });
  }
  const existingIds = new Set(groups.map((group) => group.portalId));
  const remaining = PORTALS.filter((portal) =>
    connectedPortalIds.has(portal.id) && portal.id !== "facebook_catalog" && !existingIds.has(portal.id),
  ).sort((a, b) => portalDisplayName(a.id).localeCompare(portalDisplayName(b.id), "ro"));
  for (const portal of remaining) {
    groups.push({ portalId: portal.id, portalName: portalDisplayName(portal.id), options: [] });
  }
  return groups.filter((group) => group.portalId !== "facebook_catalog").map((group) => ({
    ...group,
    options: [...group.options, { value: `${group.portalId}:error`, label: `Cu erori pe ${group.portalName}` }],
  }));
}

export type PromotionSelection = {
  any: boolean;
  none: boolean;
  /** Id-uri de servicii Imobiliare.ro selectate (ex. "tl", "bonus"). */
  imobiliareServices: string[];
  /** Portaluri cu flag „Promovat” selectate (ex. "romimo"). */
  flagPortals: string[];
  /** Valori efective ale prelungirii automate Storia căutate. */
  storiaAutoRenew: boolean[];
  /** Anunțuri Storia debifate automat la expirare (motivele STORIA_EXPIRED_REASONS). */
  storiaExpired: boolean;
  errorPortals: string[];
};

/** Răspunsurile „rejected” ale portalului devin rânduri de eroare pentru filtrul „Cu erori”. */
export function rejectedFeedbackErrorRows(
  rows: { property_id: string; portal: string; status: string }[],
): { property_id: string; portal_key: string; enabled: boolean; status: string }[] {
  return rows
    .filter((row) => row.status === "rejected")
    .map((row) => ({ property_id: row.property_id, portal_key: row.portal, enabled: true, status: "error" }));
}

/** Valorile din URL (separate prin virgulă) → selecție structurată. */
export function parsePromotionSelection(raw: string): PromotionSelection {
  const values = raw.split(",").map((v) => v.trim()).filter(Boolean);
  const selection: PromotionSelection = {
    any: false,
    none: false,
    imobiliareServices: [],
    flagPortals: [],
    storiaAutoRenew: [],
    storiaExpired: false,
    errorPortals: [],
  };
  for (const value of values) {
    if (value === PROMOTION_FILTER_ANY) selection.any = true;
    else if (value === PROMOTION_FILTER_NONE) selection.none = true;
    else if (value === STORIA_EXPIRED) selection.storiaExpired = true;
    else if (value === STORIA_AUTO_RENEW_ON || value === STORIA_AUTO_RENEW_OFF) {
      const wanted = value === STORIA_AUTO_RENEW_ON;
      if (!selection.storiaAutoRenew.includes(wanted)) selection.storiaAutoRenew.push(wanted);
    } else if (value.endsWith(":error")) {
      const portal = value.slice(0, -":error".length);
      if (portal && portal !== "facebook_catalog" && PORTALS.some((p) => p.id === portal) && !selection.errorPortals.includes(portal)) {
        selection.errorPortals.push(portal);
      }
    } else if (value.startsWith("imobiliare_ro:")) {
      const service = value.slice("imobiliare_ro:".length);
      if (service && !selection.imobiliareServices.includes(service)) {
        selection.imobiliareServices.push(service);
      }
    } else if (value.endsWith(":promoted")) {
      const portal = value.slice(0, -":promoted".length);
      if (portal && !selection.flagPortals.includes(portal)) selection.flagPortals.push(portal);
    }
  }
  return selection;
}

export function promotionSelectionIsEmpty(selection: PromotionSelection): boolean {
  return (
    !selection.any &&
    !selection.none &&
    selection.imobiliareServices.length === 0 &&
    selection.flagPortals.length === 0 &&
    selection.storiaAutoRenew.length === 0 &&
    !selection.storiaExpired &&
    selection.errorPortals.length === 0
  );
}

/** O stare de promovare contează doar dacă e pornită: true sau valoare > 0. */
export function promotionStateActive(
  valueBoolean: boolean | null,
  valueNumeric: number | null,
): boolean {
  if (valueBoolean === true) return true;
  if (typeof valueNumeric === "number" && valueNumeric > 0) return true;
  return false;
}

/** Ce știm despre promovările unei proprietăți (doar anunțuri publicate). */
export type PropertyPromotionInfo = {
  /** Anunțul e publicat pe Imobiliare.ro. */
  imobiliarePublished: boolean;
  /** Servicii Imobiliare.ro pornite pe acest anunț. */
  imobiliareActiveServices: string[];
  /** Flag „Promovat” pe portalurile cu `supports_promoted_flag`. */
  flagPromotions: { portalId: string; published: boolean; promoted: boolean }[];
};

export function propertyHasAnyPromotion(info: PropertyPromotionInfo): boolean {
  if (info.imobiliarePublished && info.imobiliareActiveServices.length > 0) return true;
  return info.flagPromotions.some((flag) => flag.published && flag.promoted);
}

/**
 * Potrivirea doar a tipului promovări (SAU între servicii).
 * Prelungirea și erorile se intersectează separat în matchingPropertyIds.
 */
export function propertyMatchesPromotion(
  info: PropertyPromotionInfo,
  selection: PromotionSelection,
): boolean {
  if (promotionSelectionIsEmpty(selection)) return true;
  if (
    selection.none &&
    !selection.any &&
    selection.imobiliareServices.length === 0 &&
    selection.flagPortals.length === 0
  ) {
    return !propertyHasAnyPromotion(info);
  }
  if (selection.any && propertyHasAnyPromotion(info)) return true;
  if (
    info.imobiliarePublished &&
    selection.imobiliareServices.some((service) => info.imobiliareActiveServices.includes(service))
  ) {
    return true;
  }
  return selection.flagPortals.some((portalId) =>
    info.flagPromotions.some(
      (flag) => flag.portalId === portalId && flag.published && flag.promoted,
    ),
  );
}

export type PromotionErrorRow = { property_id: string; portal_key: string; enabled: boolean; status: string };

/** SAU în fiecare tip, ȘI între tipuri; rezultatul precedă count/paginarea sub RLS. */
export function matchingPropertyIds(
  selection: PromotionSelection,
  infos: ReadonlyMap<string, PropertyPromotionInfo>,
  autoRenew: ReadonlyMap<string, boolean>,
  errors: readonly PromotionErrorRow[],
  allPropertyIds: readonly string[] = [],
  portalStateIds?: readonly string[],
  storiaExpiredIds?: readonly string[],
): string[] {
  const sets: Set<string>[] = [];
  if (selection.any || selection.none || selection.imobiliareServices.length || selection.flagPortals.length) {
    const emptyInfo: PropertyPromotionInfo = { imobiliarePublished: false, imobiliareActiveServices: [], flagPromotions: [] };
    const candidates = selection.none ? allPropertyIds : [...infos.keys()];
    sets.push(new Set(candidates.filter((id) => propertyMatchesPromotion(infos.get(id) ?? emptyInfo, selection))));
  }
  if (selection.storiaAutoRenew.length) {
    sets.push(new Set([...autoRenew].filter(([, value]) => selection.storiaAutoRenew.includes(value)).map(([id]) => id)));
  }
  if (selection.storiaExpired) {
    sets.push(new Set(storiaExpiredIds ?? []));
  }
  if (selection.errorPortals.length || portalStateIds !== undefined) {
    sets.push(new Set([...(portalStateIds ?? []), ...errors.filter((row) => row.enabled && row.status === "error" && selection.errorPortals.includes(row.portal_key)).map((row) => row.property_id)]));
  }
  const [first, ...rest] = sets;
  return first ? [...first].filter((id) => rest.every((set) => set.has(id))) : [];
}

/** Rândurile brute din DB folosite la construirea informației de promovare. */
export type PromotionRows = {
  listings: { property_id: string; portal: string; status: string }[];
  states: {
    property_id: string;
    promotion_id: string;
    value_boolean: boolean | null;
    value_numeric: number | null;
  }[];
  publications: { property_id: string; portal_key: string; enabled: boolean; promoted: boolean | null }[];
};

/** Stările de listing care înseamnă „anunțul e live pe portal”. */
export const PUBLISHED_LISTING_STATUSES = ["published", "updated"] as const;

/** Construiește informația de promovare per proprietate (doar anunțuri publicate). */
export function buildPromotionInfos(rows: PromotionRows): Map<string, PropertyPromotionInfo> {
  const infos = new Map<string, PropertyPromotionInfo>();
  const ensure = (propertyId: string): PropertyPromotionInfo => {
    let existing = infos.get(propertyId);
    if (!existing) {
      existing = { imobiliarePublished: false, imobiliareActiveServices: [], flagPromotions: [] };
      infos.set(propertyId, existing);
    }
    return existing;
  };
  const publishedPortals = new Map<string, Set<string>>();
  for (const listing of rows.listings) {
    if (!(PUBLISHED_LISTING_STATUSES as readonly string[]).includes(listing.status)) continue;
    let set = publishedPortals.get(listing.property_id);
    if (!set) {
      set = new Set();
      publishedPortals.set(listing.property_id, set);
    }
    set.add(listing.portal);
  }
  for (const state of rows.states) {
    if (!promotionStateActive(state.value_boolean, state.value_numeric)) continue;
    if (!publishedPortals.get(state.property_id)?.has("imobiliare_ro")) continue;
    const propertyInfo = ensure(state.property_id);
    propertyInfo.imobiliarePublished = true;
    if (!propertyInfo.imobiliareActiveServices.includes(state.promotion_id)) {
      propertyInfo.imobiliareActiveServices.push(state.promotion_id);
    }
  }
  for (const publication of rows.publications) {
    const published =
      publishedPortals.get(publication.property_id)?.has(publication.portal_key) === true;
    const propertyInfo = ensure(publication.property_id);
    const existing = propertyInfo.flagPromotions.find((f) => f.portalId === publication.portal_key);
    if (existing) {
      existing.published = existing.published || published;
      existing.promoted = true;
    } else {
      propertyInfo.flagPromotions.push({
        portalId: publication.portal_key,
        published,
        promoted: true,
      });
    }
  }
  // Anunțurile publicate pe Imobiliare.ro fără promovări active trebuie să
  // existe în mapă (pentru „Fără promovare” și pentru etichete goale).
  for (const [propertyId, portals] of publishedPortals) {
    const propertyInfo = ensure(propertyId);
    if (portals.has("imobiliare_ro")) propertyInfo.imobiliarePublished = true;
  }
  return infos;
}

/** Etichetele „Promovat” afișate pe rândul din listă (ex. „Imobiliare.ro · Top Listing”). */
export type PropertyPromotionBadge = { portalId: string; label: string };

export function promotionBadgesFor(info: PropertyPromotionInfo): PropertyPromotionBadge[] {
  const badges: PropertyPromotionBadge[] = [];
  if (info.imobiliarePublished) {
    const definitions = manageableImobiliarePromotions();
    for (const service of info.imobiliareActiveServices) {
      const definition = definitions.find((d) => d.id === service);
      badges.push({
        portalId: "imobiliare_ro",
        label: `${portalDisplayName("imobiliare_ro")} · ${definition?.label ?? service}`,
      });
    }
  }
  for (const flag of info.flagPromotions) {
    if (flag.published && flag.promoted) {
      badges.push({ portalId: flag.portalId, label: `${portalDisplayName(flag.portalId)} · Promovat` });
    }
  }
  return badges;
}

/** Rândurile pentru „Prelungire automată” Storia (bifa vizibilă pe card). */
export type StoriaAutoRenewRows = {
  properties: { id: string; storia_auto_renew: boolean | null }[];
  /** portal_publications Storia cu enabled = true. */
  selectedPropertyIds: string[];
  listings: { property_id: string; status: string; external_id: string | null }[];
  agencyDefault: boolean;
};

/**
 * Valoarea efectivă a prelungirii automate per proprietate, doar pentru
 * proprietățile la care bifa e vizibilă (Storia selectat sau anunț publicat /
 * în procesare). Celelalte lipsesc din mapă.
 */
export function storiaAutoRenewValues(rows: StoriaAutoRenewRows): Map<string, boolean> {
  const selected = new Set(rows.selectedPropertyIds);
  const listingsByProperty = new Map<string, StoriaAutoRenewRows["listings"]>();
  for (const listing of rows.listings) {
    const list = listingsByProperty.get(listing.property_id) ?? [];
    list.push(listing);
    listingsByProperty.set(listing.property_id, list);
  }
  const out = new Map<string, boolean>();
  for (const property of rows.properties) {
    const visible =
      selected.has(property.id) ||
      (listingsByProperty.get(property.id) ?? []).some((l) =>
        storiaAutoRenewVisible({ selected: false, listingStatus: l.status, externalId: l.external_id }),
      );
    if (!visible) continue;
    out.set(property.id, effectiveStoriaAutoRenew(property.storia_auto_renew, rows.agencyDefault));
  }
  return out;
}

export function parsePromotionValues(value: string): string[] {
  return value.split(",").map((v) => v.trim()).filter(Boolean);
}

export function serializePromotionValues(values: string[]): string {
  return [...new Set(values)].join(",");
}

/**
 * Comutarea unei valori: „Orice promovare” și „Fără promovare” sunt exclusive
 * față de serviciile concrete; serviciile se combină liber între ele.
 */
export function togglePromotionValue(current: string[], value: string): string[] {
  const independent = (v: string) => /:(published|unpublished|error)$/.test(v) || v === STORIA_AUTO_RENEW_ON || v === STORIA_AUTO_RENEW_OFF || v === STORIA_EXPIRED;
  const special = value === PROMOTION_FILTER_ANY || value === PROMOTION_FILTER_NONE;
  if (current.includes(value)) return current.filter((v) => v !== value);
  if (independent(value)) return [...current, value];
  if (special) return [...current.filter(independent), value];
  return [...current.filter((v) => v !== PROMOTION_FILTER_ANY && v !== PROMOTION_FILTER_NONE), value];
}

/** Textul alegerii, folosit în buton și în pastila filtrului activ. */
export function promotionFilterLabel(value: string, groups: PromotionFilterGroup[]): string {
  const values = parsePromotionValues(value);
  if (values.length === 0) return "Oricare";
  const labels = values.map((v) => {
    if (v === PROMOTION_FILTER_ANY) return "Orice promovare";
    if (v === PROMOTION_FILTER_NONE) return "Fără promovare";
    for (const group of groups) {
      const option = group.options.find((o) => o.value === v);
      if (option) return v.endsWith(":error") ? `Erori · ${group.chipName ?? group.portalName}` : `${group.chipName ?? group.portalName} · ${option.label}`;
    }
    return v;
  });
  if (labels.length <= 2) return labels.join(", ");
  return `${labels[0]} +${labels.length - 1}`;
}


/** Canonical selection; legacy portal and promotion values merge without losing conditions. */
export function unifiedPortalValues(portal = "all", promotion = ""): string[] {
  return [...new Set([...parsePromotionValues(portal), ...parsePromotionValues(promotion)])].filter((v) => v !== "all" && !v.startsWith("facebook_catalog:"));
}
export function serializePortalValues(values: string[]): string {
  return serializePromotionValues(values) || "all";
}
