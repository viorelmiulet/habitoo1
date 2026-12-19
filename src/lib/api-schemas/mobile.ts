// Contractul aplicației de telefon Habitoo. Fără importuri de server: schemele sunt citite și de generator.
import { z } from "zod/v4";

export const MOBILE_PAGE_SIZE = 30;

export const LeadStage = z.enum(["new", "contacted", "qualified", "viewing", "offer", "negotiation", "transaction", "won", "lost"]);
export const PropertyStatus = z.enum(["draft", "active", "reserved", "negotiation", "sold", "rented", "expired", "archived"]);
export const Deal = z.enum(["sale", "rent"]);

const timestamp = z.iso.datetime({ offset: true });

export const MobileProfile = z.object({
  userId: z.uuid(),
  name: z.string(),
  email: z.string().nullable(),
  agencyName: z.string().nullable(),
  isAdmin: z.boolean(),
});

export const PropertySummary = z.object({
  id: z.uuid(),
  title: z.string(),
  zone: z.string(),
  address: z.string(),
  deal: Deal,
  price: z.number().nullable(),
  currency: z.string(),
  rooms: z.number().nullable(),
  area: z.number().nullable(),
  status: PropertyStatus,
  photoUrl: z.string().nullable(),
});

export const PropertyDetail = PropertySummary.extend({
  reference: z.string().nullable(),
  floor: z.string().nullable(),
  year: z.number().nullable(),
  description: z.string(),
  photoUrls: z.array(z.string()),
  owner: z.object({ name: z.string(), phone: z.string().nullable() }).nullable(),
  portals: z.array(z.string()),
});

export const LeadSummary = z.object({
  id: z.uuid(),
  name: z.string(),
  phone: z.string().nullable(),
  wants: z.string(),
  source: z.string(),
  stage: LeadStage,
  createdAt: timestamp,
  propertyId: z.uuid().nullable(),
});

export const LeadNote = z.object({ id: z.uuid(), text: z.string(), at: timestamp });

export const LeadDetail = LeadSummary.extend({
  notes: z.array(LeadNote),
  property: PropertySummary.nullable(),
});

export const Viewing = z.object({
  id: z.uuid(),
  at: timestamp,
  title: z.string(),
  done: z.boolean(),
  property: PropertySummary.nullable(),
  person: z.object({ name: z.string(), phone: z.string().nullable(), leadId: z.uuid().nullable() }).nullable(),
});

// —— Clienți: contacte și cereri ——
export const ContactType = z.enum(["owner", "buyer", "tenant", "investor", "agent", "partner", "developer", "company"]);
export const ConsentMethod = z.enum(["verbal", "scris", "email", "formular pe site"]);
export const RequestKind = z.enum(["buy", "rent", "invest"]);
export const RequestStatus = z.enum(["new", "active", "working", "paused", "solved", "lost"]);
export const RequestPriority = z.enum(["low", "medium", "high"]);

export const ContactSummary = z.object({
  id: z.uuid(),
  name: z.string(),
  type: ContactType,
  phone: z.string().nullable(),
  email: z.string().nullable(),
  company: z.string().nullable(),
  consent: z.boolean(),
});

export const RequestSummary = z.object({
  id: z.uuid(),
  title: z.string(),
  kind: RequestKind,
  propertyType: z.string().nullable(),
  budgetMin: z.number().nullable(),
  budgetMax: z.number().nullable(),
  currency: z.string(),
  cities: z.array(z.string()),
  areas: z.array(z.string()),
  roomsMin: z.number().nullable(),
  roomsMax: z.number().nullable(),
  /** Text liber în CRM: valorile cunoscute sunt în RequestStatus / RequestPriority. */
  status: z.string(),
  priority: z.string(),
  contact: z.object({ id: z.uuid(), name: z.string(), phone: z.string().nullable() }).nullable(),
  createdAt: timestamp,
});

export const ContactDetail = ContactSummary.extend({
  firstName: z.string(),
  lastName: z.string(),
  source: z.string().nullable(),
  notes: z.string(),
  consentMethod: z.string().nullable(),
  consentAt: timestamp.nullable(),
  createdAt: timestamp,
  requests: z.array(RequestSummary),
});

