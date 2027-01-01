/**
 * Mapper pur (fără DB, fără rețea) între modelul Habitoo și formatul feedului
 * public pentru portaluri imobiliare. Compatibil, unde este util, cu structura
 * documentată public de ImmoFlux; câmpurile inexistente în Habitoo rămân null.
 */
import { mediaLinkError, normalizeMediaLink, type MediaLinkKind } from "@/lib/property-media/links";
import type { Tables } from "@/integrations/supabase/types";
import { publicLocation } from "@/lib/geo";
import { watermarkUrlSuffix } from "@/lib/watermark";
import { landTypeOptions } from "@/lib/property-taxonomy";

import { commissionSinglePercent, effectiveCommission, type AgencyCommissionDefaults, type CommissionTransaction } from "@/lib/property-commission";
import { vatIncluded } from "@/lib/price-vat";
export type PropertyRow = Tables<"properties">;
export type PropertyImageRow = Tables<"property_images">;
export type ProfileRow = Tables<"profiles">;

export type FeedImage = {
  src: string;
  tip: string;
  pozitie: number;
  modificata: string | null;
  alt: string | null;
  width: number | null;
  height: number | null;
};

export type FeedAgent = {
  idstr: string;
  nume: string;
  email: string | null;
  telefon: string | null;
  functie: string | null;
  poza: string | null;
  activ: boolean;
};

/** Comisionul efectiv al ofertei pe o tranzacție: textul introdus și procentul, când textul este clar un singur procent. */
export type FeedCommission = { text: string; procent: number | null };

export type FeedProperty = {
  ansamblu_id: string | null;
  piata: 'primara' | 'secundara' | null;
  idnum: number | null;
  idstr: string;
  alias: string;
  agent: string | null;
  agent_id: string | null;
  dataadaugare: string | null;
  datamodificare: string | null;
  adresa: string | null;
  titlu: { ro: string; en: string | null };
  descriere: { ro: string | null; en: string | null };
  vecinatati: string[];
  utilitati: string[];
  finisaje: string[];
  dotari: string[];
  altedetaliizona: string | null;
  pretnegociabil: boolean;
  longitudine: number | null;
  latitudine: number | null;
  tiplocuinta: string | null;
  tipimobil: string | null;
  tipteren: string | null;
  clasificareteren: string | null;
  nrfronturistradale: number | null;
  frontstradal: number | null;
  latimedrumacces: number | null;
  suprafatateren: number | null;

  nrcamere: number | null;
  nrdormitoare: number | null;
  nrbucatarii: number | null;
  etaj: number | null;
  tipcompartimentare: string | null;
  suprafatautila: number | null;
  confort: string | null;
  suprafataconstruita: number | null;
  anconstructie: number | null;
  nrbai: number | null;
  nrnivele: number | null;
  nrbalcoane: number | null;
  nrgaraje: number | null;
  stadiuconstructie: string | null;
  structurarezistenta: string | null;
  status: string;
  localitate: string | null;
  judet: string | null;
  zona: string | null;
  strada: string | null;
  numarstradal: string | null;
  cod_siruta_judet: number | null;
  cod_siruta_uat: number | null;
  cod_siruta_localitate: number | null;
  caroiaj: string | null;
  devanzare: boolean;
  deinchiriere: boolean;
  monedavanzare: string | null;
  monedainchiriere: string | null;
  pretvanzare: number | null;
  pretinchiriere: number | null;
  pretfaratva: number | null;
  tvainclus: boolean | null;
  comisioncumparator: string | null;
  /** Doar în feedul portalului Imobiliare Militari; absente în rest. */
  comision_vanzare?: FeedCommission | null;
  comision_inchiriere?: FeedCommission | null;
  referintaexterna: string | null;
  images: FeedImage[];
  publicare: boolean;
  top: boolean;
  pole: boolean;
  custom1: string | null;
  custom2: string | null;
  portals: string[];
  tip: string | null;
  suprafata_value: number | null;
  incalzire_value: string | null;
  mobilare_value: string | null;
  /** Nume ImmoFlux pentru aceeași sursă ca `mobilare_value` (properties.furnishing). */
  mobilat_value: string | null;
  parcare_value: string | null;
  balcon_value: boolean | null;
  /** Nume ImmoFlux pentru aceeași sursă ca `utilitati` (properties.utilities). */
  utilitati_values: string[];
  /** Nume ImmoFlux pentru aceeași sursă ca `dotari` (properties.features). */
  dotari_values: string[];
  stadiuconstructie_value: string | null;
  tipconstructie_value: string | null;
  starefinisaje_value: string | null;
  bucatarie_values: string[];
  eficienta_energetica: string | null;
  consum_specific: number | null;
  indice_emisii: number | null;
  consum_energie_regenerabila: number | null;
  energy: {
    clasa: string | null;
    consum: number | null;
    emisii: number | null;
  };
  url: string | null;
  /** Link video (YouTube/Vimeo), doar valid. */
  video_url: string | null;
  /** Link tur virtual, doar valid. */
  tur_virtual_url: string | null;
  /** URL-ul pozei marcate releveu (rămâne și în `images`). */
  releveu: string | null;
  /** Nu moștenește setarea de preț ascuns a ansamblului. */
  pret_la_cerere: boolean;
};

