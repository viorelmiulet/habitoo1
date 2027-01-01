// Sample-data mode for store screenshots: a link with `lovable-sample-data=1` turns it on and
// `lovable-sample-data=0` turns it off. While on, screens show the made-up records below in place of
// the CRM and the signed-in account. Held in memory only, so a restart turns it off; writes, the CRM
// and the app opened without the link are left as they are.
import { Asset } from "expo-asset";

import type { HabiStart, HabiTurn } from "./habi";
import type { AiOverview, Autofill, CallNote, LeadAi, ListingCheck, Suggestions } from "./ai";
import type { ClientRequest, Contact, ContactDetail } from "./clients";
import type { Lead, Profile, Property, PropertyDetail, PropertyListItem, StageCounts } from "./data";
import type { Activity } from "./agenda";
import type { ListMobileNotificationsOutput } from "./api.gen";
import type { Notice } from "./inbox";
import type { ArgusDetail, ArgusFilters, ArgusListing, ArgusPage, ArgusPlace, ArgusPlaceKind, ArgusPropertyType, ArgusStatus } from "./argus";
import { type OwnerComment, type OwnerFilters, type OwnerListing, type OwnerListingDetail, type OwnerListingPage, type OwnerPlace, typedNumber } from "./owner-listings";
import type { ContractContactPrefill, ContractDraft, ContractForm, ContractPropertyPrefill, DraftCheck, IdentityScan, InventoryItem } from "./contract-new";
import type { ContractDetail, ContractFilters, ContractLink, ContractList } from "./contracts";
import type { ReservationDraft } from "./reservation-new";
import type { Viewing } from "./schedule";
import type { AcpDetail, AcpForm, AcpPage, AcpReports, AcpVersions } from "./acp";
import type { Development, DevelopmentCandidate, DevelopmentDetail, DevelopmentFilters, DevelopmentForm, DevelopmentPage, DevelopmentPortals, DevelopmentResync, DevelopmentUnitsPage } from "./developments";
import { type CollabClient, type CollabFilters, type CollabImportResult, type CollabOffer, type CollabOfferDetail, type CollabOfferPage, type CollabOverview, type CollabProposal, type CollabProposals, type CollabThread, collabNumber } from "./collaboration";

let on = false;
/** `lovable-sample-data=2`: the made-up records of a platform administrator (lib/sample-platform.ts). */
let platform = false;
const listeners = new Set<() => void>();

export function isSampleData(): boolean {
  return on;
}

/** Whether the made-up account is a platform administrator. */
export function isSamplePlatform(): boolean {
  return on && platform;
}

