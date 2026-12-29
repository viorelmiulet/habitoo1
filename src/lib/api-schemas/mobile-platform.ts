// Schemele operațiilor de administrator de platformă chemate de aplicația de telefon (`/api/public/mobile/platform*`).
// Fără importuri de server. Tot textul afișat vine scris de server; telefonul nu compune și nu calculează nimic.
import { z } from "zod/v4";

const Line = z.object({ label: z.string(), value: z.string() });
const Tone = z.enum(["waiting", "good", "bad", "quiet"]);
/** Întrebarea de dinaintea unei hotărâri și cuvintele butonului. */
const Ask = z.object({ question: z.string(), warning: z.string().nullable(), confirm: z.string(), busy: z.string() });
const RejectAsk = Ask.extend({ reasonLabel: z.string(), reasonRequired: z.boolean(), reasonMax: z.number().int() });
const Empty = z.object({ title: z.string(), description: z.string() });

export const PlatformHome = z.object({
  /** Cifrele de pe Acasă; `null` când o numărătoare nu a putut fi citită (telefonul arată „–”). */
  registrations: z.number().int().nullable(),
  subscriptions: z.number().int().nullable(),
  tickets: z.number().int().nullable(),
  /** Paginile SuperAdmin de pe site deschise în browser până când telefonul are ecranele lor. */
  links: z.object({ agencies: z.string(), users: z.string(), tickets: z.string(), portals: z.string(), stats: z.string(), web: z.string() }),
});

export const PlatformRegistrationRow = z.object({
  id: z.uuid(),
  agencyName: z.string(),
  company: z.string(),
  contact: z.string(),
  requested: z.string(),
  /** Rândul „ANAF: …” al site-ului; `null` când cererea nu are verificare. */
  anaf: z.string().nullable(),
  anafWarning: z.boolean(),
});
export const PlatformRegistrations = z.object({ requests: z.array(PlatformRegistrationRow), empty: Empty });

export const PlatformRequestAsk = z.object({ id: z.uuid() });

export const PlatformRegistration = z.object({
  id: z.uuid(),
  agencyName: z.string(),
  statusLabel: z.string(),
  statusTone: Tone,
  /** Cine a rezolvat cererea și când, cu motivul respingerii; `null` cât e în așteptare. */
  resolved: z.string().nullable(),
  anaf: z.object({ label: z.string(), detail: z.string().nullable(), tone: Tone }),
  contact: z.object({ name: z.string(), phone: z.string().nullable(), email: z.string().nullable() }),
  sections: z.array(z.object({ title: z.string(), lines: z.array(Line) })),
  /** Lipsesc când cererea nu mai e în așteptare. */
  approve: Ask.nullable(),
  reject: RejectAsk.nullable(),
});

export const PlatformDecisionInput = z.object({ id: z.uuid(), decision: z.enum(["approve", "reject"]), reason: z.string().trim().max(1000).optional() });

export const PlatformRegistrationDecision = z.object({
  /** `false`: cererea fusese deja rezolvată (de altcineva sau la o apăsare anterioară); nu s-a schimbat nimic acum. */
  done: z.boolean(),
  message: z.string(),
  request: PlatformRegistration,
});

export const PlatformSubscriptionRow = z.object({
  id: z.uuid(),
  agencyName: z.string(),
  requestedPlan: z.string(),
  price: z.string(),
  currentPlan: z.string(),
  requester: z.string(),
  note: z.string().nullable(),
  pending: z.boolean(),
  statusLabel: z.string(),
  statusTone: Tone,
  resolved: z.string().nullable(),
  approve: Ask.nullable(),
  reject: RejectAsk.nullable(),
});
export const PlatformSubscriptions = z.object({ requests: z.array(PlatformSubscriptionRow), pending: z.number().int(), empty: Empty, emptyAll: Empty });

export const PlatformSubscriptionDecision = z.object({ done: z.boolean(), message: z.string(), request: PlatformSubscriptionRow });