export const RequestDetail = RequestSummary.extend({
  surfaceMin: z.number().nullable(),
  floorPreference: z.string().nullable(),
  furnished: z.boolean(),
  wantsParking: z.boolean(),
  wantsBalcony: z.boolean(),
  features: z.array(z.string()),
  term: z.string().nullable(),
  source: z.string().nullable(),
  notes: z.string(),
});

const shortText = z.string().trim().max(200);
const amount = z.number().min(0).max(1_000_000_000_000).nullable();

/** Câmpurile unui contact, la adăugare și la editare. Acordul se trimite doar când se schimbă. */
export const ContactFields = z.object({
  firstName: shortText,
  lastName: shortText,
  type: ContactType,
  phone: z.string().trim().max(40),
  email: z.string().trim().max(200),
  company: shortText,
  source: shortText,
  notes: z.string().trim().max(5000),
  consent: z.boolean(),
  consentMethod: ConsentMethod,
});

export const RequestFields = z.object({
  title: shortText,
  kind: RequestKind,
  contactId: z.uuid().nullable(),
  propertyType: z.string().trim().max(40).nullable(),
  budgetMin: amount,
  budgetMax: amount,
  currency: z.enum(["EUR", "RON", "USD"]),
  cities: z.array(shortText).max(20),
  areas: z.array(shortText).max(40),
  roomsMin: z.number().int().min(0).max(50).nullable(),
  roomsMax: z.number().int().min(0).max(50).nullable(),
  surfaceMin: amount,
  furnished: z.boolean(),
  wantsParking: z.boolean(),
  wantsBalcony: z.boolean(),
  priority: RequestPriority,
  status: RequestStatus,
  notes: z.string().trim().max(5000),
});

// —— Potriviri: alerte noi și matching ——
export const MatchAlertStatus = z.enum(["new", "sent", "ignored"]);

export const MatchAlert = z.object({
  id: z.uuid(),
  score: z.number(),
  reasons: z.array(z.string()),
  misses: z.array(z.string()),
  priceDrop: z.boolean(),
  status: MatchAlertStatus,
  createdAt: timestamp,
  clientName: z.string(),
  requestId: z.uuid(),
  property: z.object({ id: z.uuid(), title: z.string(), city: z.string().nullable() }),
});

/** Mesajul pregătit pentru client; nu se trimite nimic automat. */
export const MatchAlertDraft = z.object({
  text: z.string(),
  isAi: z.boolean(),
  notice: z.string().nullable(),
  phone: z.string().nullable(),
  email: z.string().nullable(),
  subject: z.string(),
});

export const MatchPair = z.object({
  score: z.number(),
  label: z.string(),
  reasons: z.array(z.string()),
  misses: z.array(z.string()),
  /** Există deja un lead pentru această pereche. */
  saved: z.boolean(),
  request: RequestSummary,
  property: PropertySummary,
});

// —— Calendar și activități ——
export const ActivityKind = z.enum(["call", "meeting", "viewing", "task", "email", "followup", "note"]);
export const ActivityStatus = z.enum(["planned", "done", "cancelled"]);

export const Activity = z.object({
  id: z.uuid(),
  kind: ActivityKind,
  title: z.string(),
  description: z.string(),
  at: timestamp,
  durationMinutes: z.number(),
  status: ActivityStatus,
  assignedTo: z.object({ id: z.uuid(), name: z.string() }).nullable(),
  property: z.object({ id: z.uuid(), title: z.string() }).nullable(),
  lead: z.object({ id: z.uuid(), name: z.string(), phone: z.string().nullable() }).nullable(),
  contact: z.object({ id: z.uuid(), name: z.string(), phone: z.string().nullable() }).nullable(),
  request: z.object({ id: z.uuid(), title: z.string() }).nullable(),
});

/** Câmpurile unei activități, la adăugare și la editare. */
export const ActivityFields = z.object({
  kind: ActivityKind,
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().max(5000),
  at: timestamp,
  durationMinutes: z.number().int().min(0).max(1440),
  status: ActivityStatus,
  assignedTo: z.uuid().nullable(),
  propertyId: z.uuid().nullable(),
  leadId: z.uuid().nullable(),
  contactId: z.uuid().nullable(),
  requestId: z.uuid().nullable(),
});

export const Agent = z.object({ id: z.uuid(), name: z.string() });
