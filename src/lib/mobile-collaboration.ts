// Colaborare pe telefon — partea fără server: ce primește aplicația din răspunsurile funcțiilor site-ului.
// Fiecare formă numește câmpurile pe rând: un câmp nou al site-ului nu ajunge pe telefon până nu e adăugat aici.
import { COLLAB_REPORT_DETAILS_MAX, COLLAB_REPORT_REASONS, COLLAB_STATUSES, COLLAB_STATUS_LABELS, collaborationFiltersSchema, type CollaborationFilters, type CollaborationOffer, type CollaborationProposal, type CollaborationProposalDetail, type CollaborationProposalStatus } from "@/lib/collaboration";
import type { CollaborationImportResult, CollaborationImportState } from "@/lib/collaboration-import";
import { propertyTypeLabels, transactionLabels } from "@/lib/labels";
import { PARTNER_OFFERS_PAGE_SIZE, nextPartnerOfferOffset } from "@/lib/partner-offers";
import { placeChoiceSchema, type PlaceChoice, type SearchPlaceOption } from "@/lib/search-places";

export const MOBILE_COLLAB_INTRO = "Proprietăți deschise spre colaborare de alte agenții Habitoo. Propui un client, comunicați direct, comisionul de colaborare este cel afișat de agenția care deține mandatul.";
/** Textul de pe site pentru agenția care a ieșit din rețea: ofertele dispar, discuțiile în curs rămân. */
export const MOBILE_COLLAB_NOT_PARTICIPATING = {
  title: "Agenția ta nu participă la Colaborare Habitoo",
  text: "Ofertele partenere nu sunt disponibile, iar proprietățile tale nu mai apar la celelalte agenții. Propunerile începute rămân aici, ca să poți continua discuțiile. Poți reactiva participarea de pe site, din Setări → Agenție.",
};
/** IP4: agenția demonstrativă nu poate porni colaborarea, deci nu este trimisă la Setări. */
export const MOBILE_COLLAB_REVIEW_DEMO = {
  title: "Colaborarea este oprită în agenția demonstrativă",
  text: "Aceasta este o agenție demonstrativă, cu date de exemplu. Ofertele agențiilor reale nu se văd aici, iar anunțurile ei nu apar la agențiile reale.",
};
export const MOBILE_COLLAB_IMPORT_UNCONFIRMED = "Confirmă importul ofertei în portofoliu.";
export const MOBILE_COLLAB_CLIENT_MISSING = "Clientul ales nu mai există sau nu îl poți vedea.";
export const MOBILE_COLLAB_OFFER_GONE = "Oferta nu mai este disponibilă pentru colaborare.";
export const MOBILE_COLLAB_CLIENTS_LIMIT = 40;

export const MOBILE_COLLAB_SORTS = [
  { value: "newest", label: "Cele mai noi" },
  { value: "price-asc", label: "Preț crescător" },
  { value: "price-desc", label: "Preț descrescător" },
  { value: "commission-desc", label: "Comision descrescător" },
];
export const MOBILE_COLLAB_TRANSACTIONS = [
  { value: "all", label: "Vânzare și închiriere" },
  { value: "sale", label: "Vânzare" },
  { value: "rent", label: "Închiriere" },
];

/** Culorile stărilor, ca pe site. */
export const MOBILE_COLLAB_TONES: Record<CollaborationProposalStatus, "info" | "success" | "primary" | "danger" | "neutral"> = {
  pending: "info", accepted: "success", viewing: "primary", declined: "danger", closed: "neutral",
};

const iso = (value: string) => new Date(value).toISOString();
const place = (o: Pick<CollaborationOffer, "district" | "city" | "county">) => [o.district, o.city, o.county].filter(Boolean).join(", ") || "Locație nespecificată";

export type MobileCollabFilters = {
  q?: string | undefined; places?: string[] | undefined; propertyType?: string | undefined; transaction?: "all" | "sale" | "rent" | undefined;
  priceMin?: number | null | undefined; priceMax?: number | null | undefined; roomsMin?: number | null | undefined; surfaceMin?: number | null | undefined;
  agencyId?: string | undefined; sort?: "newest" | "price-asc" | "price-desc" | "commission-desc" | undefined; offset?: number | undefined;
};

export class CollabFilterProblem extends Error {}

/** Locurile alese pe telefon (valorile primite în prezentare) → alegerile site-ului; o valoare stricată e refuzată, nu ignorată. */
export function mobileCollabPlaces(tokens: string[] | undefined): PlaceChoice[] | undefined {
  if (!tokens?.length) return undefined;
  return tokens.map((token) => {
    try {
      return placeChoiceSchema.parse(JSON.parse(token));
    } catch {
      throw new CollabFilterProblem("Locul ales nu mai este valabil. Alege-l din nou.");
    }
  });
}

/** Filtrele telefonului → cererea paginii web, trecută prin validarea ei; mereu paginile de 24 ale site-ului. */
export function mobileCollabFilters(input: MobileCollabFilters): CollaborationFilters {
  const parsed = collaborationFiltersSchema.safeParse({
    q: input.q?.trim() || undefined,
    places: mobileCollabPlaces(input.places),
    propertyType: input.propertyType || undefined,
    transaction: input.transaction,
    priceMin: input.priceMin ?? null,
    priceMax: input.priceMax ?? null,
    roomsMin: input.roomsMin ?? null,
    surfaceMin: input.surfaceMin ?? null,
    agencyId: input.agencyId,
    sort: input.sort,
    offset: input.offset ?? 0,
    limit: PARTNER_OFFERS_PAGE_SIZE,
  });
  if (!parsed.success) throw new CollabFilterProblem("Filtrele nu sunt valide. Verifică-le și încearcă din nou.");
  return parsed.data;
}

