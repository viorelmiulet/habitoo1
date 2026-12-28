// Sample-data mode for store screenshots: a link with `lovable-sample-data=1` turns it on and
// `lovable-sample-data=0` turns it off. While on, screens show the made-up records below in place of
// the CRM and the signed-in account. Held in memory only, so a restart turns it off; writes, the CRM
// and the app opened without the link are left as they are.
import { Asset } from "expo-asset";

import type { HabiStart, HabiTurn } from "./habi";
import type { AiOverview, Autofill, CallNote, LeadAi, ListingCheck, Suggestions } from "./ai";
import type { ClientRequest, Contact, ContactDetail } from "./clients";
import type { Lead, Profile, Property, PropertyListItem, StageCounts } from "./data";
import type { ListMobileNotificationsOutput } from "./api.gen";
import type { Notice, Thread, WhatsappInbox } from "./inbox";
import type { ArgusDetail, ArgusFilters, ArgusListing, ArgusPage, ArgusPlace, ArgusPlaceKind, ArgusPropertyType, ArgusStatus } from "./argus";
import { type OwnerComment, type OwnerFilters, type OwnerListing, type OwnerListingDetail, type OwnerListingPage, type OwnerPlace, typedNumber } from "./owner-listings";
import type { Viewing } from "./schedule";

let on = false;
const listeners = new Set<() => void>();

export function isSampleData(): boolean {
  return on;
}

export function subscribeSampleData(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Reads the switch from a link; a link without it changes nothing. */
export function applySampleDataLink(url: string | null | undefined): void {
  const match = /[?&]lovable-sample-data=([01])\b/.exec(url ?? "");
  if (!match) return;
  const next = match[1] === "1";
  if (next === on) return;
  on = next;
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
    { id: id(602), kind: "match", title: "Potrivire nouă pentru Ioana Model", body: "Apartament 3 camere, vedere spre parc", createdAt: ago(140), read: false, opens: { screen: "request", id: id(501) }, webUrl: null },
    { id: id(603), kind: "portal", title: "Anunț publicat", body: "Garsonieră renovată lângă metrou", createdAt: ago(60 * 27), read: true, opens: { screen: "property", id: id(102) }, webUrl: null },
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

export function sampleWhatsapp(now = new Date()): WhatsappInbox {
  const ago = (minutes: number) => new Date(now.getTime() - minutes * 60_000).toISOString();
  return {
    connected: true,
    viaQr: true,
    conversations: [
      { phone: "+40755550101", name: "Ioana Model", waName: "Ioana", contactId: id(401), leadId: null, lastAt: ago(12), unread: 1, lastText: "Putem muta vizionarea la ora 17?", lastMine: false, lastStatus: "sent" },
      { phone: "+40755550102", name: "Radu Test", waName: null, contactId: id(402), leadId: null, lastAt: ago(60 * 5), unread: 0, lastText: "V-am trimis detaliile garsonierei.", lastMine: true, lastStatus: "read" },
      { phone: "+40755550199", name: "+40755550199", waName: null, contactId: null, leadId: null, lastAt: ago(60 * 30), unread: 0, lastText: "Bună ziua, mai este disponibil apartamentul?", lastMine: false, lastStatus: "sent" },
    ],
  };
}

export function sampleThread(now = new Date()): Thread {
  const ago = (minutes: number) => new Date(now.getTime() - minutes * 60_000).toISOString();
  return {
    connected: true,
    viaQr: true,
    phone: "+40755550101",
    unread: 0,
    canWrite: true,
    notice: null,
    messages: [
      { id: "s1", mine: true, text: "Bună ziua! Confirm vizionarea de azi, la 16:00.", template: null, fromPhone: false, status: "read", at: ago(95), error: null },
      { id: "s2", mine: false, text: "Putem muta vizionarea la ora 17?", template: null, fromPhone: false, status: "sent", at: ago(12), error: null },
    ],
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
};

export const sampleHabiStart: HabiStart = {
  enabled: true,
  message: null,
  suggestions: [
    { label: "Ce am de făcut azi?", message: "Ce am de făcut azi?" },
    { label: "Lead-uri fără follow-up", message: "Care lead-uri nu au follow-up programat?" },
  ],
};

export const sampleHabiTurn: HabiTurn = {
  entries: [{ content: "Azi ai 2 vizionări și un lead nou fără răspuns. Începe cu vizionarea de la 16:00 din Aviatorilor.", warnings: [], note: null, copyable: false }],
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