/** Statusurile Habitoo care pot apărea în feedul public. */
export const FEED_PUBLIC_STATUSES = ["active", "reserved", "negotiation"] as const;

export function isPropertyFeedEligible(
  p: Pick<PropertyRow, "publish_status" | "deleted_at" | "status">,
): boolean {
  if (p.deleted_at) return false;
  if (p.publish_status !== "published") return false;
  return (FEED_PUBLIC_STATUSES as readonly string[]).includes(p.status);
}

function numericId(reference: string | null): number | null {
  if (!reference) return null;
  const digits = reference.replace(/\D+/g, "");
  if (!digits) return null;
  const value = Number(digits);
  return Number.isSafeInteger(value) ? value : null;
}

/** URL public stabil pentru o imagine din feed (proxy semnat server-side). */
export function feedImageUrl(baseUrl: string, imageId: string, watermark?: string | null): string {
  return `${baseUrl.replace(/\/$/, "")}/api/public/sites/v1/media/${imageId}${watermarkUrlSuffix(watermark)}`;
}

/** URL public stabil al ofertei pe site: /oferta/{propertyId}. */
export function offerUrl(publicSiteUrl: string, propertyId: string, slug?: string | null): string {
  return `${publicSiteUrl.replace(/\/$/, "")}/oferta/${slug || propertyId}`;
}

export function mapImage(image: PropertyImageRow, baseUrl: string, watermark?: string | null): FeedImage {
  return {
    src: feedImageUrl(baseUrl, image.id, watermark),
    tip: image.is_primary ? "principala" : "galerie",
    pozitie: image.position ?? 0,
    modificata: image.updated_at ?? null,
    alt: image.alt ?? null,
    width: image.width ?? null,
    height: image.height ?? null,
  };
}

export function isImageFeedEligible(image: PropertyImageRow): boolean {
  return image.include_in_publish === true && image.is_confidential !== true;
}

/** URL https absolut lăsat neschimbat; altfel null. */
export function httpsUrlOrNull(value: string | null | undefined): string | null {
  const v = value?.trim();
  if (!v) return null;
  try {
    return new URL(v).protocol === "https:" ? v : null;
  } catch {
    return null;
  }
}

/** Poza agentului: URL https existent ca atare, altfel ruta publică stabilă. */
export function agentPhotoUrl(
  profile: Pick<ProfileRow, "id" | "avatar_url">,
  baseUrl?: string,
): string | null {
  const raw = profile.avatar_url?.trim();
  if (!raw) return null;
  const https = httpsUrlOrNull(raw);
  if (https) return https;
  if (!baseUrl) return null;
  return `${baseUrl.replace(/\/$/, "")}/api/public/sites/v1/media/agent/${profile.id}`;
}

