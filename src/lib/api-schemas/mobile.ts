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
