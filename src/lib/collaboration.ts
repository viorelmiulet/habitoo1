/**
 * Colaborare Habitoo — partea fără server: stări, etichete, formele datelor, validarea cererilor și textele
 * refuzurilor. Folosită de pagina web, de funcțiile de server și de aplicația de telefon.
 */
import { z } from "zod";
import { countPhrase } from "@/lib/ro-numbers";
import { placeChoiceSchema } from "./search-places";
import { REVIEW_DEMO_COLLABORATION, reviewDemoRingAllows } from "./review-demo";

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

/* CD1: o singură ofertă din fiecare grup de duplicate. Regula stă în baza de date (`collaboration_offer_index`, 0502). */
/** Câmpul calculat din baza de date: oferta se vede în Colaborare când nu este reprezentată de alta din grupul ei. */
export const COLLABORATION_VISIBLE_FIELD = "collaboration_visible";
/** Oferta care reprezintă grupul în Colaborare, din aceeași agenție. */
export type CollaborationRepresentative = { id: string; reference: string | null };
const representativeName = (reference: string | null) => reference?.trim() || "altă ofertă";
/** Refuzul serverului când agentul pornește Colaborarea la un duplicat. */
export const collaborationDuplicateMessage = (reference: string | null) => `Oferta este deja în Colaborare: ${representativeName(reference)}.`;
/** Textul din fișa unei oferte care nu apare în Colaborare fiindcă grupul ei are altă reprezentantă. */
export const collaborationRepresentedText = (reference: string | null) => `Reprezentată de ${representativeName(reference)}`;
/** Ce se spune la pornirea în grup despre anunțurile care nu apar, fiindcă sunt deja reprezentate. */
export const collaborationSkippedText = (skipped: number) =>
  skipped <= 0 ? "" : skipped === 1 ? "1 anunț a fost sărit: oferta este deja în Colaborare." : `${countPhrase(skipped, "anunț", "anunțuri")} au fost sărite: ofertele sunt deja în Colaborare.`;
/** Eroarea aruncată de scrierea bifei; site-ul o transformă în răspuns cu link, telefonul îi arată propoziția. */
export class CollaborationDuplicateError extends Error {
  readonly representative: CollaborationRepresentative;
  constructor(representative: CollaborationRepresentative) {
    super(collaborationDuplicateMessage(representative.reference));
    this.name = "CollaborationDuplicateError";
    this.representative = representative;
  }
}

export const COLLAB_NO_AGENCY = "Colaborarea este disponibilă doar utilizatorilor unei agenții.";
export const COLLAB_NOT_PARTICIPATING = "Agenția ta nu participă la Colaborare Habitoo. Activează opțiunea din Setări → Agenție.";
export const COLLAB_OFFER_UNAVAILABLE = "Proprietatea nu este disponibilă pentru colaborare.";
export const COLLAB_CONTACT_FOREIGN = "Contactul selectat nu aparține agenției tale.";
export const COLLAB_LEAD_FOREIGN = "Lead-ul selectat nu aparține agenției tale.";
export const COLLAB_PROPOSAL_MISSING = "Propunerea nu există sau nu îți este accesibilă.";

/* IP3: raportarea și blocarea între agenții. Regula blocării e în baza de date (`collaboration_blocks`, 0474). */
export const COLLAB_BLOCKED = "Colaborarea cu această agenție este oprită. Propunerile și mesajele noi nu mai pot fi trimise.";
export const COLLAB_BLOCKED_IMPORT = "Colaborarea cu această agenție este oprită. Oferta nu mai poate fi importată.";
export const COLLAB_BLOCK_ADMIN_ONLY = "Doar administratorul agenției poate bloca sau debloca o agenție.";
/** IP5: ce citește un agent în meniul propunerii, în locul acțiunii de blocare. */
export const COLLAB_BLOCK_ADMIN_NOTE = "Blochează agenția: doar administratorul";
export const COLLAB_BLOCK_FAILED = "Blocarea nu a putut fi schimbată. Încearcă din nou.";
export const COLLAB_REPORT_SENT = "Raportarea a ajuns la echipa Habitoo ca tichet. Îți răspundem în tichet.";
export const COLLAB_REPORT_DETAILS_MAX = 1000;

export const COLLAB_REPORT_REASONS = [
  { value: "spam", label: "Mesaje nedorite sau spam" },
  { value: "abuse", label: "Limbaj jignitor sau hărțuire" },
  { value: "fake", label: "Ofertă sau informații false" },
  { value: "conduct", label: "Nu respectă înțelegerea de colaborare" },
  { value: "other", label: "Alt motiv" },
] as const;
export type CollaborationReportReason = (typeof COLLAB_REPORT_REASONS)[number]["value"];
export const COLLAB_REPORT_REASON_IDS = COLLAB_REPORT_REASONS.map((r) => r.value) as [CollaborationReportReason, ...CollaborationReportReason[]];