export function agencyLogoFeedUrl(organizationId: string, hasLogo: boolean, baseUrl: string) {
  return hasLogo
    ? `${baseUrl.replace(/\/$/, "")}/api/public/sites/v1/media/agency/${organizationId}`
    : null;
}

export function mapAgent(profile: ProfileRow, baseUrl?: string): FeedAgent {
  return {
    idstr: profile.id,
    nume: profile.full_name,
    email: profile.email ?? null,
    telefon: profile.phone ?? null,
    functie: profile.job_title ?? null,
    poza: agentPhotoUrl(profile, baseUrl),
    activ: profile.is_active,
  };
}

export type MapPropertyOptions = {
  /** Origin absolut HTTPS pentru URL-urile de imagine (ex. https://crm.habitoo.ro). */
  baseUrl: string;
  /** Origin absolut al site-ului public, pentru linkul /oferta/{id}. */
  publicSiteUrl?: string;
  images?: PropertyImageRow[];
  agent?: Pick<ProfileRow, "id" | "full_name"> | null;
  /**
   * Portalurile pentru care oferta are publicare activă în modelul generic
   * `portal_publications`. Se combină cu tagurile legacy `portal:<nume>`.
   */
  portalKeys?: string[];
  /** Amprenta watermark-ului agenției (`watermarkFingerprint`); lipsă = adresă fără amprentă. */
  watermark?: string | null;
  /**
   * Prezent doar pentru portalurile care primesc comisionul ofertei (`feedCommissionPortal`):
   * implicitele agenției, citite o singură dată pe cerere. Lipsă = câmpurile de comision nu apar.
   * `agencyChangedAt` (doar portalurile din `feedCommissionSignalPortal`): ultima modificare a agenției;
   * o ofertă fără comision propriu depinde de implicit, deci `datamodificare` nu poate fi mai veche.
   */
  commission?: { agency: AgencyCommissionDefaults | null; agencyChangedAt?: string | null };
};

/** Portalurile al căror feed primește comisionul exact al ofertei. */
const COMMISSION_FEED_PORTALS: readonly string[] = ["imobiliaremilitari", "clickimob"];
export function feedCommissionPortal(portal: string | null | undefined): boolean {
  return !!portal && COMMISSION_FEED_PORTALS.includes(portal);
}

/** Portalurile pentru care schimbarea implicitului agenției împinge `datamodificare` a ofertelor care îl folosesc. */
const COMMISSION_SIGNAL_PORTALS: readonly string[] = ["clickimob"];
export function feedCommissionSignalPortal(portal: string | null | undefined): boolean {
  return !!portal && COMMISSION_SIGNAL_PORTALS.includes(portal);
}

/** `datamodificare` pentru portal: data ofertei sau, la ofertă fără comision propriu, data agenției dacă e mai nouă. */
function commissionAwareModified(p: PropertyRow, commission: MapPropertyOptions["commission"]): string | null {
  const own = p.updated_at ?? null;
  const agency = commission?.agencyChangedAt ?? null;
  if (!agency || (p.commission ?? "").trim() !== "") return own;
  const agencyTime = Date.parse(agency);
  if (!Number.isFinite(agencyTime)) return own;
  return own && Date.parse(own) >= agencyTime ? own : agency;
}

function feedCommission(p: PropertyRow, agency: AgencyCommissionDefaults | null, transaction: CommissionTransaction): FeedCommission | null {
  const effective = effectiveCommission(p, agency, transaction);
  return effective ? { text: effective.value, procent: commissionSinglePercent(effective.value) } : null;
}

