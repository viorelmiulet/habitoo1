// SA2 — schemele operațiilor de administrator de platformă pentru agenții, utilizatori, tichete, activări de portal și
// statistici (`/api/public/mobile/platform/*`). Fără importuri de server. Tot textul vine scris de server. Nicio schemă
// de aici nu are câmp pentru chei, parole sau setări de conectare.
import { z } from "zod/v4";

const timestamp = z.iso.datetime({ offset: true });
const Line = z.object({ label: z.string(), value: z.string() });
const Badge = z.object({ label: z.string(), tone: z.string() });
const Ask = z.object({ question: z.string(), warning: z.string().nullable(), confirm: z.string(), busy: z.string() });
const RejectAsk = Ask.extend({ reasonLabel: z.string(), reasonRequired: z.boolean(), reasonMax: z.number().int() });
const Empty = z.object({ title: z.string(), description: z.string() });
const Choice = z.object({ value: z.string(), label: z.string() });
/** De unde începe pagina următoare; `null` la capătul listei. */
const Next = z.number().int().nullable();
const Offset = z.number().int().min(0).max(100000).optional();

/* Agenții */
export const PlatformAgenciesAsk = z.object({ search: z.string().max(120).optional(), filter: z.enum(["all", "active", "trial", "expired", "blocked"]).optional(), offset: Offset });
export const PlatformAgencyRow = z.object({ id: z.uuid(), name: z.string(), place: z.string().nullable(), state: Badge, plan: z.string(), validity: z.string() });
export const PlatformAgencies = z.object({ agencies: z.array(PlatformAgencyRow), next: Next, filters: z.array(Choice), empty: Empty });
export const PlatformAgencyAsk = z.object({ id: z.uuid() });
export const PlatformAgency = z.object({
  id: z.uuid(),
  name: z.string(),
  state: Badge,
  marks: z.array(z.string()),
  /** „–” când o numărătoare nu a putut fi citită. */
  figures: z.array(Line),
  contact: z.object({ name: z.string(), phone: z.string().nullable(), email: z.string().nullable() }),
  sections: z.array(z.object({ title: z.string(), lines: z.array(Line) })),
  note: z.string().nullable(),
  /** Planurile în care poate fi trecută agenția; `ask` lipsește la planul de acum și la unul refuzat (`refusal` spune de ce). */
  plans: z.array(z.object({ value: z.string(), label: z.string(), detail: z.string(), current: z.boolean(), refusal: z.string().nullable(), ask: Ask.nullable() })),
  terms: z.array(z.object({ value: z.string(), label: z.string(), ask: Ask })),
  block: Ask.nullable(),
  unblock: Ask.nullable(),
});
export const PlatformAgencyChangeAsk = z.object({ id: z.uuid(), action: z.enum(["plan", "extend", "block", "unblock"]), plan: z.string().max(40).optional(), term: z.string().max(40).optional() });
/** `done: false`: agenția era deja în starea cerută; nu s-a schimbat nimic acum. */
export const PlatformAgencyChange = z.object({ done: z.boolean(), message: z.string(), agency: PlatformAgency });

/* Utilizatori */
export const PlatformUsersAsk = z.object({ search: z.string().max(120).optional(), offset: Offset });
export const PlatformUserRow = z.object({
  id: z.uuid(),
  name: z.string(),
  email: z.string().nullable(),
  role: z.string(),
  agency: z.string(),
  lastSignIn: z.string(),
  state: Badge,
  /** Lipsește la propriul cont activ: nu se poate dezactiva singur. */
  toggle: z.object({ active: z.boolean(), label: z.string(), ask: Ask }).nullable(),
});
export const PlatformUsers = z.object({ users: z.array(PlatformUserRow), next: Next, empty: Empty });
export const PlatformUserActiveAsk = z.object({ id: z.uuid(), active: z.boolean() });
export const PlatformUserActive = z.object({ done: z.boolean(), message: z.string(), user: PlatformUserRow });

/* Tichete */
export const PlatformTicketsAsk = z.object({ filter: z.enum(["open", "resolved"]).optional(), offset: Offset });
export const PlatformTicketRow = z.object({ id: z.uuid(), subject: z.string(), category: z.string(), status: Badge, lastMessageAt: timestamp, staffReplied: z.boolean(), openedBy: z.string(), agency: z.string(), /** Nerezolvat și fără răspuns al suportului la ultimul mesaj. */ waiting: z.boolean() });
export const PlatformTickets = z.object({ tickets: z.array(PlatformTicketRow), next: Next, filters: z.array(Choice), empty: Empty });
export const PlatformTicketAsk = z.object({ id: z.uuid() });
export const PlatformTicket = PlatformTicketRow.extend({
  createdAt: timestamp,
  canReply: z.boolean(),
  closedNote: z.string().nullable(),
  /** Imaginile sunt adrese temporare, numai de citit. */
  messages: z.array(z.object({ id: z.uuid(), body: z.string(), at: timestamp, staff: z.boolean(), sender: z.string(), images: z.array(z.string()) })),
  replyMin: z.number().int(),
  replyMax: z.number().int(),
  statuses: z.array(z.object({ value: z.string(), label: z.string(), current: z.boolean(), ask: Ask.nullable() })),
});
/** `requestId` este cheia răspunsului: aceeași la o reîncercare, ca mesajul să nu apară de două ori. */
export const PlatformTicketReplyAsk = z.object({ id: z.uuid(), requestId: z.uuid(), body: z.string().max(20000) });
export const PlatformTicketReplied = z.object({ ticket: PlatformTicket, message: z.string(), repeated: z.boolean() });
export const PlatformTicketStatusAsk = z.object({ id: z.uuid(), status: z.enum(["open", "in_progress", "resolved", "closed"]) });
export const PlatformTicketStatus = z.object({ done: z.boolean(), message: z.string(), ticket: PlatformTicket });

/* Activări portaluri */
export const PlatformPortalsAsk = z.object({ filter: z.enum(["pending", "all"]).optional(), offset: Offset });
export const PlatformPortalRow = z.object({
  id: z.uuid(),
  agencyName: z.string(),
  portalName: z.string(),
  requested: z.string(),
  note: z.string().nullable(),
  pending: z.boolean(),
  state: Badge,
  resolved: z.string().nullable(),
  /** Lipsește când activarea cere date de conectare: atunci `site` duce la pagina de pe site. */
  approve: Ask.nullable(),
  reject: RejectAsk.nullable(),
  site: z.object({ label: z.string(), note: z.string(), url: z.string() }).nullable(),
});
export const PlatformPortals = z.object({ requests: z.array(PlatformPortalRow), next: Next, filters: z.array(Choice), empty: Empty });
export const PlatformPortalDecisionAsk = z.object({ id: z.uuid(), decision: z.enum(["approve", "reject"]), reason: z.string().trim().max(500).optional() });
export const PlatformPortalDecision = z.object({ done: z.boolean(), message: z.string(), request: PlatformPortalRow });

/* Statistici */
export const PlatformStats = z.object({
  sections: z.array(z.object({ title: z.string(), figures: z.array(z.object({ label: z.string(), value: z.string(), hint: z.string().nullable() })) })),
  /** O propoziție când o parte din cifre nu a putut fi citită (acelea arată „–”). */
  partial: z.string().nullable(),
});
