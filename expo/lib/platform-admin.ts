// The platform administrator's agencies, users, tickets, portal activations and statistics, without interface. Every
// word about a row comes written by the CRM; here are the pages of a list and what may be sent. No React Native imports.
import type {
  ChangeMobilePlatformAgencyOutput,
  DecideMobilePlatformPortalRequestOutput,
  GetMobilePlatformAgencyOutput,
  GetMobilePlatformStatsOutput,
  GetMobilePlatformTicketOutput,
  ListMobilePlatformAgenciesOutput,
  ListMobilePlatformPortalRequestsOutput,
  ListMobilePlatformTicketsOutput,
  ListMobilePlatformUsersOutput,
  ReplyMobilePlatformTicketOutput,
  SetMobilePlatformTicketStatusOutput,
  SetMobilePlatformUserActiveOutput,
} from "./api.gen";

export type PlatformAgencies = ListMobilePlatformAgenciesOutput;
export type PlatformAgencyRow = PlatformAgencies["agencies"][number];
export type PlatformAgency = GetMobilePlatformAgencyOutput;
export type PlatformAgencyChange = ChangeMobilePlatformAgencyOutput;
export type PlatformAgencyAction = { action: "plan"; plan: string } | { action: "extend"; term: string } | { action: "block" } | { action: "unblock" };
export type PlatformUsers = ListMobilePlatformUsersOutput;
export type PlatformUserRow = PlatformUsers["users"][number];
export type PlatformUserActive = SetMobilePlatformUserActiveOutput;
export type PlatformTickets = ListMobilePlatformTicketsOutput;
export type PlatformTicketRow = PlatformTickets["tickets"][number];
export type PlatformTicket = GetMobilePlatformTicketOutput;
export type PlatformTicketReplied = ReplyMobilePlatformTicketOutput;
export type PlatformTicketStatus = SetMobilePlatformTicketStatusOutput;
export type PlatformPortals = ListMobilePlatformPortalRequestsOutput;
export type PlatformPortalRow = PlatformPortals["requests"][number];
export type PlatformPortalDecision = DecideMobilePlatformPortalRequestOutput;
export type PlatformStats = GetMobilePlatformStatsOutput;

export type AgencyFilter = "all" | "active" | "trial" | "expired" | "blocked";
export type TicketFilter = "open" | "resolved";
export type PortalFilter = "pending" | "all";

/** The filters, as the CRM names them. A build older than a new filter still shows these five. */
export const AGENCY_FILTERS: readonly { value: AgencyFilter; label: string }[] = [
  { value: "all", label: "Toate" },
  { value: "active", label: "Active" },
  { value: "trial", label: "În probă" },
  { value: "expired", label: "Expirate" },
  { value: "blocked", label: "Blocate" },
];
export const TICKET_FILTERS: readonly { value: TicketFilter; label: string }[] = [
  { value: "open", label: "Deschise" },
  { value: "resolved", label: "Rezolvate" },
];
export const PORTAL_FILTERS: readonly { value: PortalFilter; label: string }[] = [
  { value: "pending", label: "În așteptare" },
  { value: "all", label: "Toate" },
];

/** One page of a list, as every list operation answers: its rows and where the next page starts (`null` at the end). */
export interface Page<T> {
  rows: T[];
  next: number | null;
  empty: { title: string; description: string };
}

/** The list after one more page arrived: its rows after the ones already shown, a row already shown is not repeated. */
export function appendPage<T extends { id: string }>(before: readonly T[], page: readonly T[]): T[] {
  const seen = new Set(before.map((row) => row.id));
  return [...before, ...page.filter((row) => !seen.has(row.id))];
}

/**
 * The list after its first page was read again while later pages are on screen: the fresh rows replace their older
 * selves in place and new ones come first, so the list does not jump back to one page.
 */
export function refreshPage<T extends { id: string }>(before: readonly T[], fresh: readonly T[], loadedMore: boolean): T[] {
  if (!loadedMore) return [...fresh];
  const byId = new Map(fresh.map((row) => [row.id, row]));
  const known = new Set(before.map((row) => row.id));
  return [...fresh.filter((row) => !known.has(row.id)), ...before.map((row) => byId.get(row.id) ?? row)];
}

/** A row answered by an action takes the place of its older self. */
export function replaceRow<T extends { id: string }>(rows: readonly T[], row: T): T[] {
  return rows.map((r) => (r.id === row.id ? row : r));
}

/** What is typed in a search field becomes a search only after a pause; this is the text sent. */
export function searchText(value: string): string {
  return value.replace(/\s+/g, " ").trim().slice(0, 80);
}

export const REPLY_SEND = "Trimite răspunsul";
export const REPLY_SENDING = "Se trimite…";

/** Why a reply cannot be sent yet, in the CRM's limits; null when it can. */
export function replyRefusal(body: string, limits: { replyMin: number; replyMax: number }): string | null {
  const length = body.trim().length;
  if (length < limits.replyMin) return `Scrie un răspuns de cel puțin ${limits.replyMin} caractere.`;
  if (length > limits.replyMax) return `Răspunsul poate avea cel mult ${limits.replyMax} de caractere.`;
  return null;
}

/**
 * The key of a reply: the same while the same text is retried after a failure, so the CRM adds it once; a new one
 * after it was answered or after the text changed.
 */
export function replyKey(last: { id: string; body: string; answered: boolean } | null, body: string, make: () => string): { id: string; body: string; answered: boolean } {
  const text = body.trim();
  return last && !last.answered && last.body === text ? last : { id: make(), body: text, answered: false };
}