/** Finisajele publicabile, adunate din grupurile de checkbox ale formularului. */
function finishes(p: PropertyRow): string[] {
  return [
    ...(p.insulation ?? []),
    ...(p.wall_finishes ?? []),
    ...(p.floor_finishes ?? []),
    ...(p.windows ?? []),
    ...(p.blinds ?? []),
    ...(p.shutters ?? []),
    ...(p.entry_door ?? []),
    ...(p.interior_doors ?? []),
  ];
}

/** Dotările publicabile (features legacy + grupurile noi din formular). */
function amenities(p: PropertyRow): string[] {
  return [
    ...new Set([
      ...(p.features ?? []),
      ...(p.additional_spaces ?? []),
      ...(p.kitchen_features ?? []),
      ...(p.metering ?? []),
      ...(p.appliances ?? []),
      ...(p.building_amenities ?? []),
      ...(p.street_arrangement ?? []),
      ...(p.views ?? []),
      ...(p.misc_features ?? []),
      ...(p.cooling_systems ?? []),
    ]),
  ];
}

function validMediaLink(raw: string | null | undefined, kind: MediaLinkKind): string | null {
  const v = normalizeMediaLink(raw);
  return v && !mediaLinkError(v, kind) ? v : null;
}

/** Tipul terenului din fișă, doar dacă este o valoare din nomenclator. */
function landType(value: string | null): string | null {
  return value && (landTypeOptions as readonly string[]).includes(value) ? value : null;
}