export function subscribeSampleData(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Reads the switch from a link; a link without it changes nothing. */
export function applySampleDataLink(url: string | null | undefined): void {
  const match = /[?&]lovable-sample-data=([012])\b/.exec(url ?? "");
  if (!match) return;
  const next = match[1] !== "0";
  const nextPlatform = match[1] === "2";
  if (next === on && nextPlatform === platform) return;
  on = next;
  platform = nextPlatform;
  for (const listener of listeners) listener();
}

/** The account id the store runs under while the mode is on. */
export const SAMPLE_USER_ID = "sample-data";

/** Generated pictures, bundled with the app: no real listing appears in a store screenshot. */
const cover = (file: number): string | null => Asset.fromModule(file).uri || null;

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

export const sampleProfile: Profile = {
  userId: id(1),
  name: "Ana Exemplu",
  email: "ana@example.com",
  agencyName: "Agenția Exemplu",
  isAdmin: false,
};

export function sampleProperties(): PropertyListItem[] {
  const park = cover(require("../assets/sample-living-room.jpg"));
  const studio = cover(require("../assets/sample-studio.jpg"));
  const house = cover(require("../assets/sample-house.jpg"));
  const flat = cover(require("../assets/sample-new-flat.jpg"));
  return [
    { id: id(101), title: "Apartament 3 camere, vedere spre parc", zone: "Parcul Teilor", address: "Strada Teilor 14, București", deal: "sale", price: 128500, currency: "EUR", rooms: 3, area: 78, status: "active", photoUrl: park, hasDescription: true, reference: "HB-10101", floor: "4 din 8", portalCount: 6, newLeads: 0 },
    { id: id(102), title: "Garsonieră renovată lângă metrou", zone: "Piața Florilor", address: "Bulevardul Florilor 7, București", deal: "rent", price: 420, currency: "EUR", rooms: 1, area: 34, status: "active", photoUrl: studio, hasDescription: true, reference: "HB-10102", floor: "Parter", portalCount: 4, newLeads: 1 },
    { id: id(103), title: "Casă cu grădină, 4 camere", zone: "Cartierul Verde", address: "Aleea Castanilor 3, Ilfov", deal: "sale", price: 215000, currency: "EUR", rooms: 4, area: 142, status: "reserved", photoUrl: house, hasDescription: true, reference: "HB-10103", floor: null, portalCount: 0, newLeads: 0 },
    { id: id(104), title: "Apartament 2 camere, bloc nou", zone: "Parcul Teilor", address: "Strada Salcâmilor 21, București", deal: "sale", price: 94500, currency: "EUR", rooms: 2, area: 56, status: "active", photoUrl: flat, hasDescription: true, reference: "HB-10104", floor: "2 din 6", portalCount: 5, newLeads: 1 },
  ];
}

/** Rounded to the quarter hour, so the clock on the plate reads like a real appointment. */
function at(now: Date, minutesFromNow: number): Date {
  const date = new Date(now.getTime() + minutesFromNow * 60_000);
  date.setMinutes(Math.ceil(date.getMinutes() / 15) * 15, 0, 0);
  return date;
}

function onDay(now: Date, days: number, hours: number, minutes: number): Date {
  const date = new Date(now);
  date.setDate(date.getDate() + days);
  date.setHours(hours, minutes, 0, 0);
  return date;
}

/** IP3: the made-up record of one property, so its screen is whole in a store screenshot. No portal is named. */
export function samplePropertyDetail(propertyId: string): PropertyDetail | null {
  const found = sampleProperties().find((p) => p.id === propertyId);
  if (!found) return null;
  const photos = [found.photoUrl, cover(require("../assets/sample-new-flat.jpg")), cover(require("../assets/sample-living-room.jpg"))].filter((url): url is string => Boolean(url));
  return {
    ...found,
    year: 2019,
    description: "Apartament luminos, cu living spre parc și bucătărie închisă. Două băi, balcon, loc de parcare. Aproape de școală și de transportul în comun.",
    photoUrls: [...new Set(photos)],
    owner: { name: "Daniel Exemplu", phone: "0755 550 120" },
    portals: [],
  };
}

/** IP3: the made-up agenda: the day's viewings, a call and a task, so the calendar is not empty in a store screenshot. */
export function sampleActivities(filter: { from?: string; to?: string; status?: string; newestFirst?: boolean }, now = new Date()): { activities: Activity[]; hasMore: boolean } {
  const me = { id: id(1), name: "Ana Exemplu" };
  const viewings: Activity[] = sampleViewings(now).map((v) => ({
    id: v.id, kind: "viewing", title: v.person ? `Vizionare cu ${v.person.name}` : "Vizionare", description: "", at: v.at.toISOString(), durationMinutes: 45, status: v.done ? "done" : "planned", assignedTo: me,
    property: v.property ? { id: v.property.id, title: v.property.title } : null, lead: v.person?.leadId ? { id: v.person.leadId, name: v.person.name, phone: v.person.phone } : null, contact: null, request: null,
  }));
  const more: Activity[] = [
    { id: id(211), kind: "call", title: "Sună proprietarul pentru acte", description: "", at: onDay(now, 0, 17, 30).toISOString(), durationMinutes: 15, status: "planned", assignedTo: me, property: null, lead: null, contact: { id: id(401), name: "Daniel Exemplu", phone: "0755 550 120" }, request: null },
    { id: id(212), kind: "task", title: "Pregătește contractul de închiriere", description: "", at: onDay(now, 0, 18, 15).toISOString(), durationMinutes: 30, status: "planned", assignedTo: me, property: null, lead: null, contact: null, request: null },
    { id: id(213), kind: "meeting", title: "Întâlnire la birou cu Maria Demo", description: "", at: onDay(now, -2, 11, 0).toISOString(), durationMinutes: 60, status: "done", assignedTo: me, property: null, lead: null, contact: null, request: null },
    { id: id(214), kind: "followup", title: "Revenire către Paul Schiță", description: "", at: onDay(now, -5, 9, 30).toISOString(), durationMinutes: 15, status: "done", assignedTo: me, property: null, lead: null, contact: null, request: null },
  ];
  const from = filter.from ? Date.parse(filter.from) : -Infinity;
  const to = filter.to ? Date.parse(filter.to) : Infinity;
  const activities = [...viewings, ...more]
    .filter((a) => Date.parse(a.at) >= from && Date.parse(a.at) <= to && (!filter.status || a.status === filter.status))
    .sort((a, b) => (Date.parse(a.at) - Date.parse(b.at)) * (filter.newestFirst ? -1 : 1));
  return { activities, hasMore: false };
}

export function sampleViewings(now = new Date()): Viewing[] {
  const [park, studio, house, flat] = sampleProperties();
  return [
    { id: id(201), at: at(now, -150), title: "Vizionare", done: true, property: flat, person: { name: "Mihai Demo", phone: "0755 550 104", leadId: id(304) } },
    { id: id(202), at: at(now, 50), title: "Vizionare", done: false, property: park, person: { name: "Ioana Model", phone: "0755 550 101", leadId: id(301) } },
    { id: id(203), at: at(now, 110), title: "Vizionare", done: false, property: studio, person: { name: "Radu Test", phone: "0755 550 102", leadId: id(302) } },
    { id: id(204), at: onDay(now, 1, 10, 0), title: "Vizionare", done: false, property: house, person: { name: "Elena Probă", phone: "0755 550 103", leadId: id(303) } },
    { id: id(205), at: onDay(now, 1, 12, 30), title: "Vizionare", done: false, property: park, person: { name: "Andrei Schiță", phone: "0755 550 105", leadId: id(305) } },
  ].sort((a, b) => a.at.getTime() - b.at.getTime());
}

export function sampleLeads(now = new Date()): Lead[] {
  const ago = (minutes: number) => new Date(now.getTime() - minutes * 60_000).toISOString();
  const titles = new Map(sampleProperties().map((property) => [property.id, property.title]));
  const leads: Omit<Lead, "propertyTitle">[] = [
    { id: id(306), name: "Cristina Mostră", phone: "0755 550 106", wants: "2 camere lângă parc, până la 100.000 €", source: "Site-ul agenției", stage: "new", createdAt: ago(18), propertyId: id(104) },
    { id: id(307), name: "Vlad Exemplu", phone: "0755 550 107", wants: "Garsonieră de închiriat, aproape de metrou", source: "Recomandare", stage: "new", createdAt: ago(95), propertyId: id(102) },
    { id: id(301), name: "Ioana Model", phone: "0755 550 101", wants: "3 camere cu vedere spre parc", source: "Telefon", stage: "viewing", createdAt: ago(60 * 26), propertyId: id(101) },
    { id: id(302), name: "Radu Test", phone: "0755 550 102", wants: "Garsonieră pentru închiriere pe termen lung", source: "Site-ul agenției", stage: "viewing", createdAt: ago(60 * 30), propertyId: id(102) },
    { id: id(308), name: "Maria Demo", phone: "0755 550 108", wants: "Casă cu grădină, 4 camere, buget 220.000 €", source: "Recomandare", stage: "contacted", createdAt: ago(60 * 49), propertyId: null },
    { id: id(309), name: "Paul Schiță", phone: "0755 550 109", wants: "Apartament 2 camere în bloc nou", source: "Vizită la birou", stage: "contacted", createdAt: ago(60 * 52), propertyId: null },
    { id: id(310), name: "Irina Etalon", phone: "0755 550 111", wants: "Apartament 3 camere, etaj intermediar", source: "Site-ul agenției", stage: "contacted", createdAt: ago(60 * 55), propertyId: id(101) },
    { id: id(311), name: "Sorin Tipar", phone: "0755 550 112", wants: "Teren pentru casă, minimum 500 mp", source: "Telefon", stage: "contacted", createdAt: ago(60 * 70), propertyId: null },
    { id: id(312), name: "Alina Reper", phone: "0755 550 113", wants: "Chirie pe termen lung, 2 camere mobilate", source: "Recomandare", stage: "contacted", createdAt: ago(60 * 73), propertyId: id(102) },
    { id: id(313), name: "Tudor Macheta", phone: "0755 550 114", wants: "Casă cu curte, buget 200.000 €", source: "Vizită la birou", stage: "contacted", createdAt: ago(60 * 74), propertyId: id(103) },
    { id: id(303), name: "Elena Probă", phone: "0755 550 103", wants: "Casă pentru familie, aproape de școală", source: "Telefon", stage: "qualified", createdAt: ago(60 * 75), propertyId: id(103) },
    { id: id(304), name: "Mihai Demo", phone: "0755 550 104", wants: "A făcut o ofertă de 92.000 €", source: "Site-ul agenției", stage: "offer", createdAt: ago(60 * 120), propertyId: id(104) },
    { id: id(305), name: "Andrei Schiță", phone: "0755 550 105", wants: "Negociază termenul de plată", source: "Recomandare", stage: "negotiation", createdAt: ago(60 * 170), propertyId: id(101) },
  ];
  return leads.map((lead) => ({ ...lead, propertyTitle: (lead.propertyId && titles.get(lead.propertyId)) || null }));
}

/** Example stage counts for the first page of leads: the sample leads, counted by stage. */
export function sampleStageCounts(): StageCounts {
  const counts: Record<string, number> = {};
  for (const lead of sampleLeads()) counts[lead.stage] = (counts[lead.stage] ?? 0) + 1;
  return counts;
}

export const sampleContacts: Contact[] = [
  { id: id(401), name: "Ioana Model", type: "buyer", phone: "0755 550 101", email: "ioana@example.com", company: null, consent: true },
  { id: id(402), name: "Radu Test", type: "tenant", phone: "0755 550 102", email: "radu@example.com", company: null, consent: true },
  { id: id(403), name: "Elena Probă", type: "buyer", phone: "0755 550 103", email: "elena@example.com", company: null, consent: false },
  { id: id(404), name: "Dan Exemplu", type: "owner", phone: "0755 550 110", email: "dan@example.com", company: null, consent: true },
];

export function sampleRequests(now = new Date()): ClientRequest[] {
  const created = new Date(now.getTime() - 86_400_000).toISOString();
  const [ioana, radu] = sampleContacts;
  return [
    { id: id(501), title: "Cumpărare apartament, Parcul Teilor", kind: "buy", propertyType: "apartment", budgetMin: 100000, budgetMax: 130000, currency: "EUR", cities: ["București"], areas: ["Parcul Teilor"], roomsMin: 3, roomsMax: 3, status: "active", priority: "high", contact: { id: ioana.id, name: ioana.name, phone: ioana.phone }, createdAt: created },
    { id: id(502), title: "Închiriere garsonieră, Piața Florilor", kind: "rent", propertyType: "studio", budgetMin: null, budgetMax: 450, currency: "EUR", cities: ["București"], areas: ["Piața Florilor"], roomsMin: 1, roomsMax: 1, status: "working", priority: "medium", contact: { id: radu.id, name: radu.name, phone: radu.phone }, createdAt: created },
  ];
}

/** The contact file behind a sample row, with the requests that belong to that contact. */
export function sampleContactDetail(contactId: string, now = new Date()): ContactDetail | null {
  const contact = sampleContacts.find((c) => c.id === contactId);
  if (!contact) return null;
  const [firstName = "", lastName = ""] = contact.name.split(" ");
  const added = new Date(now.getTime() - 9 * 86_400_000).toISOString();
  return {
    ...contact,
    firstName,
    lastName,
    source: "Recomandare",
    notes: "Preferă vizionările după ora 17. Caută un apartament luminos, aproape de parc.",
    consentMethod: contact.consent ? "verbal" : null,
    consentAt: contact.consent ? added : null,
    createdAt: added,
    requests: sampleRequests(now).filter((r) => r.contact?.id === contactId),
  };
}

export function sampleNotices(now = new Date()): Notice[] {
  const ago = (minutes: number) => new Date(now.getTime() - minutes * 60_000).toISOString();
  return [
    { id: id(601), kind: "lead", title: "Lead nou: Cristina Mostră", body: "2 camere lângă parc, până la 100.000 €", createdAt: ago(18), read: false, opens: { screen: "lead", id: id(306) }, webUrl: null },
    { id: id(608), kind: "portal", title: "Anunțul „Garsonieră renovată lângă metrou | Comision 0%” este publicat pe Housera", body: null, createdAt: ago(35), read: false, opens: { screen: "property", id: id(102) }, webUrl: null, display: { title: "Publicat pe Housera", detail: "Garsonieră renovată lângă metrou | Comision 0%", tone: "success" } },
    { id: id(609), kind: "portal", title: "cauta.ro: eroare la HB-104 – Apartament 2 camere, bloc nou", body: "cauta.ro: Lipsește suprafața utilă.", createdAt: ago(50), read: false, opens: { screen: "portals", id: id(104) }, webUrl: null, display: { title: "Eroare la cauta.ro", detail: "HB-104 · Apartament 2 camere, bloc nou — Lipsește suprafața utilă.", tone: "error" } },
    { id: id(602), kind: "match", title: "Potrivire 82%: Apartament 3 camere, vedere spre parc pentru Ioana Model", body: "Îndeplinite: Zonă, Număr camere.", createdAt: ago(140), read: false, opens: { screen: "request", id: id(501) }, webUrl: null, display: { title: "Potrivire 82% pentru Ioana Model", detail: "Apartament 3 camere, vedere spre parc — Îndeplinite: Zonă, Număr camere.", tone: "info" } },
    { id: id(603), kind: "portal", title: "Anunț publicat", body: "Garsonieră renovată lângă metrou", createdAt: ago(60 * 27), read: true, opens: { screen: "property", id: id(102) }, webUrl: null },
    { id: id(607), kind: "other", title: "Propunere de colaborare primită", body: "Agenția Model propune un client pentru „Apartament 3 camere, vedere spre parc”.", createdAt: ago(60 * 3), read: false, opens: null, webUrl: null, collaboration: { proposalId: id(952) } },
    { id: id(610), kind: "other", title: "Răspuns la tichetul tău de suport", body: "Suportul Habitoo a răspuns la „Nu pot încărca fotografii la o proprietate”.", createdAt: ago(60 * 4), read: false, opens: null, webUrl: null, ticket: { id: id(701) } },
    { id: id(610), kind: "portal", title: "Anunțul Apartament 3 camere, vedere spre parc a expirat pe Storia/OLX și a fost debifat.", body: "Expirat pe Storia", createdAt: ago(60 * 6), read: true, opens: { screen: "portals", id: id(101) }, webUrl: null, display: { title: "Expirat pe Storia/OLX", detail: "Apartament 3 camere, vedere spre parc — a fost debifat", tone: "info" } },
    { id: id(604), kind: "activity", title: "Vizionare mâine la 11:00", body: "Apartament 2 camere, bloc nou", createdAt: ago(60 * 29), read: true, opens: null, webUrl: null },
    { id: id(605), kind: "portal", title: "Anunț actualizat", body: "Apartament 3 camere, vedere spre parc", createdAt: ago(60 * 52), read: true, opens: { screen: "portals", id: id(101) }, webUrl: null },
    { id: id(606), kind: "portal", title: "Anunț publicat", body: "Apartament 2 camere, bloc nou", createdAt: ago(60 * 75), read: true, opens: { screen: "portals", id: id(104) }, webUrl: null },
  ];
}

/** One page of sample notifications, as the CRM would answer for a filter. */
export function sampleNoticePage(
  filter: "main" | "unread" | "portal",
  now = new Date(),
): Pick<ListMobileNotificationsOutput, "notifications" | "hasMore" | "portal"> & { portalDays: NonNullable<ListMobileNotificationsOutput["portalDays"]> | null } {
  const all = sampleNotices(now);
  const portal = all.filter((n) => n.kind === "portal");
  const notifications = filter === "portal" ? portal : all.filter((n) => n.kind !== "portal" && (filter === "main" || !n.read));
  // The published listings, one group a day, as the CRM sums them up.
  const days = portal
    .filter((n) => n.title === "Anunț publicat")
    .map((n) => ({ day: n.createdAt.slice(0, 10), kind: "published" as const, listings: 1, portals: 1, errors: 0, at: n.createdAt, unread: !n.read }))
    .filter((group) => filter === "main" || group.unread);
  return {
    notifications,
    hasMore: false,
    portal: filter === "portal" ? null : { total: portal.length, unread: portal.filter((n) => !n.read).length },
    portalDays: filter === "portal" ? null : days,
  };
}

export const sampleAiOverview: AiOverview = {
  used: 120,
  limit: 300,
  resetOn: null,
  descriptionEnabled: true,
  descriptionCost: 5,
  correctionEnabled: true,
  correctionCost: 1,
  suggestionsEnabled: true,
  suggestionsCost: 2,
  leadAssistEnabled: true,
  leadAssistCost: 1,
  summaryEnabled: true,
  summaryCost: 2,
  assistantEnabled: true,
  autofillEnabled: true,
  autofillCost: 5,
  callNoteEnabled: true,
  callNoteCost: 2,
  studioEnabled: true,
  floorPlannerEnabled: true,
};

export const sampleHabiStart: HabiStart = {
  enabled: true,
  message: null,
  suggestions: [
    { label: "Ce am de făcut azi?", message: "Ce am de făcut azi?" },
    { label: "Lead-uri fără revenire", message: "Care lead-uri nu au follow-up programat?" },
  ],
};

export const sampleHabiTurn: HabiTurn = {
  entries: [{ content: "Azi mai ai 2 vizionări și 2 lead-uri noi care așteaptă primul răspuns. Începe cu Cristina Mostră: caută 2 camere lângă parc, până la 100.000 €.", warnings: [], note: null, copyable: false }],
  conversationId: null,
  approval: null,
  approvalTouched: false,
  error: null,
  opens: null,
};

export const sampleAutofill: Autofill = {
  fields: [
    { key: "bedrooms", label: "Dormitoare", value: 2, valueText: "2", source: "din text", review: false, formOnly: false },
    { key: "balcony", label: "Balcon", value: true, valueText: "Da", source: "din poze", review: true, formOnly: false },
    { key: "price", label: "Preț", value: 185000, valueText: "185000", source: "din text", review: false, formOnly: true },
  ],
  corrections: [],
  description: null,
  photosUsed: 6,
};

export const sampleCallNote: CallNote = {
  activity: "Am vorbit despre un apartament cu 3 camere în Aviatorilor.",
  followup: { excerpt: "Revin cu oferte săptămâna viitoare", date: null },
  changes: [
    { field: "kind", text: "Clientul a menționat vrea să cumpere", evidence: "vrea să cumpere", value: "buy" },
    { field: "rooms_min", text: "Clientul a menționat minimum 3 camere", evidence: "3 camere", value: 3 },
  ],
};

export const sampleCheck: ListingCheck = {
  score: 73,
  issues: [
    { severity: "required", message: "Anunțul nu are o poză principală.", field: "Poze" },
    { severity: "recommended", message: "Descrierea are sub 300 de caractere.", field: "Descriere" },
    { severity: "recommended", message: "Adaugă cel puțin 5 poze.", field: "Poze" },
    { severity: "optional", message: "Anul construcției nu este completat.", field: "An construcție" },
  ],
};

export const sampleSuggestions: Suggestions = {
  title: "Apartament 3 camere decomandat, Aviatorilor",
  description: null,
  fields: [],
  questions: ["Apartamentul are loc de parcare?", "Ce tip de încălzire are?"],
  price: null,
};

export function sampleLeadAi(): LeadAi {
  return {
    insight: {
      id: "00000000-0000-4000-8000-000000000001",
      analyzedAt: new Date().toISOString(),
      intent: "vrea vizionare",
      score: 82,
      scoreReason: "A cerut o vizionare și a spus bugetul.",
      draft: "Bună ziua, ne-ați contactat pentru apartamentul cu 3 camere din Aviatorilor. Când v-ar fi potrivit să îl vedeți?",
      hasRequest: false,
      requestConfirmed: false,
      changes: [
        { field: "kind", text: "Clientul a menționat vrea să cumpere", evidence: "vreau să cumpăr" },
        { field: "rooms_min", text: "Clientul a menționat minimum 3 camere", evidence: "cel puțin 3 camere" },
      ],
    },
    hasNote: false,
    email: null,
  };
}

export const sampleSummary = "Cerere înregistrată: Cerere de cumpărare. Minimum 3 camere. Următorul pas recomandat: discută cu clientul despre o posibilă vizionare.";

// ── Anunțuri particulari: made-up listings, with the bundled generated pictures. ──

const OWNER_SOURCES = [
  { value: "storia", label: "Storia" },
  { value: "imobiliare", label: "Imobiliare.ro" },
  { value: "olx", label: "OLX" },
  { value: "romimo", label: "Romimo" },
  { value: "imoradar", label: "Imoradar24" },
  { value: "anuntul", label: "Anuntul.ro" },
  { value: "homezz", label: "Homezz.ro" },
];

type SampleOwner = OwnerListing & { deal: "sale" | "rent"; category: "apartamente" | "case"; description: string; phone: string | null; yearBuilt: number | null; photos: (string | null)[] };

function sampleOwners(now = new Date()): SampleOwner[] {
  const park = cover(require("../assets/sample-living-room.jpg"));
  const studio = cover(require("../assets/sample-studio.jpg"));
  const house = cover(require("../assets/sample-house.jpg"));
  const flat = cover(require("../assets/sample-new-flat.jpg"));
  const ago = (hours: number) => new Date(now.getTime() - hours * 3_600_000).toISOString();
  const base = { currency: "EUR", photoCount: 2 };
  return [
    { ...base, id: id(701), title: "Proprietar, apartament 3 camere lângă parc", price: 126000, priceSuffix: "", transactionLabel: "Vânzare", propertyType: "Apartament", rooms: 3, surface: 76, floor: "4",
      place: "Parcul Teilor, Sector 2, București", source: "anuntul", sourceLabel: "Anuntul.ro", firstSeenAt: ago(2), isNewToday: true, photoUrl: park, hasPhone: true, deal: "sale", category: "apartamente",
      description: "Apartament decomandat, cu vedere spre parc, bucătărie închisă și două balcoane. Bloc reabilitat termic, centrală proprie. Vând direct, fără intermediari.", phone: "0700 000 101", yearBuilt: 1986, photos: [park, flat] },
    { ...base, id: id(702), title: "Garsonieră mobilată, aproape de metrou", price: 410, priceSuffix: " / lună", transactionLabel: "Închiriere", propertyType: "Apartament", rooms: 1, surface: 33, floor: "Parter",
      place: "Piața Florilor, Sector 3, București", source: "olx", sourceLabel: "OLX", firstSeenAt: ago(5), isNewToday: true, photoUrl: studio, hasPhone: false, deal: "rent", category: "apartamente",
      description: "Garsonieră renovată anul acesta, mobilată și utilată complet. Disponibilă imediat.", phone: null, yearBuilt: null, photos: [studio, park] },
    { ...base, id: id(703), title: "Casă cu grădină, 4 camere, proprietar", price: 209000, priceSuffix: "", transactionLabel: "Vânzare", propertyType: "Casă", rooms: 4, surface: 140, floor: null,
      place: "Cartierul Verde, Ilfov", source: "storia", sourceLabel: "Storia", firstSeenAt: ago(30), isNewToday: false, photoUrl: house, hasPhone: false, deal: "sale", category: "case",
      description: "Casă pe un singur nivel, teren de 420 m², garaj și anexă. Toate utilitățile.", phone: null, yearBuilt: 2012, photos: [house, park] },
    { ...base, id: id(704), title: "Apartament 2 camere, bloc nou", price: 92000, priceSuffix: "", transactionLabel: "Vânzare", propertyType: "Apartament", rooms: 2, surface: 55, floor: "2",
      place: "Parcul Teilor, Sector 2, București", source: "homezz", sourceLabel: "Homezz.ro", firstSeenAt: ago(75), isNewToday: false, photoUrl: flat, hasPhone: true, deal: "sale", category: "apartamente",
      description: "Apartament la prima utilizare, finisaje alese de proprietar, loc de parcare inclus.", phone: "0700 000 104", yearBuilt: 2023, photos: [flat, studio] },
  ];
}

const strip = ({ deal: _deal, category: _category, description: _description, phone: _phone, yearBuilt: _year, photos: _photos, ...listing }: SampleOwner): OwnerListing => listing;

/** The made-up list, filtered and sorted the way the server does it, so the filters can be tried in a screenshot. */
export function sampleOwnerPage(filters: OwnerFilters, page: number): OwnerListingPage {
  const all = sampleOwners();
  const q = filters.q.trim().toLowerCase();
  const between = (value: number | null, min: string, max: string) => {
    const low = typedNumber(min);
    const high = typedNumber(max);
    return (low === null || (value !== null && value >= low)) && (high === null || (value !== null && value <= high));
  };
  const found = all.filter(
    (l) =>
      (!q || `${l.title} ${l.description}`.toLowerCase().includes(q)) &&
      (!filters.transaction || (filters.transaction === "sale" ? l.deal === "sale" : filters.transaction === "rent" && l.deal === "rent")) &&
      (!filters.category || l.category === filters.category) &&
      (filters.places.length === 0 || filters.places.some((p) => l.place.includes(p.label.split(" — ")[0] ?? ""))) &&
      (filters.rooms.length === 0 || (l.rooms !== null && filters.rooms.includes(Math.min(l.rooms, 5)))) &&
      between(l.price, filters.priceMin, filters.priceMax) &&
      between(l.surface, filters.surfaceMin, filters.surfaceMax) &&
      (!filters.source || l.source === filters.source) &&
      (!filters.externalId.trim() || l.id.endsWith(filters.externalId.trim())) &&
      (filters.days === null || (filters.days === 0 ? l.isNewToday : true)),
  );
  const by = { newest: () => 0, price_asc: (a: SampleOwner, b: SampleOwner) => (a.price ?? 0) - (b.price ?? 0), price_desc: (a: SampleOwner, b: SampleOwner) => (b.price ?? 0) - (a.price ?? 0), surface_desc: (a: SampleOwner, b: SampleOwner) => (b.surface ?? 0) - (a.surface ?? 0) }[filters.sort];
  return { listings: page === 0 ? [...found].sort(by).map(strip) : [], total: found.length, newToday: found.filter((l) => l.isNewToday).length, hasMore: false, sources: OWNER_SOURCES };
}

export function sampleOwnerListing(listingId: string): OwnerListingDetail {
  const found = sampleOwners().find((l) => l.id === listingId) ?? sampleOwners()[0]!;
  return {
    ...strip(found),
    description: found.description,
    images: found.photos.filter((url): url is string => url !== null),
    pricePerM2: found.deal === "sale" && found.price !== null && found.surface ? Math.round(found.price / found.surface) : null,
    yearBuilt: found.yearBuilt,
    phone: found.phone,
    originalUrl: "https://example.com/anunt-exemplu",
    importedPropertyId: null,
    approachEnabled: true,
    approachCost: 1,
  };
}

export function sampleOwnerComments(now = new Date()): OwnerComment[] {
  return [
    { id: id(751), authorName: "Mihai Exemplu", agencyName: "Agenția Demo", body: "Am vorbit cu proprietarul ieri: acceptă colaborare, fără exclusivitate.", createdAt: new Date(now.getTime() - 26 * 3_600_000).toISOString() },
    { id: id(752), authorName: "Ana Exemplu", agencyName: "Agenția Exemplu", body: "Răspunde mai ușor după ora 18.", createdAt: new Date(now.getTime() - 3 * 3_600_000).toISOString() },
  ];
}

export function sampleOwnerPlaces(ask: { q?: string; parent?: string }): OwnerPlace[] {
  const place = (token: string, label: string, path: string, count: number, level: number, hasChildren: boolean): OwnerPlace => ({ token, label, path, count, level, hasChildren });
  const counties = [place("b", "București", "București", 3, 1, true), place("if", "Ilfov", "Ilfov", 1, 1, false)];
  const sectors = [place("b-s2", "Sector 2", "Sector 2 — București", 2, 2, true), place("b-s3", "Sector 3", "Sector 3 — București", 1, 2, true)];
  const hoods = [place("b-s2-teilor", "Parcul Teilor", "Parcul Teilor — Sector 2 — București", 2, 3, false), place("b-s3-florilor", "Piața Florilor", "Piața Florilor — Sector 3 — București", 1, 3, false)];
  const q = ask.q?.trim().toLowerCase() ?? "";
  if (q.length >= 2) return [...counties, ...sectors, ...hoods].filter((p) => p.label.toLowerCase().includes(q));
  if (ask.parent === "b") return sectors;
  if (ask.parent?.startsWith("b-s")) return hoods.filter((p) => p.token.startsWith(ask.parent ?? ""));
  return ask.parent ? [] : counties;
}

/* ---------- Argus, made up: the tab can be tried in Quick view without an Argus account. ---------- */

export const sampleArgusStatus = (): ArgusStatus => ({ connected: true, canConnect: false, approachEnabled: true, approachCost: 1 });

const ARGUS_SAMPLES: (ArgusListing & { deal: "sale" | "rent"; description: string; phones: string[] })[] = [
  { id: "argus-801", title: "Apartament 2 camere, proprietar, Parcul Teilor", price: 88500, currency: "EUR", rooms: 2, surface: 52, yearBuilt: 1984, floor: "3/8", place: "Parcul Teilor, București, București",
    sourceName: "Site de anunțuri", url: "https://example.com/argus-exemplu-1", date: "2026-12-27", listedByLabel: "Proprietar", transactionLabel: "Vânzare", propertyTypeLabel: "Apartament", hasImage: true,
    deal: "sale", description: "Apartament semidecomandat, renovat, cu centrală proprie și balcon închis. Vând direct.", phones: ["0700 000 201"] },
  { id: "argus-802", title: "Casă 4 camere cu curte, direct proprietar", price: 174000, currency: "EUR", rooms: 4, surface: 128, yearBuilt: 2009, floor: null, place: "Cartierul Verde, Ilfov",
    sourceName: "Ziar local", url: "https://example.com/argus-exemplu-2", date: "2026-12-24", listedByLabel: "Proprietar", transactionLabel: "Vânzare", propertyTypeLabel: "Casă", hasImage: true,
    deal: "sale", description: "Casă pe parter și mansardă, teren de 380 m², toate utilitățile.", phones: [] },
  { id: "argus-803", title: "Garsonieră de închiriat, lângă metrou", price: 380, currency: "EUR", rooms: 1, surface: 31, yearBuilt: null, floor: "Parter", place: "Piața Florilor, București, București",
    sourceName: "Site de anunțuri", url: null, date: "2026-12-21", listedByLabel: "Proprietar", transactionLabel: "Închiriere", propertyTypeLabel: "Apartament", hasImage: false,
    deal: "rent", description: "Garsonieră mobilată, liberă de la întâi.", phones: ["0700 000 203"] },
];
const argusCard = ({ deal: _deal, description: _description, phones: _phones, ...card }: (typeof ARGUS_SAMPLES)[number]): ArgusListing => card;

export function sampleArgusPage(filters: ArgusFilters, page: number): ArgusPage {
  const low = (text: string) => typedNumber(text);
  const found = ARGUS_SAMPLES.filter(
    (l) =>
      (!filters.transaction || l.deal === filters.transaction) &&
      (!filters.propertyType || l.propertyTypeLabel === filters.propertyType.label) &&
      (filters.rooms.length === 0 || (l.rooms !== null && filters.rooms.includes(Math.min(l.rooms, 5)))) &&
      (!filters.county || (l.place ?? "").includes(filters.county.name)) &&
      (low(filters.priceMin) === null || (l.price ?? 0) >= (low(filters.priceMin) ?? 0)) &&
      (low(filters.priceMax) === null || (l.price ?? 0) <= (low(filters.priceMax) ?? 0)) &&
      (low(filters.surfaceMin) === null || (l.surface ?? 0) >= (low(filters.surfaceMin) ?? 0)) &&
      (low(filters.surfaceMax) === null || (l.surface ?? 0) <= (low(filters.surfaceMax) ?? 0)),
  );
  return { listings: page === 1 ? found.map(argusCard) : [], total: found.length, page, hasMore: false };
}

export function sampleArgusListing(listingId: string): ArgusDetail {
  const found = ARGUS_SAMPLES.find((l) => l.id === listingId) ?? ARGUS_SAMPLES[0]!;
  const photos = found.hasImage ? [cover(require("../assets/sample-new-flat.jpg")), cover(require("../assets/sample-living-room.jpg"))].filter((url): url is string => url !== null) : [];
  const details: [string, string | null][] = [
    ["Camere", found.rooms !== null ? String(found.rooms) : null],
    ["Suprafață utilă (m²)", found.surface !== null ? String(found.surface) : null],
    ["An construcție", found.yearBuilt !== null ? String(found.yearBuilt) : null],
    ["Etaj", found.floor],
  ];
  return {
    ...argusCard(found),
    description: found.description,
    images: photos.map((full) => ({ full, thumb: null })),
    details: details.flatMap(([label, value]) => (value ? [{ label, value }] : [])),
    mapUrl: null,
  };
}

export const sampleArgusContact = (listingId: string): string[] => (ARGUS_SAMPLES.find((l) => l.id === listingId) ?? ARGUS_SAMPLES[0]!).phones;

export function sampleArgusPlaces(kind: ArgusPlaceKind, ask: { countyId?: number; cityId?: number; q?: string }): ArgusPlace[] {
  const all: Record<ArgusPlaceKind, (ArgusPlace & { under?: number })[]> = {
    counties: [{ id: 1, name: "București" }, { id: 2, name: "Ilfov" }],
    cities: [{ id: 11, name: "București", under: 1 }, { id: 21, name: "Cartierul Verde", under: 2 }, { id: 22, name: "Satul Nou", under: 2 }],
    areas: [{ id: 111, name: "Parcul Teilor", under: 11 }, { id: 112, name: "Piața Florilor", under: 11 }],
  };
  const under = kind === "cities" ? ask.countyId : kind === "areas" ? ask.cityId : undefined;
  const q = ask.q?.trim().toLowerCase() ?? "";
  return all[kind].filter((p) => (under === undefined || p.under === under) && (!q || p.name.toLowerCase().includes(q))).map(({ id: placeId, name }) => ({ id: placeId, name }));
}

export const sampleArgusTypes = (): ArgusPropertyType[] => [{ id: 1, label: "Apartament" }, { id: 2, label: "Casă" }, { id: 3, label: "Teren" }];


/* ----- Contracte (MB3): documente inventate, ținute doar în memorie ----- */

const NOT_VERIFIED = "Contractul este bilingv și traducerea nu a fost verificată. Bifează „Am verificat traducerea” înainte de a-l trimite la semnat.";
const KINDS = [
  { value: "rent_agreement", label: "Contract de închiriere" },
  { value: "exclusive_representation", label: "Contract de reprezentare exclusivă" },
  { value: "commission", label: "Contract de comision" },
  { value: "loan_for_use", label: "Contract de comodat" },
  { value: "viewing", label: "Contract de vizionare" },
  { value: "reservation", label: "Contract de rezervare" },
];
const STATUSES = [
  { value: "draft", label: "Ciornă", tone: "neutral" },
  { value: "pending_signature", label: "În așteptare", tone: "warning" },
  { value: "partially_signed", label: "Parțial semnat", tone: "info" },
  { value: "signed", label: "Semnat complet", tone: "success" },
  { value: "cancelled", label: "Anulat", tone: "danger" },
] as const;
const ago = (days: number, hour = 10) => {
  const at = new Date();
  at.setDate(at.getDate() - days);
  at.setHours(hour, 15, 0, 0);
  return at.toISOString();
};
const sampleParty = (n: number, roleLabel: string, fullName: string, over: Partial<ContractDetail["parties"][number]> = {}): ContractDetail["parties"][number] => ({
  id: id(900 + n), roleLabel, fullName, email: null, phone: null, state: "waiting", stateLabel: "În așteptare", signedAt: null, linkExpiresAt: null, canSend: true, canSignHere: true, ...over,
});
const signedParty = (n: number, roleLabel: string, fullName: string, days: number) =>
  sampleParty(n, roleLabel, fullName, { state: "signed", stateLabel: "Semnat", signedAt: ago(days, 12), canSend: false, canSignHere: false });
const RENT_TEXT = [
  "CONTRACT DE INCHIRIERE", "", "Art. 1. Obiectul contractului", "Proprietarul da in chirie apartamentul situat in Strada Exemplu nr. 10, pentru locuit.", "",
  "Art. 2. Chiria", "Chiria lunara este de 450 EUR si se plateste pana in data de 5 a fiecarei luni.", "", "Art. 3. Durata", "Contractul se incheie pe 12 luni.",
];
const plain = (rows: string[]) => rows.map((ro) => ({ ro, translated: null }));

let contractSamples: ContractDetail[] | null = null;
function contracts(): ContractDetail[] {
  contractSamples ??= [
    {
      id: id(801), title: "Contract de închiriere — Apartament 2 camere, Parcul Teilor", kind: "rent_agreement", kindLabel: "Contract de închiriere", status: "draft", statusLabel: "Ciornă", statusTone: "neutral",
      number: "CT-2026-0042", clientName: "Ioana Exemplu", propertyTitle: "Apartament 2 camere, Parcul Teilor", createdAt: ago(0, 9), signedAt: null, partiesTotal: 2, partiesSigned: 0, sentAt: null,
      property: null, contactId: null, price: 450, currency: "EUR", commission: null, durationDays: 365, language: { code: "en", name: "Engleză", label: "Română + engleză" },
      translation: { verified: false, verifiedByName: null, verifiedAt: null, canVerify: true, locked: false, problem: null },
      text: [
        { ro: "CONTRACT DE INCHIRIERE", translated: "LEASE AGREEMENT" }, { ro: "", translated: null },
        { ro: "Art. 1. Obiectul contractului", translated: "Art. 1. Subject of the agreement" },
        { ro: "Proprietarul da in chirie apartamentul situat in Strada Exemplu nr. 10, pentru locuit.", translated: "The landlord lets the apartment located at Strada Exemplu nr. 10, for residential use." },
        { ro: "", translated: null }, { ro: "Art. 2. Chiria", translated: "Art. 2. Rent" },
        { ro: "Chiria lunara este de 450 EUR si se plateste pana in data de 5 a fiecarei luni.", translated: "The monthly rent is 450 EUR and is paid by the 5th of each month." },
        { ro: "", translated: null },
        { ro: "Prezentul contract a fost întocmit în limba română și în limba engleză. În caz de neconcordanță între cele două versiuni, prevalează versiunea în limba română.", translated: "This agreement has been drawn up in Romanian and in English. In case of discrepancy between the two versions, the Romanian version shall prevail." },
      ],
      gdprNotice: null,
      inventory: [
        { name: "Frigider", quantity: 1, condition: "Buna", notes: "", translatedName: "Refrigerator", translatedCondition: "Good", translatedNotes: null },
        { name: "Canapea extensibila", quantity: 1, condition: "Nou", notes: "Cu husa", translatedName: "Sofa bed", translatedCondition: "New", translatedNotes: "With cover" },
      ],
      parties: [sampleParty(1, "Proprietar", "Mihai Exemplu", { email: "mihai@example.com" }), sampleParty(2, "Chiriaș", "Ioana Exemplu", { phone: "0700 000 301" })],
      send: { possible: true, refusal: NOT_VERIFIED }, canCancel: true,
    },
    {
      id: id(802), title: "Contract de reprezentare exclusivă — Casă 4 camere, Cartierul Verde", kind: "exclusive_representation", kindLabel: "Contract de reprezentare exclusivă", status: "partially_signed",
      statusLabel: "Parțial semnat", statusTone: "info", number: "CT-2026-0041 · seria RE nr. 17", clientName: "Andrei Exemplu", propertyTitle: "Casă 4 camere, Cartierul Verde", createdAt: ago(2), signedAt: null,
      partiesTotal: 2, partiesSigned: 1, sentAt: ago(2, 11), property: null, contactId: null, price: 174000, currency: "EUR", commission: "2%", durationDays: 90, language: null, translation: null,
      text: plain(["CONTRACT DE REPREZENTARE EXCLUSIVA", "", "Art. 1. Clientul acorda agentiei dreptul exclusiv de a promova imobilul.", "", "Art. 2. Comisionul agentiei este de 2% din pretul de vanzare."]),
      gdprNotice: plain(["NOTĂ DE INFORMARE PRIVIND PRELUCRAREA DATELOR CU CARACTER PERSONAL", "", "Datele dumneavoastră sunt prelucrate pentru încheierea și executarea contractului."]), inventory: null,
      parties: [signedParty(3, "Agent", "Ana Exemplu", 2), sampleParty(4, "Client", "Andrei Exemplu", { email: "andrei@example.com", state: "link", stateLabel: "Link trimis", linkExpiresAt: ago(-5) })],
      send: { possible: true, refusal: null }, canCancel: true,
    },
    {
      id: id(803), title: "Contract de închiriere — Garsonieră, Centru", kind: "rent_agreement", kindLabel: "Contract de închiriere", status: "signed", statusLabel: "Semnat complet", statusTone: "success",
      number: "CT-2026-0038", clientName: "Elena Exemplu", propertyTitle: "Garsonieră, Centru", createdAt: ago(9), signedAt: ago(7, 16), partiesTotal: 2, partiesSigned: 2, sentAt: ago(9, 12), property: null, contactId: null,
      price: 320, currency: "EUR", commission: null, durationDays: 365, language: null, translation: null, text: plain(RENT_TEXT), gdprNotice: null, inventory: null,
      parties: [signedParty(5, "Proprietar", "Radu Exemplu", 8), signedParty(6, "Chiriaș", "Elena Exemplu", 7)], send: { possible: false, refusal: null }, canCancel: false,
    },
    {
      // DP2: două persoane pe fiecare parte — patru semnatari.
      id: id(805), title: "Contract de închiriere — Apartament 3 camere, Aleea Model", kind: "rent_agreement", kindLabel: "Contract de închiriere", status: "draft", statusLabel: "Ciornă", statusTone: "neutral",
      number: "CT-2026-0041", clientName: "Ana Exemplu și Mara Născocită", propertyTitle: "Apartament 3 camere, Aleea Model", createdAt: ago(1, 14), signedAt: null, partiesTotal: 4, partiesSigned: 0, sentAt: null,
      property: null, contactId: null, price: 600, currency: "EUR", commission: null, durationDays: 365, language: null, translation: null, text: plain(RENT_TEXT), gdprNotice: null, inventory: null,
      parties: [
        sampleParty(11, "Proprietar", "Ana Exemplu", { email: "ana@example.com" }), sampleParty(12, "Proprietar", "Mara Născocită", { phone: "0700 000 311" }),
        sampleParty(13, "Chiriaș", "Ion Fictiv", { email: "ion@example.com" }), sampleParty(14, "Chiriaș", "Dan Inventat", { phone: "0700 000 312" }),
      ],
      send: { possible: true, refusal: null }, canCancel: true,
    },
    {
      id: id(804), title: "Contract de vizionare — Dan Exemplu", kind: "viewing", kindLabel: "Contract de vizionare", status: "draft", statusLabel: "Ciornă", statusTone: "neutral", number: "CT-2026-0040 · nr. 8",
      clientName: "Dan Exemplu", propertyTitle: null, createdAt: ago(1), signedAt: null, partiesTotal: 1, partiesSigned: 0, sentAt: null, property: null, contactId: null, price: null, currency: null, commission: null,
      durationDays: null, language: null, translation: null,
      text: plain(["CONTRACT DE VIZIONARE", "", "Clientul confirma vizionarea urmatoarelor imobile:", "Referință · Adresă · Preț", "HB-1042 · Strada Exemplu 10 · 88.500 EUR", "HB-1050 · Strada Model 4 · 92.000 EUR"]),
      gdprNotice: null, inventory: null, parties: [sampleParty(7, "Client", "Dan Exemplu", { phone: "0700 000 302" })], send: { possible: true, refusal: null }, canCancel: true,
    },
  ];
  return contractSamples;
}

const sampleContract = (contractId: string) => contracts().find((c) => c.id === contractId) ?? contracts()[0]!;

export function sampleContractList(filters: ContractFilters): ContractList {
  const q = filters.q.trim().toLowerCase();
  const found = contracts().filter((c) => (!q || c.title.toLowerCase().includes(q)) && (!filters.status || c.status === filters.status) && (!filters.kind || c.kind === filters.kind));
  return {
    contracts: found.map(({ id: contractId, title, kind, kindLabel, status, statusLabel, statusTone, number, clientName, propertyTitle, createdAt, signedAt, partiesTotal, partiesSigned }) =>
      ({ id: contractId, title, kind, kindLabel, status, statusLabel, statusTone, number, clientName, propertyTitle, createdAt, signedAt, partiesTotal, partiesSigned })),
    kinds: KINDS,
    statuses: STATUSES.map(({ value, label }) => ({ value, label })),
    truncated: false,
  };
}

export const sampleContractDetail = (contractId: string): ContractDetail => {
  const contract = sampleContract(contractId);
  return { ...contract, canEditInventory: contract.status === "draft" && contract.inventory !== null, inventoryConditions: ["Nou", "Foarte buna", "Buna", "Uzata", "Defecta"] };
};

function changeSample(contractId: string, change: (contract: ContractDetail) => ContractDetail) {
  contractSamples = contracts().map((c) => (c.id === contractId ? change(c) : c));
}
const withStatus = (contract: ContractDetail, value: (typeof STATUSES)[number]["value"]): ContractDetail => {
  const status = STATUSES.find((s) => s.value === value)!;
  return { ...contract, status: status.value, statusLabel: status.label, statusTone: status.tone };
};

export function sampleContractReview(contractId: string, verified: boolean) {
  const verifiedAt = verified ? new Date().toISOString() : null;
  changeSample(contractId, (c) => ({
    ...c,
    translation: c.translation ? { ...c.translation, verified, verifiedByName: verified ? sampleProfile.name : null, verifiedAt } : null,
    send: { ...c.send, refusal: verified ? null : NOT_VERIFIED },
  }));
  return { verified, verifiedByName: verified ? sampleProfile.name : null, verifiedAt };
}

export function sampleContractSend(contractId: string, partyIds: string[]): ContractLink[] {
  const contract = sampleContract(contractId);
  const chosen = contract.parties.filter((party) => party.canSend && partyIds.includes(party.id));
  changeSample(contractId, (c) => ({
    ...withStatus(c, c.status === "draft" ? "pending_signature" : (c.status as (typeof STATUSES)[number]["value"])),
    sentAt: new Date().toISOString(),
    translation: c.translation ? { ...c.translation, canVerify: false, locked: true } : null,
    parties: c.parties.map((party) => (chosen.some((p) => p.id === party.id) ? { ...party, state: "link" as const, stateLabel: "Link trimis", linkExpiresAt: ago(-7) } : party)),
  }));
  return chosen.map((party, i) => ({ partyId: party.id, fullName: party.fullName, email: party.email, url: `https://example.com/semnare?t=exemplu-${i + 1}` }));
}

/** „Semnează pe loc” în datele demonstrative: partea primește un link, ca la trimitere; nimic nu se semnează. */
export function sampleContractSignHere(contractId: string, partyId: string): { url: string } {
  sampleContractSend(contractId, [partyId]);
  return { url: "https://example.com/semnare?t=exemplu-pe-loc" };
}

export function sampleContractCancel(contractId: string) {
  changeSample(contractId, (c) => ({
    ...withStatus(c, "cancelled"), canCancel: false, send: { possible: false, refusal: null },
    translation: c.translation ? { ...c.translation, canVerify: false, locked: true } : null,
    parties: c.parties.map((party) => ({ ...party, canSend: false, canSignHere: false, state: party.state === "signed" ? party.state : ("waiting" as const), stateLabel: party.state === "signed" ? party.stateLabel : "În așteptare", linkExpiresAt: null })),
  }));
}

export const sampleContractDocument = () => ({ url: "https://example.com/contract-exemplu.pdf", signed: false, validMinutes: 10 });

/* ----- Contract nou (MB4): formular și răspunsuri inventate, ținute doar în memorie ----- */

const NEW_KINDS: Pick<ContractForm["kinds"][number], "kind" | "label" | "slots" | "note" | "startTarget">[] = [
  { kind: "rent_agreement", label: "Contract de închiriere", note: null, startTarget: "tenant", slots: [{ target: "landlord", label: "Proprietar", title: "1. Proprietar (locator)", linkable: false }, { target: "tenant", label: "Chiriaș", title: "2. Chiriaș (locatar)", linkable: true }] },
  { kind: "exclusive_representation", label: "Contract de reprezentare exclusivă", note: null, startTarget: "beneficiary", slots: [{ target: "beneficiary", label: "Beneficiar", title: "Beneficiar", linkable: true }] },
  { kind: "commission", label: "Contract de comision", note: null, startTarget: "client", slots: [{ target: "client", label: "Client", title: "1. Client", linkable: true }] },
  { kind: "loan_for_use", label: "Contract de comodat", note: null, startTarget: "borrower", slots: [{ target: "lender", label: "Comodant", title: "1. Comodant", linkable: true }, { target: "borrower", label: "Comodatar", title: "2. Comodatar", linkable: true }] },
  { kind: "viewing", label: "Contract de vizionare", note: "Setează seria în Setări → Numerotare contracte", startTarget: "client", slots: [{ target: "client", label: "Client", title: "1. Client", linkable: true }] },
];
const NEW_LANGUAGES = [
  ["en", "Engleză", "English"], ["bg", "Bulgară", "Български"], ["fr", "Franceză", "Français"], ["de", "Germană", "Deutsch"], ["el", "Greacă", "Ελληνικά"], ["it", "Italiană", "Italiano"],
  ["hu", "Maghiară", "Magyar"], ["pl", "Poloneză", "Polski"], ["es", "Spaniolă", "Español"], ["tr", "Turcă", "Türkçe"], ["uk", "Ucraineană", "Українська"],
] as const;
const STORED_NOTE = "Datele actului sunt salvate pe fișa clientului și se completează automat la creare.";

const propertyChoice = (property: PropertyListItem) => ({ id: property.id, label: `${property.reference ? `${property.reference} · ` : ""}${property.title}` });

export function sampleContractProperty(propertyId: string): ContractPropertyPrefill | null {
  const property = sampleProperties().find((p) => p.id === propertyId);
  if (!property) return null;
  const [street = "", city = ""] = property.address.split(", ");
  const priceText = property.price == null ? "" : String(property.price);
  const owner = sampleContacts[2]!;
  return {
    ...propertyChoice(property),
    address: property.address,
    classic: {
      rent: priceText, currency: property.currency, commission: "2", negotiable: "DA",
      exclusiveProperty: {
        locality: city, street: street.replace(/\s\d+$/, ""), streetNumber: /\d+$/.exec(street)?.[0] ?? "", county: "", rooms: property.rooms == null ? "" : String(property.rooms), layout: "decomandat",
        floor: property.floor ?? "", comfort: "1", bathrooms: "1", balconies: "1", usableSurface: property.area == null ? "" : String(property.area), price: priceText, currency: property.currency,
      },
    },
    c5: { propertyAddress: property.address, commission: { sale: "2% + TVA din prețul de vânzare", rent: "2% + TVA din prețul de închiriere" } },
    owner: { id: owner.id, fullName: owner.name, email: owner.email ?? "", phone: owner.phone ?? "" },
  };
}

export function sampleContractContact(contactId: string): ContractContactPrefill | null {
  const contact = sampleContacts.find((c) => c.id === contactId);
  if (!contact) return null;
  // Primul contact are actul salvat pe fișă; ceilalți nu.
  const stored = contact.id === sampleContacts[0]!.id;
  return {
    id: contact.id, fullName: contact.name, email: contact.email ?? "", phone: contact.phone ?? "", canAccessIdentity: true,
    identity: stored ? { fullName: contact.name, address: "Strada Exemplu 10, București", citizenship: "română", idIssuer: "SPCLEP Exemplu", idIssuedOn: "2021-03-17", birthDate: "1990-02-02" } : null,
    storedNote: stored ? STORED_NOTE : null,
  };
}

// DP2: cuvintele celei de-a doua persoane, ca în răspunsul CRM-ului (aici doar pentru datele demonstrative).
const SECOND_WORDS: Record<string, [string, string]> = {
  landlord: ["proprietar", "Al doilea proprietar (locator)"], tenant: ["chiriaș", "Al doilea chiriaș (locatar)"], beneficiary: ["beneficiar", "Al doilea beneficiar"],
  client: ["client", "Al doilea client"], lender: ["comodant", "Al doilea comodant"], borrower: ["comodatar", "Al doilea comodatar"],
};
const withSecond = (slot: (typeof NEW_KINDS)[number]["slots"][number]) => {
  const words = SECOND_WORDS[slot.target];
  return words ? { ...slot, second: { add: `Adaugă al doilea ${words[0]}`, drop: "Renunță la a doua persoană", title: words[1], label: `Al doilea ${words[0]}`, linkable: slot.linkable } } : slot;
};
/** Persoanele unui formular demonstrativ, în ordinea părților: prima, apoi a doua acolo unde a fost adăugată. */
function samplePersons(draft: ContractDraft) {
  return slotsOf(draft).flatMap((slot) => {
    const other = draft.second?.[slot.target as keyof NonNullable<ContractDraft["second"]>];
    const words = SECOND_WORDS[slot.target];
    return [
      { label: slot.label, roleLabel: slot.label, second: false, party: draft.parties[slot.target as keyof ContractDraft["parties"]] },
      ...(other && words ? [{ label: `Al doilea ${words[0]}`, roleLabel: slot.label, second: true, party: other }] : []),
    ];
  });
}

export function sampleContractForm(ask: { propertyId?: string; contactId?: string; leadId?: string }): ContractForm {
  const lead = ask.leadId ? sampleLeads().find((l) => l.id === ask.leadId) : undefined;
  const propertyId = ask.propertyId ?? lead?.propertyId ?? null;
  const emptyParty = { fullName: "", email: "", phone: "", address: "", cnp: "", idSeries: "", idNumber: "", idIssuer: "", idIssuedOn: "", birthDate: "", citizenship: "romana" };
  const today = new Date();
  const two = (n: number) => String(n).padStart(2, "0");
  return {
    reservation: true,
    kinds: NEW_KINDS.map(({ kind, label, slots, note, startTarget }, i) => ({
      kind, label, note, slots: slots.map(withSecond), startTarget, inventory: kind === "rent_agreement",
      templates: [{ id: id(950 + i), name: `${label} (șablon Habitoo) · Habitoo` }],
    })),
    languages: NEW_LANGUAGES.map(([code, name, nativeName]) => ({ code, name, nativeName })),
    noLanguageLabel: "Fără (doar în română)",
    choices: {
      clientCapacities: ["vânzător", "cumpărător", "proprietar care închiriază", "chiriaș"],
      transactionTypes: ["vânzare", "închiriere"],
      paymentMoments: ["semnarea antecontractului", "semnarea contractului de vânzare", "semnarea contractului de închiriere"],
      usePurposes: ["locuință", "sediu social", "punct de lucru"],
      inventoryConditions: ["Nou", "Foarte buna", "Buna", "Uzata", "Defecta"],
      docTypes: [
        { value: "ci", label: "Carte de identitate (CI)", hint: "Fotografiază fața buletinului: tot cardul în cadru, cu cele două rânduri de jos complete." },
        { value: "cei", label: "Carte electronică de identitate (CEI)", hint: "Fotografiază fața și spatele cardului. Pe spate, cele trei rânduri de jos trebuie să intre complet în cadru." },
        { value: "pasaport", label: "Pașaport", hint: "Fotografiază pagina cu poza: cele două rânduri de jos trebuie să intre complet, fără reflexii." },
        { value: "permis_sedere", label: "Permis de ședere", hint: "Fotografiază fața și spatele permisului; rândurile de jos trebuie să intre complet." },
        { value: "altul", label: "Alt act", hint: "Tot actul în cadru, drept, cu textul lizibil." },
      ],
      exclusiveProperty: [
        ["locality", "Localitate"], ["street", "Stradă"], ["streetNumber", "Număr"], ["county", "Județ"], ["rooms", "Camere"], ["layout", "Compartimentare"], ["floor", "Etaj"],
        ["comfort", "Confort"], ["bathrooms", "Băi"], ["balconies", "Balcoane"], ["usableSurface", "Suprafață utilă"], ["price", "Preț"], ["currency", "Monedă"],
      ].map(([value, label]) => ({ value: value!, label: label! })),
    },
    defaults: {
      classic: {
        manualPropertyAddress: "", manualRooms: "", destination: "locuinta", durationMonths: "", startDate: "", rent: "", currency: "EUR", deposit: "", includeInventory: false, inventory: [], commission: "3", negotiable: "DA",
        exclusiveProperty: { locality: "", street: "", streetNumber: "", county: "", rooms: "", layout: "", floor: "", comfort: "", bathrooms: "", balconies: "", usableSurface: "", price: "", currency: "EUR" },
      },
      c5: {
        locality: "București", copies: "2", clientCapacity: "vânzător", transactionType: "vânzare", commission: "", durationMonths: "6", paymentMoment: "semnarea antecontractului", protectionMonths: "12",
        propertyAddress: "", landBook: "", cadastralNumber: "", usePurpose: "locuință", loanIndefinite: false, loanMonths: "12", startDate: "", viewingDate: `${two(today.getDate())}.${two(today.getMonth() + 1)}.${today.getFullYear()}`, viewingPropertyIds: [],
      },
      party: emptyParty,
    },
    texts: {
      scanPrivacy: "Fotografiile nu se salvează nicăieri. Verifică datele completate.",
      scanHint: "Tot actul în cadru, drept, fără reflexii și cu textul lizibil. Pentru CEI, pașaport și permis, rândurile de jos trebuie să intre complet.",
      inventoryNote: "Anexa se include în același PDF și se semnează împreună cu contractul.",
      translationWait: "Durează mai mult, pentru că se traduce tot textul.",
    },
    start: {
      property: propertyId ? sampleContractProperty(propertyId) : null,
      contact: ask.contactId ? sampleContractContact(ask.contactId) : null,
      leadId: lead?.id ?? null,
      person: lead && !ask.contactId ? { fullName: lead.name, email: "", phone: lead.phone ?? "" } : null,
    },
  };
}

export function sampleContractProperties(q: string): { id: string; label: string }[] {
  const needle = q.trim().toLowerCase();
  return sampleProperties().map(propertyChoice).filter((p) => !needle || p.label.toLowerCase().includes(needle));
}

/** O citire inventată: un câmp rămâne „de verificat”, ca agentul să vadă pasul de verificare. */
export function sampleContractScan(): IdentityScan {
  return {
    read: true, message: null, docType: "ci", addressSource: "act", verified: [], warnings: [],
    values: { fullName: "Exemplu Dan", cnp: "9000101123457", idSeries: "ZX", idNumber: "900001", idIssuer: "SPCLEP Exemplu", idIssuedOn: "17.03.2021", birthDate: "01.01.1990", address: "Strada Exemplu 10, București", citizenship: "română" },
    pending: [{ field: "idIssuer", reasons: ["Încredere mică la citire"] }], needsAddress: false, needsAddressNote: null,
  };
}

const slotsOf = (draft: ContractDraft) => NEW_KINDS.find((k) => k.kind === draft.kind)!.slots;

export function sampleContractCheck(draft: ContractDraft): DraftCheck {
  const problems: string[] = [];
  if (draft.kind === "rent_agreement" && !draft.propertyId && !draft.classic.manualPropertyAddress.trim()) problems.push("Completează adresa imobilului.");
  const persons = samplePersons(draft);
  for (const { label, second, party } of persons) {
    if (!party || party.fullName.trim().length < 3)
      problems.push(draft.kind === "rent_agreement" || draft.kind === "exclusive_representation" ? "Completează numele tuturor părților." : `Completează numele pentru ${second ? label.toLowerCase() : label}.`);
    if (party?.pending?.length) problems.push(`${label}: confirmă câmpurile marcate „de verificat”.`);
  }
  const cnps = persons.map(({ party }) => party?.cnp.trim() ?? "").filter(Boolean);
  if (new Set(cnps).size < cnps.length) problems.push("Același CNP apare la două persoane din contract. Verifică datele părților.");
  if (draft.kind === "viewing" && draft.c5.viewingPropertyIds.length < 1) problems.push("Alege cel puțin un imobil vizionat.");
  const language = NEW_LANGUAGES.find(([code]) => code === draft.secondLanguage);
  const notes = [
    draft.kind !== "rent_agreement" && draft.kind !== "loan_for_use" && persons.some(({ party }) => party && (party.cnp || party.idSeries || party.idNumber)) ? "Se anexează nota de informare GDPR" : null,
    language ? `Contractul va fi în română și în ${language[1].toLowerCase()}. Durează mai mult, pentru că se traduce tot textul.` : null,
  ].filter((note): note is string => note !== null);
  return { problems: [...new Set(problems)], notes };
}

const createdSamples = new Map<string, string>();
export function sampleContractCreate(draft: ContractDraft): { id: string; warning: string | null } {
  const again = draft.requestId ? createdSamples.get(draft.requestId) : undefined;
  if (again) return { id: again, warning: null };
  const kind = NEW_KINDS.find((k) => k.kind === draft.kind)!;
  const contractId = id(820 + contracts().length);
  const property = draft.propertyId ? sampleProperties().find((p) => p.id === draft.propertyId) : undefined;
  const language = NEW_LANGUAGES.find(([code]) => code === draft.secondLanguage);
  const parties = samplePersons(draft).map(({ label, roleLabel, party }, i) => sampleParty(40 + contracts().length * 4 + i, roleLabel, party?.fullName.trim() || label, { email: party?.email.trim() || null, phone: party?.phone.trim() || null }));
  const firstRole = parties[0]?.roleLabel;
  const items = draft.classic.includeInventory && draft.kind === "rent_agreement" ? draft.classic.inventory.filter((item) => item.name.trim()) : null;
  const created: ContractDetail = {
    id: contractId, title: `${kind.label}${property ? ` — ${property.title}` : ""}`, kind: kind.kind, kindLabel: kind.label, status: "draft", statusLabel: "Ciornă", statusTone: "neutral",
    number: `CT-2026-00${50 + contracts().length}`, clientName: parties.filter((p) => p.roleLabel === firstRole).map((p) => p.fullName).join(" și ") || null, propertyTitle: property?.title ?? null, createdAt: new Date().toISOString(), signedAt: null,
    partiesTotal: parties.length, partiesSigned: 0, sentAt: null, property: property ? { id: property.id, title: property.title, reference: property.reference ?? null } : null, contactId: null,
    price: draft.classic.rent ? Number(draft.classic.rent) : null, currency: draft.classic.currency, commission: null, durationDays: null,
    language: language ? { code: language[0], name: language[1], label: `Română + ${language[1].toLowerCase()}` } : null,
    translation: language ? { verified: false, verifiedByName: null, verifiedAt: null, canVerify: true, locked: false, problem: null } : null,
    text: plain([kind.label.toUpperCase(), "", "Art. 1. Părțile", parties.map((p) => p.fullName).join(" și "), "", "Art. 2. Obiectul contractului", "Text demonstrativ: contractul adevărat se generează în CRM."]),
    gdprNotice: null,
    inventory: items ? items.map((item) => ({ ...item, translatedName: null, translatedCondition: null, translatedNotes: null })) : null,
    parties, send: { possible: true, refusal: language ? NOT_VERIFIED : null }, canCancel: true, canEditInventory: items !== null, inventoryConditions: ["Nou", "Foarte buna", "Buna", "Uzata", "Defecta"],
  };
  contractSamples = [created, ...contracts()];
  if (draft.requestId) createdSamples.set(draft.requestId, contractId);
  return { id: contractId, warning: null };
}

/** „Contract de rezervare” in the made-up mode: a draft with the buyers and the first lines of the previewed text. */
export function sampleReservationCreate(draft: ReservationDraft, text: string[]): { id: string; warning: string | null } {
  const again = draft.requestId ? createdSamples.get(draft.requestId) : undefined;
  if (again) return { id: again, warning: null };
  const contractId = id(820 + contracts().length);
  const property = draft.propertyId ? sampleProperties().find((p) => p.id === draft.propertyId) : undefined;
  const language = NEW_LANGUAGES.find(([code]) => code === draft.secondLanguage);
  const buyers = [draft.buyer, ...(draft.buyer2 ? [draft.buyer2] : [])];
  const parties = [
    sampleParty(40 + contracts().length * 4, "Agent", sampleProfile.name, { email: sampleProfile.email }),
    ...buyers.map((party, i) => sampleParty(41 + contracts().length * 4 + i, "Cumpărător", party.fullName.trim() || "Cumpărător", { email: party.email.trim() || null, phone: party.phone.trim() || null })),
  ];
  const created: ContractDetail = {
    id: contractId, title: `Contract de rezervare — ${draft.form.address.trim()}, ap. ${draft.form.apartment.trim()}`, kind: "reservation", kindLabel: "Contract de rezervare", status: "draft", statusLabel: "Ciornă", statusTone: "neutral",
    number: `CT-2026-00${50 + contracts().length}`, clientName: buyers.map((party) => party.fullName.trim()).filter(Boolean).join(" și ") || null, propertyTitle: property?.title ?? null, createdAt: new Date().toISOString(), signedAt: null,
    partiesTotal: parties.length, partiesSigned: 0, sentAt: null, property: property ? { id: property.id, title: property.title, reference: property.reference ?? null } : null, contactId: null,
    price: Number(draft.form.priceEur.replace(/\./g, "").replace(",", ".")) || null, currency: "EUR", commission: null, durationDays: null,
    language: language ? { code: language[0], name: language[1], label: `Română + ${language[1].toLowerCase()}` } : null,
    translation: language ? { verified: false, verifiedByName: null, verifiedAt: null, canVerify: true, locked: false, problem: null } : null,
    text: plain(text),
    gdprNotice: null, inventory: null,
    parties, send: { possible: true, refusal: language ? NOT_VERIFIED : null }, canCancel: true, canEditInventory: false, inventoryConditions: [],
  };
  contractSamples = [created, ...contracts()];
  if (draft.requestId) createdSamples.set(draft.requestId, contractId);
  return { id: contractId, warning: null };
}

/** The property chosen for a reservation in the made-up mode: only its name; nothing is filled in. */
export function sampleReservationProperty(ask: { propertyId: string; form: ReservationDraft["form"] }) {
  const found = sampleProperties().find((p) => p.id === ask.propertyId);
  return found ? { id: found.id, label: found.title, form: ask.form, fill: {} as Record<string, string | undefined> } : null;
}

export function sampleContractInventory(contractId: string, items: InventoryItem[]) {
  changeSample(contractId, (c) => ({ ...c, inventory: items.map((item) => ({ ...item, translatedName: null, translatedCondition: null, translatedNotes: null })) }));
}

// Colaborare: made-up partner agencies, offers and proposals. Held in memory, so a proposal, a message or a status
// change made in a screenshot stays until the app restarts.
const COLLAB_PLACES = [
  { value: '{"kind":"city","county":"exemplu","city":"orasul exemplu","zone":""}', label: "Orașul Exemplu — Exemplu", count: 4 },
  { value: '{"kind":"zone","county":"exemplu","city":"orasul exemplu","zone":"parcul teilor"}', label: "Parcul Teilor — Orașul Exemplu", count: 2 },
  { value: '{"kind":"zone","county":"exemplu","city":"orasul exemplu","zone":"centru"}', label: "Centru — Orașul Exemplu", count: 2 },
];
const COLLAB_AGENCIES = [{ id: id(971), name: "Agenția Model" }, { id: id(972), name: "Imobiliare Mostră" }];
type SampleCollabOffer = CollabOffer & { deal: "sale" | "rent"; type: string; agencyId: string; zone: string; detail: Pick<CollabOfferDetail, "bathrooms" | "floor" | "buildYear" | "reference" | "terms" | "description">; photos: (string | null)[] };
let collabOffers: SampleCollabOffer[] | null = null;
function sampleCollab(): SampleCollabOffer[] {
  const park = cover(require("../assets/sample-living-room.jpg"));
  const studio = cover(require("../assets/sample-studio.jpg"));
  const house = cover(require("../assets/sample-house.jpg"));
  const flat = cover(require("../assets/sample-new-flat.jpg"));
  const offer = (n: number, over: Partial<SampleCollabOffer> & Pick<SampleCollabOffer, "title" | "price" | "zone">): SampleCollabOffer => ({
    id: id(930 + n), currency: "EUR", typeLabel: "Apartament", type: "apartment", transactionLabel: "Vânzare", deal: "sale", rooms: 2, surface: 54, place: `${over.zone}, Orașul Exemplu, Exemplu`,
    commissionPercent: 1.5, agencyName: "Agenția Model", agencyId: id(971), agencyLogoUrl: null, photoUrl: flat, imported: false, myProposals: 0, photos: [flat, park],
    detail: { bathrooms: 1, floor: 3, buildYear: 2016, reference: `HB-21${n}`, terms: "Comisionul se împarte la semnarea antecontractului.", description: "Apartament luminos, cu balcon și loc de parcare. Bloc nou, aproape de parc și de mijloacele de transport." },
    ...over,
  });
  collabOffers ??= [
    offer(1, { title: "Apartament 2 camere, Parcul Teilor", price: 96000, zone: "Parcul Teilor", myProposals: 1 }),
    offer(2, { title: "Casă 4 camere cu grădină", price: 245000, zone: "Centru", typeLabel: "Casă / Vilă", type: "house", rooms: 4, surface: 160, commissionPercent: 2, agencyName: "Imobiliare Mostră", agencyId: id(972), photoUrl: house, photos: [house, park] }),
    offer(3, { title: "Garsonieră mobilată lângă metrou", price: 380, zone: "Centru", typeLabel: "Garsonieră", type: "studio", transactionLabel: "Închiriere", deal: "rent", rooms: 1, surface: 32, commissionPercent: null, photoUrl: null, photos: [] }),
    offer(4, { title: "Apartament 3 camere decomandat, vedere spre parc și două balcoane", price: 138500, zone: "Parcul Teilor", rooms: 3, surface: 78, agencyName: "Imobiliare Mostră", agencyId: id(972), imported: true, photoUrl: park, photos: [park, flat, studio] }),
  ];
  return collabOffers;
}
const stripCollab = ({ deal: _d, type: _t, agencyId: _a, zone: _z, detail: _x, photos: _p, ...offer }: SampleCollabOffer): CollabOffer => offer;

export function sampleCollabOverview(): CollabOverview {
  return {
    participating: true, notice: null,
    intro: "Proprietăți deschise spre colaborare de alte agenții Habitoo.",
    types: [{ value: "apartment", label: "Apartament" }, { value: "house", label: "Casă / Vilă" }, { value: "studio", label: "Garsonieră" }],
    transactions: [{ value: "all", label: "Vânzare și închiriere" }, { value: "sale", label: "Vânzare" }, { value: "rent", label: "Închiriere" }],
    sorts: [{ value: "newest", label: "Cele mai noi" }, { value: "price-asc", label: "Preț crescător" }, { value: "price-desc", label: "Preț descrescător" }, { value: "commission-desc", label: "Comision descrescător" }],
    agencies: COLLAB_AGENCIES, places: COLLAB_PLACES,
  };
}

/** The made-up offers, narrowed and sorted the way the server does it, so the filters can be tried in a screenshot. */
export function sampleCollabOffers(filters: CollabFilters, offset: number): CollabOfferPage {
  const q = filters.q.trim().toLowerCase();
  const min = collabNumber(filters.priceMin), max = collabNumber(filters.priceMax), rooms = collabNumber(filters.roomsMin), surface = collabNumber(filters.surfaceMin);
  const found = sampleCollab().filter((o) =>
    (!q || `${o.title} ${o.place}`.toLowerCase().includes(q)) &&
    (!filters.transaction || o.deal === filters.transaction) &&
    (!filters.propertyType || o.type === filters.propertyType) &&
    (filters.places.length === 0 || filters.places.some((p) => p.label.startsWith("Orașul") || o.zone === p.label.split(" — ")[0])) &&
    (min === null || (o.price ?? 0) >= min) && (max === null || (o.price ?? 0) <= max) &&
    (rooms === null || (o.rooms ?? 0) >= rooms) && (surface === null || (o.surface ?? 0) >= surface) &&
    (!filters.agency || o.agencyId === filters.agency.id));
  const by: Record<string, (a: SampleCollabOffer, b: SampleCollabOffer) => number> = {
    "price-asc": (a, b) => (a.price ?? 0) - (b.price ?? 0), "price-desc": (a, b) => (b.price ?? 0) - (a.price ?? 0), "commission-desc": (a, b) => (b.commissionPercent ?? -1) - (a.commissionPercent ?? -1),
  };
  const sort = by[filters.sort];
  return { offers: offset === 0 ? (sort ? [...found].sort(sort) : found).map(stripCollab) : [], total: found.length, nextOffset: null };
}

let collabImports: Record<string, NonNullable<CollabOfferDetail["imported"]>> = {};
export function sampleCollabOffer(offerId: string): CollabOfferDetail {
  const found = sampleCollab().find((o) => o.id === offerId) ?? sampleCollab()[0]!;
  const { agencyLogoUrl: _logo, photoUrl: _photo, imported, myProposals: _mine, ...base } = stripCollab(found);
  const colleague = imported ? { propertyId: id(104), reference: "HB-1042", importedByName: "Radu Coleg", importedByMe: false, importedAt: ago(3), canOpen: false } : null;
  return { ...base, ...found.detail, images: found.photos.filter((url): url is string => url !== null), imported: collabImports[found.id] ?? colleague };
}

/** A second press finds the import the first one made: the same listing, not another. */
export function sampleCollabImport(offerId: string): CollabImportResult {
  const existing = collabImports[offerId];
  if (existing) return { ...existing, created: false, photos: 0 };
  const state = { propertyId: id(101), reference: "HB-2077", importedByName: "Ana Exemplu", importedByMe: true, importedAt: new Date().toISOString(), canOpen: true };
  collabImports = { ...collabImports, [offerId]: state };
  const offer = sampleCollab().find((o) => o.id === offerId);
  if (offer) offer.imported = true;
  return { ...state, created: true, photos: 4 };
}

export function sampleCollabClients(q: string): CollabClient[] {
  const all: CollabClient[] = [
    { kind: "contact", id: id(401), label: "Ioana Model" },
    { kind: "contact", id: id(402), label: "Radu Test" },
    { kind: "lead", id: id(306), label: "Cristina Mostră" },
  ];
  const term = q.trim().toLowerCase();
  return term ? all.filter((c) => c.label.toLowerCase().includes(term)) : all;
}

/** IP3: the made-up account is its agency's administrator, so the menu shows Raportează and Blochează agenția. */
const SAMPLE_COLLAB_REASONS = [
  { value: "spam", label: "Mesaje nedorite sau spam" }, { value: "abuse", label: "Limbaj jignitor sau hărțuire" }, { value: "fake", label: "Ofertă sau informații false" },
  { value: "conduct", label: "Nu respectă înțelegerea de colaborare" }, { value: "other", label: "Alt motiv" },
];
function sampleModeration(agencyName: string, blocked: boolean): NonNullable<CollabThread["moderation"]> {
  return {
    blocked, blockedByMyAgency: blocked, canBlock: !blocked, canUnblock: blocked, agencyName,
    notice: blocked ? `Agenția ta a blocat ${agencyName}. Propunerile și mesajele noi sunt oprite în ambele sensuri, iar ofertele nu se mai văd între cele două agenții. Istoricul rămâne vizibil.` : null,
    reasons: SAMPLE_COLLAB_REASONS, detailsMax: 1000,
  };
}
export function sampleCollabBlock(proposalId: string, blocked: boolean): CollabThread {
  const thread = sampleCollabThread(proposalId);
  return putThread({ ...thread, moderation: sampleModeration(thread.moderation?.agencyName ?? "Agenția Model", blocked) });
}
export function sampleCollabReport(): { ticketId: string; message: string } {
  return { ticketId: id(990), message: "Raportarea a ajuns la echipa Habitoo ca tichet. Îți răspundem în tichet." };
}

let collabThreads: CollabThread[] | null = null;
function sampleThreads(): CollabThread[] {
  const base = { propertyCity: "Orașul Exemplu", propertyCurrency: "EUR", canChangeStatus: true, statuses: SAMPLE_COLLAB_STATUSES.map(({ value, label }) => ({ value, label })), moderation: sampleModeration("Agenția Model", false) };
  collabThreads ??= [
    { ...base, id: id(951), propertyTitle: "Apartament 2 camere, Parcul Teilor", propertyPrice: 96000, commissionPercent: 1.5, status: "accepted", statusLabel: "Acceptată", statusTone: "success", clientLabel: "Ioana Model",
      message: "Clienta are creditul aprobat și poate vizita în weekend.", createdAt: ago(2, 9), updatedAt: ago(0, 9), ownerAgencyName: "Agenția Model", requesterAgencyName: "Agenția Exemplu", requesterAgentName: "Ana Exemplu",
      direction: "outgoing", messageCount: 2, photoUrl: sampleCollab()[0]!.photoUrl,
      messages: [
        { id: id(961), body: "Bună ziua, putem programa o vizionare sâmbătă la 11:00?", createdAt: ago(1, 14), senderName: "Ana Exemplu", agencyName: "Agenția Exemplu", mine: true },
        { id: id(962), body: "Bună ziua, sâmbătă la 11:00 este în regulă. Vă aștept la adresă.", createdAt: ago(0, 9), senderName: "Mihai Model", agencyName: "Agenția Model", mine: false },
      ] },
    { ...base, id: id(952), propertyTitle: "Apartament 3 camere, vedere spre parc", propertyPrice: 142000, commissionPercent: 2, status: "pending", statusLabel: "În așteptare", statusTone: "info", clientLabel: "Dan Mostră",
      message: null, createdAt: ago(0, 8), updatedAt: ago(0, 8), ownerAgencyName: "Agenția Exemplu", requesterAgencyName: "Agenția Model", requesterAgentName: "Mihai Model",
      direction: "incoming", messageCount: 0, photoUrl: null, messages: [] },
  ];
  return collabThreads;
}
const SAMPLE_COLLAB_STATUSES = [
  { value: "pending", label: "În așteptare", tone: "info" }, { value: "accepted", label: "Acceptată", tone: "success" }, { value: "viewing", label: "Vizionare programată", tone: "primary" },
  { value: "declined", label: "Refuzată", tone: "danger" }, { value: "closed", label: "Închisă", tone: "neutral" },
] as const;
const summary = ({ messages: _m, canChangeStatus: _c, statuses: _s, moderation: _o, ...p }: CollabThread): CollabProposal => p;

export function sampleCollabProposals(): CollabProposals {
  const all = sampleThreads().map(summary);
  const incoming = all.filter((p) => p.direction === "incoming");
  return { outgoing: all.filter((p) => p.direction === "outgoing"), incoming, incomingPending: incoming.filter((p) => p.status === "pending").length };
}
export function sampleCollabThread(proposalId: string): CollabThread {
  return sampleThreads().find((t) => t.id === proposalId) ?? sampleThreads()[0]!;
}
const putThread = (next: CollabThread): CollabThread => {
  collabThreads = sampleThreads().map((t) => (t.id === next.id ? next : t));
  return next;
};
export function sampleCollabMessage(proposalId: string, body: string): CollabThread {
  const thread = sampleCollabThread(proposalId);
  const now = new Date().toISOString();
  return putThread({ ...thread, updatedAt: now, messageCount: thread.messageCount + 1, messages: [...thread.messages, { id: id(9000 + thread.messages.length), body, createdAt: now, senderName: "Ana Exemplu", agencyName: "Agenția Exemplu", mine: true }] });
}
export function sampleCollabStatus(proposalId: string, status: string): CollabThread {
  const found = SAMPLE_COLLAB_STATUSES.find((s) => s.value === status) ?? SAMPLE_COLLAB_STATUSES[0];
  return putThread({ ...sampleCollabThread(proposalId), status: found.value, statusLabel: found.label, statusTone: found.tone });
}
export function sampleCollabPropose(offerId: string, client: CollabClient, message: string): string {
  const offer = sampleCollab().find((o) => o.id === offerId) ?? sampleCollab()[0]!;
  const now = new Date().toISOString();
  const thread: CollabThread = {
    id: id(953 + sampleThreads().length), propertyTitle: offer.title, propertyCity: "Orașul Exemplu", propertyPrice: offer.price, propertyCurrency: offer.currency, commissionPercent: offer.commissionPercent,
    status: "pending", statusLabel: "În așteptare", statusTone: "info", clientLabel: client.label, message: message.trim() || null, createdAt: now, updatedAt: now, ownerAgencyName: offer.agencyName,
    requesterAgencyName: "Agenția Exemplu", requesterAgentName: "Ana Exemplu", direction: "outgoing", messageCount: 0, photoUrl: offer.photoUrl, messages: [], canChangeStatus: true,
    statuses: SAMPLE_COLLAB_STATUSES.map(({ value, label }) => ({ value, label })), moderation: sampleModeration(offer.agencyName, false),
  };
  collabThreads = [thread, ...sampleThreads()];
  offer.myProposals += 1;
  return thread.id;
}

// ---------- Ansambluri ----------
// Invented developments. A started job moves a step at every read, so the progress, the locked portal and the
// „last operation” line can be seen without a server.

const DEV_STATUSES = [{ key: "active", label: "Activ" }, { key: "draft", label: "Ciornă" }, { key: "archived", label: "Arhivat" }];
const DEV_NOTE = "Un ansamblu nou, fotografiile, harta, facilitățile și agentul se administrează pe site.";
const DEV_PORTALS = [{ id: "imobiliare", name: "Imobiliare.ro" }, { id: "homezz", name: "HomeZZ" }, { id: "locuit", name: "Locuit.ro" }, { id: "housera", name: "Housera" }];
type SampleDev = DevelopmentDetail & { units: number };
let devs: SampleDev[] | null = null;
let devTicks: Record<string, boolean> = { imobiliare: true, homezz: true };
let devPortalJob: { id: string; portal: string; enabled: boolean; processed: number; total: number } | null = { id: id(1290), portal: "homezz", enabled: true, processed: 4, total: 12 };
let devLast: DevelopmentPortals["last"] = null;
let devRemaining = 3;
let devAllocation: { processed: number; total: number } | null = null;
let devStoria = "Nepublicat";

function sampleDevs(): SampleDev[] {
  const flat = cover(require("../assets/sample-new-flat.jpg"));
  const park = cover(require("../assets/sample-living-room.jpg"));
  const house = cover(require("../assets/sample-house.jpg"));
  const make = (n: number, name: string, over: Partial<SampleDev>): SampleDev => {
    const photos = (over.photos ?? []) as SampleDev["photos"];
    const base = {
      id: id(1200 + n), name, developer: "Dezvoltator Exemplu SRL", place: "Parcul Teilor, Orașul Exemplu", stage: "În construcție", delivery: "2027-06-30", activeUnits: 0, totalUnits: 0,
      price: null, agent: "Ana Exemplu", status: "active", statusLabel: "Activ", photoUrl: photos[0]?.url ?? null,
      description: "Ansamblu rezidențial cu apartamente de 1–3 camere, spații verzi și locuri de parcare subterane.", rows: [], photos, canEdit: true,
      form: { name, developerName: "Dezvoltator Exemplu SRL", developerWebsite: "https://dezvoltator.example", developerPhone: "0722123456", developerEmail: "", status: "active", constructionStage: "În construcție", deliveryDate: "2027-06-30", description: "Ansamblu rezidențial cu apartamente de 1–3 camere, spații verzi și locuri de parcare subterane.", district: "Parcul Teilor", buildingsCount: "2", floorsCount: "8", totalUnits: "40", priceFrom: "", priceTo: "", currency: "EUR" },
      choices: { statuses: DEV_STATUSES, stages: ["Finalizată", "În construcție", "La roșu", "La gri", "Proiect"], currencies: ["EUR", "RON", "USD"] },
      webNote: DEV_NOTE, allocation: null, unitOperation: null, units: 0,
    } satisfies SampleDev;
    return { ...base, ...over };
  };
  const photo = (n: number, url: string | null) => (url ? [{ id: id(1250 + n), url }] : []);
  devs ??= [
    make(1, "Parcul Teilor Residence", { units: 30, activeUnits: 29, totalUnits: 30, price: "80.000 – 150.000 EUR", photos: [...photo(1, flat), ...photo(2, park)] }),
    make(2, "Vilele de la Lac", { units: 6, activeUnits: 4, totalUnits: 6, price: "210.000 – 320.000 EUR", place: "Centru, Orașul Exemplu", stage: "Finalizată", delivery: null, agent: "Mihai Model", canEdit: false, form: null, photos: photo(3, house) }),
    make(3, "Turnurile Exemplu, faza a doua, cu apartamente de 2 și 3 camere", { status: "draft", statusLabel: "Ciornă", developer: null, stage: null, delivery: null, photos: [] }),
  ];
  return devs;
}
const devRows = (d: SampleDev): DevelopmentDetail["rows"] =>
  ([["Dezvoltator", d.developer], ["Localizare", d.place ? `${d.place}, Exemplu` : null], ["Stadiu construcție", d.stage], ["Livrare", d.delivery], ["Unități active / total", `${d.activeUnits} / ${d.totalUnits}`], ["Interval preț", d.price], ["Agent", d.agent]] as [string, string | null][])
    .flatMap(([label, value]) => (value ? [{ label, value }] : []));
const stripDev = (d: SampleDev): Development => ({ id: d.id, name: d.name, developer: d.developer, place: d.place, stage: d.stage, delivery: d.delivery, activeUnits: d.activeUnits, totalUnits: d.totalUnits, price: d.price, agent: d.agent, status: d.status, statusLabel: d.statusLabel, photoUrl: d.photoUrl });

export function sampleDevelopments(filters: DevelopmentFilters, offset: number): DevelopmentPage {
  const q = filters.q.trim().toLowerCase();
  const found = sampleDevs().filter((d) => (!q || `${d.name} ${d.developer ?? ""} ${d.place ?? ""}`.toLowerCase().includes(q)) && (!filters.status || d.status === filters.status));
  return { developments: offset === 0 ? found.map(stripDev) : [], total: found.length, nextOffset: null, statuses: DEV_STATUSES, canResync: true, webNote: DEV_NOTE };
}

export function sampleDevelopment(devId: string): DevelopmentDetail {
  const found = sampleDevs().find((d) => d.id === devId) ?? sampleDevs()[0]!;
  const { units: _units, ...detail } = found;
  let allocation: DevelopmentDetail["allocation"] = null;
  if (devAllocation && found.id === sampleDevs()[0]!.id) {
    const running = devAllocation.processed < devAllocation.total;
    allocation = {
      id: id(1280), title: "Ultima alocare", running, failed: false, processed: devAllocation.processed, total: devAllocation.total, error: null,
      line: running ? `În curs: ${devAllocation.processed} din ${devAllocation.total} anunțuri procesate.` : `Finalizată: ${devAllocation.total} din ${devAllocation.total} anunțuri procesate.`,
      details: running ? [] : Array.from({ length: devAllocation.total }, (_, i) => `HB-30${i + 1} → HB-41${i + 1}`),
    };
    if (running) devAllocation = { ...devAllocation, processed: Math.min(devAllocation.total, devAllocation.processed + 1) };
  }
  return { ...detail, rows: devRows(found), allocation };
}

export function sampleDevelopmentSave(devId: string, changes: Partial<DevelopmentForm>): DevelopmentDetail {
  const found = sampleDevs().find((d) => d.id === devId);
  if (found?.form) {
    found.form = { ...found.form, ...changes };
    found.name = found.form.name.trim() || found.name;
    found.developer = found.form.developerName.trim() || null;
    found.stage = found.form.constructionStage || null;
    found.delivery = found.form.deliveryDate || null;
    found.description = found.form.description.trim() || null;
    found.status = found.form.status;
    found.statusLabel = DEV_STATUSES.find((s) => s.key === found.status)?.label ?? found.status;
  }
  return sampleDevelopment(devId);
}

export function sampleDevelopmentUnits(devId: string, offset: number): DevelopmentUnitsPage {
  const found = sampleDevs().find((d) => d.id === devId) ?? sampleDevs()[0]!;
  const studio = cover(require("../assets/sample-studio.jpg"));
  const all = Array.from({ length: found.units }, (_, i) => ({
    id: id(1300 + i), title: i === 2 ? "Apartament 3 camere decomandat, cu două balcoane și vedere spre parc" : `Apartament ${(i % 3) + 1} camere, etaj ${(i % 8) + 1}`, reference: `HB-4${String(100 + i)}`,
    facts: `${(i % 3) + 1 === 1 ? "1 cameră" : `${(i % 3) + 1} camere`} · ${38 + (i % 3) * 18} m² · Etaj ${(i % 8) + 1}`, price: `${(80 + i * 2).toLocaleString("ro-RO")}.000 EUR`,
    statusLabel: i === 4 ? "Rezervat" : "Activ", publication: i === 5 ? "Retras de pe portaluri" : i % 4 === 3 ? "Nepublicat" : "Publicat pe 2 portaluri", copy: i % 2 === 0, photoUrl: i % 3 === 0 ? studio : null,
  }));
  const page = all.slice(offset, offset + 24);
  return { units: page, total: all.length, nextOffset: offset + page.length < all.length ? offset + page.length : null };
}

export function sampleDevelopmentPortals(devId: string): DevelopmentPortals {
  const found = sampleDevs().find((d) => d.id === devId) ?? sampleDevs()[0]!;
  const job = devPortalJob;
  const name = (key: string) => DEV_PORTALS.find((p) => p.id === key)?.name ?? key;
  const view: DevelopmentPortals = {
    canEdit: found.canEdit,
    cards: DEV_PORTALS.map((portal) => {
      const checked = devTicks[portal.id] === true;
      const parentOnly = portal.id === "housera";
      const working = job?.portal === portal.id ? (parentOnly ? "Ansamblul se trimite către portal." : `${job.enabled ? "Se publică" : "Se retrage"}: ${job.processed} din ${job.total} unități`) : null;
      const remaining = found.canEdit && !working && checked && portal.id === "imobiliare" ? devRemaining : 0;
      return {
        id: portal.id, name: portal.name, logos: [], checked, parentOnly,
        locked: !found.canEdit ? "Doar administratorul agenției sau agentul ansamblului poate schimba portalurile." : working,
        working,
        lines: parentOnly ? ["Se publică doar ansamblul; unitățile nu sunt bifate automat."] : checked ? [portal.id === "imobiliare" ? `${found.totalUnits - devRemaining - 1} din ${found.totalUnits} unități publicate · 1 cu erori` : `${job?.portal === portal.id ? job.processed : found.totalUnits} din ${found.totalUnits} unități publicate`] : [],
        error: null, link: null,
        resume: remaining > 0 ? { label: `Reia unitățile rămase (${remaining})`, count: remaining, question: `Trimiți pe ${portal.name} cele ${remaining} unități rămase? Unitățile deja bifate nu se retrimit.` } : null,
      };
    }),
    notes: [],
    running: job ? [{ id: job.id, line: `${job.enabled ? "Publicare" : "Retragere"}: ${name(job.portal)} — ${job.processed} din ${job.total} unități`, processed: job.processed, total: job.total }] : [],
    last: devLast,
    contact: "Contact pe portaluri: Ana Exemplu, 0722 123 456",
    storia: {
      title: "Storia — Cont dezvoltator", status: devStoria, alerts: devStoria === "Nepublicat" ? ["Storia va refuza ansamblul până completezi: Fotografie."] : [], gate: null,
      note: "Unitățile se publică pe contul de dezvoltator ca anunțuri separate; anunțurile din contul agenției rămân neschimbate.",
      canPublish: found.canEdit && devStoria !== "Se trimite", canWithdraw: found.canEdit && devStoria === "Publicat", withdrawQuestion: "Retragi ansamblul și unitățile sale de pe Storia?", units: [],
    },
  };
  // The job moves on for the next read; when it ends, its portal is free again and the result stays on screen.
  if (job) {
    const processed = Math.min(job.total, job.processed + 4);
    if (processed >= job.total) {
      devLast = { id: job.id, title: `Ultima operație — ${name(job.portal)}`, line: `${job.total - 1} unități procesate, 0 sărite, 1 eșuate.`, errors: ["HB-4103: Lipsește suprafața utilă."] };
      devPortalJob = null;
    } else devPortalJob = { ...job, processed };
  }
  return view;
}

export function sampleDevelopmentPortalsSave(changes: { portalKey: string; enabled: boolean }[], confirmed: boolean): { saved: boolean; message: string | null; question: string | null } {
  const off = changes.filter((c) => !c.enabled).map((c) => DEV_PORTALS.find((p) => p.id === c.portalKey)?.name ?? c.portalKey);
  if (off.length > 0 && !confirmed) return { saved: false, message: null, question: `Retragi unitățile ansamblului de pe: ${off.join(", ")}?` };
  for (const change of changes) devTicks = { ...devTicks, [change.portalKey]: change.enabled };
  const first = changes[0];
  if (first) devPortalJob = { id: id(1291 + Object.keys(devTicks).length), portal: first.portalKey, enabled: first.enabled, processed: 0, total: 12 };
  return { saved: true, message: "Operația a pornit în fundal. Te anunțăm când se termină.", question: null };
}

export function sampleDevelopmentResume(portalKey: string): { started: boolean; message: string } {
  devPortalJob = { id: id(1299), portal: portalKey, enabled: true, processed: 0, total: devRemaining };
  devRemaining = 0;
  return { started: true, message: "Operația a pornit în fundal. Te anunțăm când se termină." };
}

export function sampleDevelopmentStoria(withdraw: boolean): { started: boolean; message: string } {
  devStoria = withdraw ? "Retras" : "Se trimite";
  return { started: true, message: "Operațiunea Storia a fost înscrisă." };
}

export function sampleDevelopmentCandidates(q: string): { candidates: DevelopmentCandidate[]; max: number } {
  const all = ["Apartament 2 camere, Parcul Teilor", "Garsonieră mobilată lângă metrou", "Apartament 3 camere decomandat, vedere spre parc și două balcoane", "Casă 4 camere cu grădină", "Apartament 2 camere, Centru"]
    .map((title, i) => ({ id: id(1400 + i), title, reference: `HB-30${i + 1}` }));
  const term = q.trim().toLowerCase();
  return { candidates: term ? all.filter((c) => `${c.title} ${c.reference}`.toLowerCase().includes(term)) : all, max: 200 };
}

export function sampleDevelopmentAllocate(ids: string[], confirm: boolean): { started: boolean; message: string } {
  const n = new Set(ids).size;
  if (!confirm) return { started: false, message: `Se vor crea ${n} ${n === 1 ? "copie nouă" : "copii noi"} cu referințe noi. Anunțurile originale rămân neschimbate.` };
  devAllocation = { processed: 0, total: n };
  return { started: true, message: "Alocarea a pornit în fundal. Te anunțăm când se termină." };
}

let devResynced = false;
export function sampleDevelopmentsResync(mode: "check" | "start"): DevelopmentResync {
  const first = sampleDevs()[0]!;
  const question = "Pornești resincronizarea pentru toate ansamblurile pe care le poți edita?";
  if (mode === "start") {
    devResynced = true;
    return { started: true, description: "Progresul pe portal apare în fișa fiecărui ansamblu.", message: "Resincronizarea a pornit în fundal.", rows: [], warning: null, question, canStart: false };
  }
  if (devResynced) return { started: false, description: "Ce este de făcut pe ansamblurile pe care le poți edita.", message: "Toate ansamblurile sunt la zi.", rows: [], warning: null, question, canStart: false };
  return {
    started: false, description: "Ce este de făcut pe ansamblurile pe care le poți edita.", message: null,
    rows: [{ id: first.id, name: first.name, lines: [{ label: "Copii de aliniat", value: "2" }, { label: "Copii de șters", value: "1" }, { label: "Unități de publicat", value: "Imobiliare.ro: 3, HomeZZ: 1" }] }],
    warning: "1 copie va fi ștearsă, fiindcă originalul ei a fost șters, și va fi retrasă de pe portaluri.", question, canStart: true,
  };
}

// ---------- ACP ----------
// Invented analyses. Every value is written text, as the CRM sends it: nothing is computed here; an excluded
// comparable only changes its labels, so the screens can be seen without a server.

const ACP_NOTE = "Interpretarea AI, compararea a două versiuni și aplicarea prețului recomandat se fac pe site.";
const ACP_SOURCES = [
  { key: "own_properties", name: "Proprietățile mele", description: "Portofoliul agenției tale, inclusiv istoricul de prețuri.", enabled: true },
  { key: "collaboration", name: "Colaborare", description: "Ofertele deschise colaborării de către agențiile partenere.", enabled: true },
  { key: "portal", name: "Portaluri", description: "Oferte de piață — particulari și agenții.", enabled: true },
];
const ACP_SCORES = [["Locație (25%)", "100"], ["Suprafață utilă (20%)", "94"], ["Număr camere (15%)", "100"], ["Distanță (10%)", "88"], ["Etaj (10%)", "80"], ["An construcție (5%)", "90"], ["Stare (5%)", "100"], ["Dotări (5%)", "60"], ["Alte criterii (5%)", "60"]].map(([label, value]) => ({ label: label!, value: value! }));
type SampleAcpState = { selected: boolean; manual: "include" | "exclude" | null };
let acpState: Record<string, SampleAcpState> = { a: { selected: true, manual: null }, b: { selected: true, manual: null }, c: { selected: true, manual: null }, d: { selected: false, manual: null } };
let acpReviewed = false;
let acpVersion = 2;
let acpCreated = 0;
let acpReports: AcpReports["reports"] = [];

const ACP_IDS = { flat: id(1300), thin: id(1301), old: id(1302) };
const ACP_PROPERTIES: AcpForm["properties"] = [
  { id: id(1310), label: "HB-1024 · Apartament 2 camere, Parcul Teilor", title: "Apartament 2 camere, Parcul Teilor", rows: [["Camere", "2"], ["Suprafață utilă", "54 mp"], ["Etaj", "3"], ["Zonă", "Parcul Teilor"], ["An construcție", "2015"], ["Stare", "finisat"], ["Preț", "125.000 EUR"], ["Preț / mp", "2.315 EUR"]].map(([label, value]) => ({ label: label!, value: value! })) },
  { id: id(1311), label: "HB-1031 · Casă cu grădină, Centru", title: "Casă cu grădină, Centru", rows: [["Camere", "4"], ["Suprafață utilă", "—"], ["Etaj", "—"], ["Zonă", "Centru"], ["An construcție", "—"], ["Stare", "—"], ["Preț", "—"], ["Preț / mp", "—"]].map(([label, value]) => ({ label: label!, value: value! })) },
  { id: id(1312), label: "HB-1040 · Garsonieră lângă universitate, cu balcon și loc de parcare", title: "Garsonieră lângă universitate, cu balcon și loc de parcare", rows: [["Camere", "1"], ["Suprafață utilă", "31 mp"], ["Etaj", "5"], ["Zonă", "Universitate"], ["An construcție", "1984"], ["Stare", "renovat"], ["Preț", "62.000 EUR"], ["Preț / mp", "2.000 EUR"]].map(([label, value]) => ({ label: label!, value: value! })) },
];

export function sampleAcpList(q: string, offset: number, propertyId?: string | null): AcpPage {
  const all: AcpPage["analyses"] = [
    ...Array.from({ length: acpCreated }, (_, i) => ({ id: id(1320 + i), title: "ACP · Analiză nouă de exemplu", statusLabel: "Finalizată", tone: "success", line: "28.12.2026 · 8 comparabile · median 2.230 EUR/mp", value: "120.400 EUR" })),
    { id: ACP_IDS.flat, title: "ACP · Apartament 2 camere, Parcul Teilor", statusLabel: "Finalizată", tone: "success", line: "27.12.2026 · 8 comparabile · median 2.230 EUR/mp", value: "120.400 EUR" },
    { id: ACP_IDS.thin, title: "ACP · Casă cu grădină, Centru", statusLabel: "Finalizată", tone: "success", line: "20.12.2026 · 0 comparabile", value: null },
    { id: ACP_IDS.old, title: "ACP · Garsonieră lângă universitate, cu balcon și loc de parcare", statusLabel: "Ciornă", tone: "neutral", line: "02.12.2026 · 3 comparabile", value: null },
  ];
  const term = q.trim().toLowerCase();
  const found = all.filter((a) => (!term || a.title.toLowerCase().includes(term)) && (!propertyId || a.id === ACP_IDS.flat || a.id.startsWith(id(1320).slice(0, 30))));
  return { analyses: offset === 0 ? found : [], total: found.length, nextOffset: null };
}

export function sampleAcpForm(q: string, propertyId?: string | null): AcpForm {
  const term = q.trim().toLowerCase();
  const chosen = ACP_PROPERTIES.find((p) => p.id === propertyId);
  const rest = ACP_PROPERTIES.filter((p) => p !== chosen && (!term || p.label.toLowerCase().includes(term)));
  return { properties: chosen ? [chosen, ...rest] : rest, sources: ACP_SOURCES, note: "Motorul rulează imediat: selectează comparabilele, aplică ajustările și calculează statisticile, determinist și fără AI." };
}

export function sampleAcpCreate(): { id: string; message: string } {
  acpCreated += 1;
  return { id: id(1320 + acpCreated - 1), message: "Analiză finalizată" };
}

function sampleAcpComparable(key: string, title: string, score: number, price: string, tier: string, tone: string, photo: string | null): AcpDetail["comparables"][number] {
  const state = acpState[key] ?? { selected: false, manual: null };
  const suspect = acpReviewed && key === "c";
  const badges = [{ label: tier, tone }];
  if (suspect) badges.push({ label: "Suspect (AI)", tone: "warning" });
  else if (acpReviewed && state.selected) badges.push({ label: "OK (AI)", tone: "success" });
  if (state.manual) badges.push({ label: state.manual === "include" ? "Inclus manual" : "Exclus manual", tone: "info" });
  return {
    key, title, imageUrl: photo, url: key === "d" ? null : "https://example.com/anunt", badges,
    source: `${key === "a" ? "Proprietățile mele" : "Piață"} · Parcul Teilor, Orașul Exemplu`, facts: "2 camere · 52 mp · etaj 2 · 2014 · finisat",
    reason: state.manual ? (state.selected ? "Inclus manual de utilizator." : "Exclus manual de utilizator.") : state.selected ? `Scor ${score}: folosit în calcul.` : `Scor ${score}: sub pragul de 70.`,
    review: suspect && state.selected ? "Verificare AI: Prețul este mult sub celelalte oferte din zonă." : null,
    time: key === "b" ? "Ajustare în timp: 115.000 EUR din T2 2026 × 1.02 = 117.300 EUR la T4 2026 (indice național)." : null,
    price, listed: "preț listat 118.000 EUR", perSqm: "2.230 EUR/mp ajustat", score, selected: state.selected, suspect: suspect && state.selected,
    actions: [state.selected ? { override: "exclude", label: "Exclude" } : { override: "include", label: "Include" }, ...(state.manual ? [{ override: "auto", label: "Revino la automat" }] : [])],
    scores: ACP_SCORES,
    adjustments: key === "d" ? [] : [{ label: "Suprafață utilă", basis: "2 mp în plus la proprietatea ta", amount: "+4.200 EUR", positive: true }, { label: "Etaj", basis: "un etaj diferență", amount: "-1.770 EUR", positive: false }],
    adjustmentsEmpty: key === "d" ? "Nicio ajustare: caracteristicile sunt echivalente sau datele lipsesc." : null,
    adjustmentsTotal: key === "d" ? null : "Total ajustări: +2.430 EUR (2.06%)",
  };
}

export function sampleAcp(acpId: string): AcpDetail {
  const thin = acpId === ACP_IDS.thin;
  const flat = cover(require("../assets/sample-new-flat.jpg"));
  const room = cover(require("../assets/sample-living-room.jpg"));
  const comparables = thin ? [] : [
    sampleAcpComparable("a", "Apartament 2 camere, bloc nou, Parcul Teilor", 93, "120.430 EUR", "Comparabil direct", "success", flat),
    sampleAcpComparable("b", "Apartament decomandat cu vedere spre parc și loc de parcare subteran", 88, "121.900 EUR", "Comparabil direct", "success", room),
    sampleAcpComparable("c", "Apartament 2 camere, etaj intermediar", 76, "104.000 EUR", "Comparabil secundar", "info", null),
    sampleAcpComparable("d", "Apartament 3 camere, altă zonă", 61, "139.000 EUR", "Exclus din analiza principală", "neutral", null),
  ];
  const used = comparables.filter((c) => c.selected);
  return {
    id: acpId, title: thin ? "ACP · Casă cu grădină, Centru" : "ACP · Apartament 2 camere, Parcul Teilor", eyebrow: `ACP · versiunea ${thin ? 1 : acpVersion}`, statusLabel: "Finalizată", tone: "success",
    description: "Ultima rulare: 27 dec. 2026, 10:12. Toate scorurile sunt deterministe și reproductibile.",
    badges: [{ label: `${used.length} comparabile folosite`, tone: "neutral" }, { label: "Metodologie v5 · cu ajustare în timp", tone: "neutral" }, ...(thin ? [] : [{ label: "Încredere 72/100", tone: "success" }])],
    error: null,
    notice: thin ? "Nu există suficiente comparabile pentru o estimare. Adaugă proprietăți similare sau configurează surse de piață, apoi recalculează." : null,
    warning: thin ? null : { title: "Estimarea diferă cu -12% față de prețul de listare (137.000 EUR). Verifică comparabilele.", causes: ["Un comparabil are prețul mult sub celelalte."] },
    result: thin
      ? [{ label: "Valoare estimată · Calcul ACP", value: "—", hint: "interval indisponibil", strong: true }, { label: "Preț recomandat · Calcul ACP", value: "—", hint: "include marja de negociere", strong: false }, { label: "Median preț / mp · Calcul ACP", value: "—", hint: null, strong: false }, { label: "Încredere", value: "—", hint: null, strong: false }]
      : [
          { label: "Valoare estimată · Calcul ACP", value: "120.400 EUR", hint: "interval 114.000 EUR – 126.500 EUR", strong: true },
          { label: "Preț recomandat · Calcul ACP", value: "124.000 EUR", hint: "include marja de negociere", strong: false },
          { label: "Median preț / mp · Calcul ACP", value: "2.230 EUR/mp", hint: "medie 2.190 EUR/mp", strong: false },
          { label: "Încredere", value: "72/100", hint: "cantitate 60 · calitate 80 · dispersie 75", strong: false },
        ],
    target: { propertyId: null, title: thin ? "Casă cu grădină, Centru" : "Apartament 2 camere, Parcul Teilor", location: thin ? "Centru, Orașul Exemplu" : "Parcul Teilor, Orașul Exemplu", snapshot: "Snapshot din 27 dec. 2026, 10:12.", rows: (thin ? ACP_PROPERTIES[1]! : ACP_PROPERTIES[0]!).rows.filter((row) => row.label !== "Zonă") },
    chart: { rows: used.map((c, i) => ({ key: c.key, title: c.title, value: ["2.230 EUR", "2.257 EUR", "1.925 EUR", "2.100 EUR"][i] ?? "2.100 EUR", share: [96, 97, 83, 90][i] ?? 90 })), note: used.length ? "Mediana comparabilelor: 2.230 EUR/mp · prețul actual al proprietății: 2.315 EUR/mp" : null },
    chartEmpty: used.length === 0 ? "Nu există comparabile folosite. Include manual comparabile sau adaugă surse noi." : null,
    comparablesNote: acpReviewed && !thin ? "Verificare AI din 28 dec. 2026, 09:40: 1 suspecte. Nimic nu se exclude automat — tu decizi, iar analiza se recalculează după decizia ta." : "Ordonate după scorul de similaritate. Poți include sau exclude manual orice comparabil — analiza se recalculează.",
    comparablesEmpty: thin ? "Nu s-a găsit niciun candidat în sursele selectate. Verifică dacă există proprietăți similare în același oraș și cu același tip de tranzacție." : null,
    comparables, sources: [],
    published: thin ? [] : [{ title: "Prețuri medii în zonă", intro: "Statistici publicate de Sursă Exemplu, citite la 27.12.2026. Sunt informative: nu intră în estimarea noastră.", lines: [{ label: "Preț mediu / mp", value: "2.180 EUR" }, { label: "Oferte active", value: "146" }], note: null }],
    explanation: thin ? ["Nu am găsit candidați în sursele alese."] : ["Am găsit 12 candidați în sursele alese.", "Am păstrat comparabilele cu scor de cel puțin 70 de puncte.", "Am adus fiecare preț la caracteristicile proprietății tale.", "Valoarea estimată este mediana prețurilor ajustate pe metru pătrat, înmulțită cu suprafața."],
    weights: [["Locație", "25%"], ["Suprafață utilă", "20%"], ["Număr camere", "15%"], ["Distanță", "10%"], ["Etaj", "10%"], ["An construcție", "5%"], ["Stare", "5%"], ["Dotări", "5%"], ["Alte criterii", "5%"]].map(([label, value]) => ({ label: label!, value: value! })),
    thresholds: "Peste 85 puncte: comparabil direct. Între 70 și 85: secundar. Sub 70: exclus automat.",
    notes: thin ? [] : ["Puține comparabile directe."],
    rerunLabel: "Recalculează",
    review: { label: "Verificare AI", cost: 2, note: "Verificarea AI consumă 2 credite AI. Nimic nu se exclude automat — tu decizi.", canRun: used.length > 0 },
    webNote: ACP_NOTE,
  };
}

export function sampleAcpRerun(): { ok: boolean; message: string } {
  acpReviewed = false;
  return { ok: true, message: "Analiză recalculată" };
}

export function sampleAcpOverride(key: string, override: "include" | "exclude" | "auto"): { ok: boolean; message: string } {
  const automatic: Record<string, boolean> = { a: true, b: true, c: true, d: false };
  acpState = { ...acpState, [key]: override === "auto" ? { selected: automatic[key] ?? false, manual: null } : { selected: override === "include", manual: override } };
  acpReviewed = false;
  return { ok: true, message: "Comparabil actualizat" };
}

export function sampleAcpReview(): { ok: boolean; message: string } {
  acpReviewed = true;
  return { ok: true, message: "Verificare AI: 1 comparabile suspecte. Decizi tu dacă le excluzi." };
}

export function sampleAcpVersions(acpId: string): AcpVersions {
  const rows = (value: string, confidence: string) => [{ label: "Comparabile", value: "3/8" }, { label: "Valoare", value }, { label: "Preț recomandat", value: "124.000 EUR" }, { label: "Încredere", value: confidence }];
  const versions = Array.from({ length: acpVersion }, (_, i) => acpVersion - i).map((n) => ({
    id: n === acpVersion ? ACP_IDS.flat : id(1340 + n), title: `Versiunea ${n}`, current: n === acpVersion && acpId === ACP_IDS.flat || (n !== acpVersion && acpId === id(1340 + n)),
    badges: [...(n === acpVersion && acpId === ACP_IDS.flat || (n !== acpVersion && acpId === id(1340 + n)) ? [{ label: "Afișată", tone: "info" }] : []), { label: "Metodologie v5 · cu ajustare în timp", tone: "neutral" }],
    line: `Date piață la data de ${20 + n} dec. 2026, 10:12 · Ana Exemplu`, rows: rows(n === acpVersion ? "120.400 EUR" : "118.900 EUR", n === acpVersion ? "72/100" : "68/100"),
  }));
  const current = versions.find((v) => v.current)?.id ?? ACP_IDS.flat;
  return {
    currentId: current, latestId: ACP_IDS.flat, note: "Fiecare versiune este un snapshot istoric: nu se recalculează automat. Recalcularea creează o versiune nouă.",
    historic: current !== ACP_IDS.flat ? "Vizualizezi un snapshot istoric. Există o versiune mai nouă a acestei analize." : null, empty: null, newVersionLabel: "Recalculează cu date actuale", versions,
  };
}

export function sampleAcpNewVersion(): { id: string; ok: boolean; message: string } {
  acpVersion += 1;
  acpReviewed = false;
  return { id: ACP_IDS.flat, ok: true, message: `Versiunea ${acpVersion} a fost creată` };
}

export function sampleAcpReports(acpId: string): AcpReports {
  const versions = sampleAcpVersions(acpId).versions.map((v) => ({ id: v.id, label: `${v.title}${v.id === acpId ? " (curentă)" : ""} · ${(v.line.split(" · ")[0] ?? "").replace("Date piață la data de ", "")}`, line: `${v.line.split(" · ")[0]} · 3 comparabile folosite` }));
  return { note: "PDF profesional generat din snapshot-ul versiunii selectate. Cifrele rămân identice și peste luni.", generateLabel: "Generează raport PDF", appendixLabel: "Include anexa tehnică", empty: "Nu există încă rapoarte pentru versiunea selectată.", versions, reports: acpReports };
}

export function sampleAcpReport(versionId: string): { ok: boolean; message: string } {
  const n = acpReports.filter((r) => r.analysisId === versionId).length + 1;
  acpReports = [{ id: id(1360 + acpReports.length), analysisId: versionId, title: `Raport nr. ${n} · versiunea ${versionId === ACP_IDS.flat ? acpVersion : 1}`, line: "Generat 28 dec. 2026, 09:45 · date piață 27 dec. 2026, 10:12", error: null, stateLabel: "Disponibil", tone: "success", hasFile: true }, ...acpReports];
  return { ok: true, message: "Raport generat" };
}

export const sampleAcpReportUrl = (): { url: string } => ({ url: "https://example.com/raport-acp.pdf" });
