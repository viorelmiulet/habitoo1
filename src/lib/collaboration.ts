/**
 * Colaborare Habitoo — partea fără server: stări, etichete, formele datelor, validarea cererilor și textele
 * refuzurilor. Folosită de pagina web, de funcțiile de server și de aplicația de telefon.
 */
import { z } from "zod";
import { placeChoiceSchema } from "./search-places";

export type CollaborationProposalStatus =
  "pending" | "accepted" | "viewing" | "declined" | "closed";

export const COLLAB_STATUSES = ["pending", "accepted", "viewing", "declined", "closed"] as const satisfies readonly CollaborationProposalStatus[];

export const COLLAB_STATUS_LABELS: Record<CollaborationProposalStatus, string> = {
  pending: "În așteptare",
  accepted: "Acceptată",
  viewing: "Vizionare programată",
  declined: "Refuzată",
  closed: "Închisă",
};

/**
 * Statusuri de proprietate care pot fi oferite spre colaborare.
 * Condițiile de afișare a unei oferte sunt repetate în baza de date de `import_collaboration_offer` (CO1):
 * o schimbare aici se face și acolo.
 */
export const OFFERABLE_STATUSES = ["active", "reserved", "negotiation"] as const;

export const COLLAB_NO_AGENCY = "Colaborarea este disponibilă doar utilizatorilor unei agenții.";
export const COLLAB_NOT_PARTICIPATING = "Agenția ta nu participă la Colaborare Habitoo. Activează opțiunea din Setări → Agenție.";
export const COLLAB_OFFER_UNAVAILABLE = "Proprietatea nu este disponibilă pentru colaborare.";
export const COLLAB_CONTACT_FOREIGN = "Contactul selectat nu aparține agenției tale.";
export const COLLAB_LEAD_FOREIGN = "Lead-ul selectat nu aparține agenției tale.";
export const COLLAB_PROPOSAL_MISSING = "Propunerea nu există sau nu îți este accesibilă.";

export type CollaborationActor = {
  userId: string;
  organizationId: string;
  collaborationEnabled: boolean;
  collaborationDefaultCommissionPercent: number | null;
};

export function requireParticipation(actor: CollaborationActor) {
  if (!actor.collaborationEnabled) {
    throw new Error(COLLAB_NOT_PARTICIPATING);
  }
}

/** Legătura unei notificări de colaborare: pagina de pe site, cu propunerea la care se referă (telefonul o deschide direct). */
export const collaborationNotificationLink = (proposalId: string) => `/app/collaboration?propunere=${proposalId}`;

export type CollaborationOffer = {
  id: string;
  agencyId: string;
  reference: string | null;
  title: string;
  description: string | null;
  propertyType: string;
  transactionKind: string;
  status: string;
  price: number | null;
  currency: string;
  forSale: boolean;
  forRent: boolean;
  salePrice: number | null;
  rentPrice: number | null;
  rooms: number | null;
  bathrooms: number | null;
  surface: number | null;
  usableSurface: number | null;
  landSurface: number | null;
  floor: number | null;
  buildYear: number | null;
  city: string | null;
  county: string | null;
  district: string | null;
  features: string[];
  utilities: string[];
  collabCommissionPercent: number | null;
  collabTerms: string | null;
  agencyName: string;
  agencyCity: string | null;
  agencyLogoUrl?: string | null;
  updatedAt: string;
  coverUrl: string | null;
  images: string[];
  myProposalCount: number;
};

export const collaborationFiltersSchema = z
  .object({
    q: z.string().trim().max(120).optional(),
    places: z.array(placeChoiceSchema).optional(),
    city: z.string().trim().max(80).optional(),
    propertyType: z.string().trim().max(40).optional(),
    transaction: z.enum(["all", "sale", "rent"]).optional(),
    priceMin: z.number().nonnegative().nullable().optional(),
    priceMax: z.number().nonnegative().nullable().optional(),
    roomsMin: z.number().int().min(0).max(30).nullable().optional(),
    surfaceMin: z.number().nonnegative().nullable().optional(),
    limit: z.number().int().min(1).max(120).optional(),
    offset: z.number().int().nonnegative().optional(),
    agencyId: z.string().uuid().optional(),
    sort: z.enum(["newest", "price-asc", "price-desc", "commission-desc"]).optional(),
  })
  .default({});

export type CollaborationFilters = z.infer<typeof collaborationFiltersSchema>;

export const createCollaborationProposalSchema = z.object({
  propertyId: z.string().uuid(),
  contactId: z.string().uuid().nullable().optional(),
  leadId: z.string().uuid().nullable().optional(),
  clientLabel: z.string().trim().min(2).max(160),
  message: z.string().trim().max(2000).optional(),
});
export type CreateCollaborationProposalInput = z.infer<typeof createCollaborationProposalSchema>;

export const collaborationMessageSchema = z.object({ id: z.string().uuid(), body: z.string().trim().min(1).max(4000) });

export const collaborationStatusSchema = z.object({
  id: z.string().uuid(),
  status: z.enum(["pending", "accepted", "viewing", "declined", "closed"]),
});

export type CollaborationProposal = {
  id: string;
  propertyId: string;
  propertyTitle: string;
  propertyCity: string | null;
  propertyPrice: number | null;
  propertyCurrency: string;
  collabCommissionPercent: number | null;
  status: CollaborationProposalStatus;
  clientLabel: string;
  message: string | null;
  createdAt: string;
  updatedAt: string;
  ownerAgencyName: string;
  requesterAgencyName: string;
  requesterAgentName: string | null;
  /** Perspectiva utilizatorului curent: propunere trimisă sau primită. */
  direction: "outgoing" | "incoming";
  messageCount: number;
  coverUrl: string | null;
};

export type CollaborationThreadMessage = {
  id: string;
  body: string;
  createdAt: string;
  senderName: string | null;
  agencyName: string;
  mine: boolean;
};

export type CollaborationProposalDetail = CollaborationProposal & {
  messages: CollaborationThreadMessage[];
  canChangeStatus: boolean;
  clientContactId: string | null;
  clientLeadId: string | null;
};