export function mapPropertyToFeed(p: PropertyRow, options: MapPropertyOptions): FeedProperty {
  const isRent = p.transaction_kind === "rent";
  // O proprietate poate fi simultan de vânzare și de închiriere; feedul trimite
  // ambele seturi de preț/monedă pe aceeași intrare, iar portalul decide
  // câte rânduri generează din ele. Datele vechi (fără `for_sale`/`for_rent`)
  // sunt interpretate din `transaction_kind`.
  const forSale = p.for_sale ?? !isRent;
  const forRent = p.for_rent ?? isRent;
  const salePrice = p.sale_price ?? (isRent ? null : (p.price ?? null));
  const rentPrice = p.rent_price ?? (isRent ? (p.price ?? null) : null);
  const saleCurrency = p.sale_currency ?? (isRent ? null : (p.currency ?? null));
  const rentCurrency = p.rent_currency ?? (isRent ? (p.currency ?? null) : null);
  const images = (options.images ?? [])
    .filter(isImageFeedEligible)
    .sort((a, b) =>
      a.is_primary === b.is_primary ? (a.position ?? 0) - (b.position ?? 0) : a.is_primary ? -1 : 1,
    )
    .map((img) => mapImage(img, options.baseUrl, options.watermark));

  const floorPlan = (options.images ?? []).find((img) => img.is_floor_plan === true && isImageFeedEligible(img));
  // Coordonatele publicate respectă setarea de precizie a locației.
  const location = publicLocation(p);
  const feedCoords = location.coords;

  const isLand = p.property_type === "land";
  const isResidential = ["apartment", "studio", "house", "villa"].includes(p.property_type);

  return {
    idnum: numericId(p.reference),
    ansamblu_id: p.development_id ?? null,
    piata: p.market === 'primary' ? 'primara' : p.market === 'secondary' ? 'secundara' : null,
    idstr: p.reference ?? p.id,
    alias: `oferta-${p.id}`,
    agent: options.agent?.full_name ?? null,
    agent_id: p.assigned_to ?? null,
    dataadaugare: p.created_at ?? null,
    datamodificare: commissionAwareModified(p, options.commission),
    adresa: location.address,
    titlu: { ro: p.title, en: null },
    descriere: { ro: p.description ?? null, en: null },
    vecinatati: [],
    utilitati: p.utilities ?? [],
    finisaje: finishes(p),
    dotari: amenities(p),
    altedetaliizona: p.district ?? null,
    pretnegociabil: Boolean(p.negotiable),
    longitudine: feedCoords?.lng ?? null,
    latitudine: feedCoords?.lat ?? null,
    tiplocuinta: isResidential ? p.property_type : null,
    tipimobil: p.property_type,
    tipteren: isLand ? (landType(p.destination) ?? p.category ?? null) : null,
    clasificareteren: isLand ? (p.category ?? null) : null,
    // Terenuri: frontul stradal vine din fișă; numărul de fronturi și lățimea
    // drumului de acces nu au coloane și rămân null.
    nrfronturistradale: null,
    frontstradal: isLand ? (p.street_frontage ?? null) : null,
    latimedrumacces: null,
    suprafatateren: p.land_surface ?? null,

    nrcamere: p.rooms ?? null,
    nrdormitoare: p.bedrooms ?? null,
    nrbucatarii: p.kitchens ?? null,
    etaj: p.floor ?? null,
    tipcompartimentare: p.layout ?? null,
    suprafatautila: p.usable_surface ?? null,
    confort: p.comfort ?? null,
    suprafataconstruita: p.built_surface ?? null,
    anconstructie: p.build_year ?? null,
    nrbai: p.bathrooms ?? null,
    nrnivele: p.building_floors ?? null,
    nrbalcoane: p.balconies ?? null,
    nrgaraje: p.garages ?? null,
    stadiuconstructie: p.construction_stage ?? null,
    structurarezistenta: p.building_structure ?? null,
    status: p.status,
    localitate: p.city ?? null,
    judet: p.county ?? null,
    zona: p.district ?? null,
    strada: location.street,
    numarstradal: location.street_number,
    cod_siruta_judet: p.county_siruta_code ?? null,
    cod_siruta_uat: p.uat_siruta_code ?? null,
    cod_siruta_localitate: p.locality_siruta_code ?? null,
    caroiaj: null,
    devanzare: forSale,
    deinchiriere: forRent,
    monedavanzare: forSale ? saleCurrency : null,
    monedainchiriere: forRent ? rentCurrency : null,
    pretvanzare: forSale ? salePrice : null,
    pretinchiriere: forRent ? rentPrice : null,
    // Nu se calculează un preț fără TVA din prețul afișat.
    pretfaratva: null,
    // TVA FINAL: `true` = preț final; `false` = butonul „+ TVA” apăsat, la preț se adaugă TVA. Niciodată `null`.
    tvainclus: vatIncluded(p),
    // `properties.commission` este comision intern (nepublic) → nu se expune.
    comisioncumparator: null,
    // Comisionul către client, doar pentru portalul care îl primește; comisionul de colaborare nu se trimite niciodată.
    ...(options.commission
      ? {
          comision_vanzare: forSale ? feedCommission(p, options.commission.agency, "sale") : null,
          comision_inchiriere: forRent ? feedCommission(p, options.commission.agency, "rent") : null,
        }
      : {}),
    referintaexterna: p.external_id ?? null,
    images,
    publicare: p.publish_status === "published",
    top: (p.tags ?? []).includes("top"),
    pole: (p.tags ?? []).includes("pole"),
    custom1: null,
    custom2: null,
    // Sursa principală: modelul generic `portal_publications` (publicare activă).
    // Compatibilitate: tagurile legacy `portal:<nume>`. Fără niciuna, lista e goală.
    portals: [
      ...new Set([
        ...(options.portalKeys ?? []),
        ...(p.tags ?? [])
          .filter((t) => t.startsWith("portal:"))
          .map((t) => t.slice("portal:".length)),
      ]),
    ],
    tip: p.property_type,
    suprafata_value: p.surface ?? null,
    incalzire_value: p.heating ?? p.heating_systems?.[0] ?? null,
    mobilare_value: p.furnishing ?? null,
    mobilat_value: p.furnishing ?? null,
    video_url: validMediaLink(p.video_url, "video"),
    tur_virtual_url: validMediaLink(p.virtual_tour_url, "virtual_tour"),
    releveu: floorPlan ? feedImageUrl(options.baseUrl, floorPlan.id, options.watermark) : null,
    pret_la_cerere: false,
    parcare_value: p.parking ?? null,
    balcon_value: typeof p.balcony === "boolean" ? p.balcony : null,
    utilitati_values: p.utilities ?? [],
    dotari_values: amenities(p),
    // Fără coloane echivalente în Habitoo → rămân null/goale, nu se derivează.
    stadiuconstructie_value: p.construction_stage ?? null,
    tipconstructie_value: p.building_type ?? null,
    starefinisaje_value: p.finish_state ?? null,
    bucatarie_values: p.kitchen_features ?? [],
    eficienta_energetica: null,
    consum_specific: null,
    indice_emisii: null,
    consum_energie_regenerabila: null,
    energy: { clasa: null, consum: null, emisii: null },
    url: options.publicSiteUrl ? offerUrl(options.publicSiteUrl, p.id, (p as { public_slug?: string | null }).public_slug) : null,
  };
}