export const collaborationReportSchema = z.object({
  id: z.string().uuid(),
  reason: z.enum(COLLAB_REPORT_REASON_IDS),
  details: z.string().trim().max(COLLAB_REPORT_DETAILS_MAX).optional(),
  /** Cheia cererii: aceeași cheie trimisă de două ori deschide un singur tichet. */
  requestId: z.string().uuid().optional(),
});
export const collaborationBlockSchema = z.object({ id: z.string().uuid(), blocked: z.boolean() });

/** Ce vede un om pe ecranul propunerii despre blocare. Agenția blocată nu află cine a blocat. */
export type CollaborationModeration = {
  /** Există o blocare activă între cele două agenții, în oricare sens. */
  blocked: boolean;
  blockedByMyAgency: boolean;
  /** Numai administratorul agenției. */
  canBlock: boolean;
  canUnblock: boolean;
  /** Cealaltă agenție a propunerii. */
  agencyName: string;
  notice: string | null;
  /** IP5: pentru cine nu este administrator, meniul spune scurt cine poate bloca. `null` pentru administrator. */
  blockNote: string | null;
};

export function collaborationModeration(input: { mine: boolean; theirs: boolean; isAdmin: boolean; agencyName: string }): CollaborationModeration {
  const blocked = input.mine || input.theirs;
  return {
    blocked,
    blockedByMyAgency: input.mine,
    canBlock: input.isAdmin && !input.mine,
    canUnblock: input.isAdmin && input.mine,
    agencyName: input.agencyName,
    blockNote: input.isAdmin ? null : COLLAB_BLOCK_ADMIN_NOTE,
    notice: !blocked
      ? null
      : input.mine
        ? `Agenția ta a blocat ${input.agencyName}. Propunerile și mesajele noi sunt oprite în ambele sensuri, iar ofertele nu se mai văd între cele două agenții. Istoricul rămâne vizibil.`
        : "Colaborarea cu această agenție este oprită. Nu se pot trimite propuneri sau mesaje noi. Istoricul rămâne vizibil.",
  };
}

/** Tichetul unei raportări: subiectul și textul citite de echipa Habitoo, cu legătura spre propunere. */
export function collaborationReportTicket(input: { reason: CollaborationReportReason; details?: string | undefined; proposalId: string; propertyTitle: string; reportedAgency: string; reporterAgency: string }) {
  const label = COLLAB_REPORT_REASONS.find((r) => r.value === input.reason)?.label ?? "Alt motiv";
  const link = collaborationNotificationLink(input.proposalId);
  const details = input.details?.trim();
  return {
    subject: `Raportare în Colaborare: ${label}`.slice(0, 160),
    body: [
      "Raportare din Colaborare.",
      `Motiv: ${label}`,
      `Agenția raportată: ${input.reportedAgency}`,
      `Raportează: ${input.reporterAgency}`,
      `Propunerea: „${input.propertyTitle}” (${input.proposalId})`,
      `Legătură: ${link}`,
      ...(details ? [`Detalii: ${details}`] : []),
    ].join("\n"),
    contextPath: link,
  };
}

export type CollaborationActor = {
  userId: string;
  organizationId: string;
  collaborationEnabled: boolean;
  collaborationDefaultCommissionPercent: number | null;
  /** IP4, IP5: agenție demonstrativă — colaborează numai cu altă agenție demonstrativă. */
  reviewDemo?: boolean;
};

/**
 * IP5: cele două agenții ale unei oferte, propuneri sau discuții sunt amândouă demonstrative sau niciuna.
 * Agenția demonstrativă primește propoziția ei; cea obișnuită află doar că oferta nu este disponibilă.
 */
export function requireCollaborationRing(actor: Pick<CollaborationActor, "reviewDemo">, otherIsDemo: boolean) {
  if (reviewDemoRingAllows(actor.reviewDemo, otherIsDemo)) return;
  throw new Error(actor.reviewDemo === true ? REVIEW_DEMO_COLLABORATION : COLLAB_OFFER_UNAVAILABLE);
}

/** IP5: o agenție vede în Colaborare numai agențiile din același cerc; setarea de participare contează doar între agențiile obișnuite. */
export function collaborationPartnerVisible(actor: Pick<CollaborationActor, "reviewDemo">, org: { review_demo?: boolean | null; collaboration_enabled?: boolean | null }): boolean {
  if (!reviewDemoRingAllows(actor.reviewDemo, org.review_demo)) return false;
  return actor.reviewDemo === true ? true : org.collaboration_enabled !== false;
}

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
  moderation: CollaborationModeration;
};