export function toMobileCollabOverview(facets: { places: SearchPlaceOption[]; types: string[]; participating: boolean; agencies: { id: string; name: string }[]; reviewDemo?: boolean }) {
  return {
    participating: facets.participating,
    notice: facets.participating ? null : facets.reviewDemo ? MOBILE_COLLAB_REVIEW_DEMO : MOBILE_COLLAB_NOT_PARTICIPATING,
    intro: MOBILE_COLLAB_INTRO,
    types: facets.types.map((value) => ({ value, label: propertyTypeLabels[value] ?? value })),
    transactions: MOBILE_COLLAB_TRANSACTIONS,
    sorts: MOBILE_COLLAB_SORTS,
    agencies: facets.agencies.map((a) => ({ id: a.id, name: a.name })),
    places: facets.places.map((p) => ({ value: p.value, label: p.label, count: p.count })),
  };
}

function offerBase(o: CollaborationOffer) {
  return {
    id: o.id,
    title: o.title,
    price: o.price,
    currency: o.currency,
    typeLabel: propertyTypeLabels[o.propertyType] ?? o.propertyType,
    transactionLabel: transactionLabels[o.transactionKind] ?? null,
    rooms: o.rooms || null,
    surface: o.surface || null,
    place: place(o),
    commissionPercent: o.collabCommissionPercent,
    agencyName: o.agencyName,
  };
}

export function toMobileCollabOfferPage(page: { offers: CollaborationOffer[]; total: number }, offset: number, imports: Record<string, unknown>) {
  return {
    offers: page.offers.map((o) => ({
      ...offerBase(o),
      agencyLogoUrl: o.agencyLogoUrl ?? null,
      photoUrl: o.coverUrl,
      imported: Boolean(imports[o.id]),
      myProposals: o.myProposalCount,
    })),
    total: page.total,
    nextOffset: nextPartnerOfferOffset(offset + page.offers.length, page.total) ?? null,
  };
}

export function toMobileCollabImport(state: CollaborationImportState) {
  return { propertyId: state.propertyId, reference: state.reference, importedByName: state.importedByName, importedByMe: state.importedByMe, importedAt: iso(state.importedAt), canOpen: state.canOpen };
}

/** Rezultatul importului; la un import deja făcut, anunțul se poate deschide doar de cel care l-a făcut, ca pe site. */
export function toMobileCollabImportResult(r: CollaborationImportResult) {
  return { ...toMobileCollabImport({ propertyId: r.propertyId, reference: r.reference, importedByName: r.importedByName, importedByMe: r.importedByMe, importedAt: r.importedAt, canOpen: r.created || r.importedByMe }), created: r.created, photos: r.photos };
}

/** Fișa ofertei: exact rândurile din fereastra de pe site. Fără date de contact, proprietar sau agent al agenției sursă. */
export function toMobileCollabOffer(o: CollaborationOffer, imported: CollaborationImportState | null) {
  return {
    ...offerBase(o),
    images: o.images,
    bathrooms: o.bathrooms || null,
    floor: o.floor,
    buildYear: o.buildYear || null,
    reference: o.reference,
    terms: o.collabTerms?.trim() || null,
    description: o.description?.trim() || null,
    imported: imported ? toMobileCollabImport(imported) : null,
  };
}

export function toMobileCollabProposal(p: CollaborationProposal) {
  return {
    id: p.id,
    propertyTitle: p.propertyTitle,
    propertyCity: p.propertyCity,
    propertyPrice: p.propertyPrice,
    propertyCurrency: p.propertyCurrency,
    commissionPercent: p.collabCommissionPercent,
    status: p.status,
    statusLabel: COLLAB_STATUS_LABELS[p.status] ?? p.status,
    statusTone: MOBILE_COLLAB_TONES[p.status] ?? ("neutral" as const),
    clientLabel: p.clientLabel,
    message: p.message?.trim() || null,
    createdAt: iso(p.createdAt),
    updatedAt: iso(p.updatedAt),
    ownerAgencyName: p.ownerAgencyName,
    requesterAgencyName: p.requesterAgencyName,
    requesterAgentName: p.requesterAgentName,
    direction: p.direction,
    messageCount: p.messageCount,
    photoUrl: p.coverUrl,
  };
}

export function toMobileCollabProposals(lists: { outgoing: CollaborationProposal[]; incoming: CollaborationProposal[] }) {
  return {
    outgoing: lists.outgoing.map(toMobileCollabProposal),
    incoming: lists.incoming.map(toMobileCollabProposal),
    incomingPending: lists.incoming.filter((p) => p.status === "pending").length,
  };
}

/** Discuția unei propuneri. Legătura cu contactul sau lead-ul agenției solicitante nu ajunge pe telefon. */
export function toMobileCollabThread(d: CollaborationProposalDetail) {
  return {
    ...toMobileCollabProposal(d),
    messages: d.messages.map((m) => ({ id: m.id, body: m.body, createdAt: iso(m.createdAt), senderName: m.senderName, agencyName: m.agencyName, mine: m.mine })),
    canChangeStatus: d.canChangeStatus,
    statuses: COLLAB_STATUSES.map((value) => ({ value, label: COLLAB_STATUS_LABELS[value] })),
    moderation: { ...d.moderation, reasons: COLLAB_REPORT_REASONS.map(({ value, label }) => ({ value, label })), detailsMax: COLLAB_REPORT_DETAILS_MAX },
  };
}

/** Numele trimis agenției sursă: doar numele clientului, ca pe site. */
export function collabClientLabel(row: { first_name?: string | null; last_name?: string | null; name?: string | null }): string {
  return ("name" in row && row.name != null ? row.name : `${row.first_name ?? ""} ${row.last_name ?? ""}`).replace(/\s+/g, " ").trim();
}