export type PaginatedFeed<T> = {
  total: number;
  per_page: number;
  current_page: number;
  last_page: number;
  next_page_url: string | null;
  prev_page_url: string | null;
  from: number | null;
  to: number | null;
  data: T[];
};

export const FEED_DEFAULT_PER_PAGE = 50;
export const FEED_MAX_PER_PAGE = 200;

export function parsePagination(url: URL): { page: number; perPage: number } {
  const rawPage = Number(url.searchParams.get("page") ?? "1");
  const rawPerPage = Number(url.searchParams.get("per_page") ?? FEED_DEFAULT_PER_PAGE);
  const page = Number.isFinite(rawPage) && rawPage >= 1 ? Math.floor(rawPage) : 1;
  const perPage =
    Number.isFinite(rawPerPage) && rawPerPage >= 1
      ? Math.min(Math.floor(rawPerPage), FEED_MAX_PER_PAGE)
      : FEED_DEFAULT_PER_PAGE;
  return { page, perPage };
}

export function buildPaginatedFeed<T>(input: {
  data: T[];
  total: number;
  page: number;
  perPage: number;
  requestUrl: URL;
}): PaginatedFeed<T> {
  const { data, total, page, perPage, requestUrl } = input;
  const lastPage = Math.max(1, Math.ceil(total / perPage));
  const pageUrl = (p: number) => {
    const u = new URL(requestUrl.toString());
    u.searchParams.set("page", String(p));
    u.searchParams.set("per_page", String(perPage));
    return u.toString();
  };
  const from = total === 0 ? null : (page - 1) * perPage + 1;
  const to = total === 0 ? null : Math.min(page * perPage, total);
  return {
    total,
    per_page: perPage,
    current_page: page,
    last_page: lastPage,
    next_page_url: page < lastPage ? pageUrl(page + 1) : null,
    prev_page_url: page > 1 ? pageUrl(page - 1) : null,
    from,
    to: total === 0 ? null : Math.max(from ?? 0, Math.min(to ?? 0, total)),
    data,
  };
}

/** Fereastra acceptată pentru datele raportate de site (zile). */
export const VISIT_DATE_MAX_PAST_DAYS = 365;
export const VISIT_DATE_MAX_FUTURE_DAYS = 1;

/**
 * Validare reală de dată calendaristică (nu doar regex): `2026-99-99` este
 * respinsă, la fel și datele prea vechi sau din viitor îndepărtat.
 */
export function isVisitDateAcceptable(value: string, now: Date = new Date()): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime())) return false;
  if (parsed.toISOString().slice(0, 10) !== value) return false; // 2026-02-31 → invalid
  const today = new Date(`${now.toISOString().slice(0, 10)}T00:00:00.000Z`);
  const diffDays = Math.round((parsed.getTime() - today.getTime()) / 86_400_000);
  return diffDays <= VISIT_DATE_MAX_FUTURE_DAYS && diffDays >= -VISIT_DATE_MAX_PAST_DAYS;
}
