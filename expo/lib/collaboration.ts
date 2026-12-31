// Colaborare între agenții: the shapes the CRM answers with and the words the screens show for them. Pure: no
// network, no storage. The rules (who sees what, who may import or propose) are the site's and run on the server.
import type {
  GetMobileCollaborationOfferOutput,
  GetMobileCollaborationOutput,
  GetMobileCollaborationProposalOutput,
  ImportMobileCollaborationOfferOutput,
  ListMobileCollaborationClientsOutput,
  ListMobileCollaborationOffersInput,
  ListMobileCollaborationOffersOutput,
  ListMobileCollaborationProposalsOutput,
} from "./api.gen";
import type { OwnerProblem } from "./owner-listings";
import { PROBLEM_TEXTS, type ProblemKind } from "./problems";

export type CollabOverview = GetMobileCollaborationOutput;
export type CollabOfferPage = ListMobileCollaborationOffersOutput;
export type CollabOffer = CollabOfferPage["offers"][number];
export type CollabOfferDetail = GetMobileCollaborationOfferOutput;
export type CollabImportState = NonNullable<CollabOfferDetail["imported"]>;
export type CollabImportResult = ImportMobileCollaborationOfferOutput;
export type CollabClient = ListMobileCollaborationClientsOutput["clients"][number];
export type CollabProposals = ListMobileCollaborationProposalsOutput;
export type CollabProposal = CollabProposals["outgoing"][number];
export type CollabThread = GetMobileCollaborationProposalOutput;
export type CollabMessage = CollabThread["messages"][number];
export type CollabPlace = CollabOverview["places"][number];
export type CollabTab = "offers" | "outgoing" | "incoming";

/** The filters of the offers list, as typed. Kept while the app is open. */
export interface CollabFilters {
  q: string;
  places: { value: string; label: string }[];
  propertyType: string | null;
  transaction: "sale" | "rent" | null;
  priceMin: string;
  priceMax: string;
  roomsMin: string;
  surfaceMin: string;
  agency: { id: string; name: string } | null;
  sort: string;
}

export const NO_COLLAB_FILTERS: CollabFilters = { q: "", places: [], propertyType: null, transaction: null, priceMin: "", priceMax: "", roomsMin: "", surfaceMin: "", agency: null, sort: "newest" };
const SORTS = ["newest", "price-asc", "price-desc", "commission-desc"] as const;
type Sort = (typeof SORTS)[number];

/** A whole number as typed („95.000”, „95 000 €”); null when the field holds none. */
export function collabNumber(text: string): number | null {
  const digits = text.replace(/[^\d]/g, "");
  if (!digits) return null;
  const value = Number(digits);
  return Number.isSafeInteger(value) ? value : null;
}

/** What the server is asked for: only the choices made, in the site's own names. */
export function collabFilterInput(filters: CollabFilters, offset: number): ListMobileCollaborationOffersInput {
  const input: ListMobileCollaborationOffersInput = { offset };
  const q = filters.q.trim();
  if (q) input.q = q.slice(0, 120);
  if (filters.places.length) input.places = filters.places.map((p) => p.value);
  if (filters.propertyType) input.propertyType = filters.propertyType;
  if (filters.transaction) input.transaction = filters.transaction;
  const priceMin = collabNumber(filters.priceMin);
  const priceMax = collabNumber(filters.priceMax);
  const roomsMin = collabNumber(filters.roomsMin);
  const surfaceMin = collabNumber(filters.surfaceMin);
  if (priceMin !== null) input.priceMin = priceMin;
  if (priceMax !== null) input.priceMax = priceMax;
  if (roomsMin !== null) input.roomsMin = roomsMin;
  if (surfaceMin !== null) input.surfaceMin = surfaceMin;
  if (filters.agency) input.agencyId = filters.agency.id;
  if ((SORTS as readonly string[]).includes(filters.sort) && filters.sort !== "newest") input.sort = filters.sort as Sort;
  return input;
}

/** How many filters narrow the list. The search and the sorting are not counted: they stay when filters are cleared. */
export function activeCollabFilters(filters: CollabFilters): number {
  return [
    filters.places.length > 0,
    filters.propertyType !== null,
    filters.transaction !== null,
    collabNumber(filters.priceMin) !== null || collabNumber(filters.priceMax) !== null,
    collabNumber(filters.roomsMin) !== null,
    collabNumber(filters.surfaceMin) !== null,
    filters.agency !== null,
  ].filter(Boolean).length;
}

/** „Șterge filtrele”: the search and the sorting stay. */
export function clearCollabFilters(filters: CollabFilters): CollabFilters {
  return { ...NO_COLLAB_FILTERS, q: filters.q, sort: filters.sort };
}

/** What stops the filters from being applied, said beside the button; null when nothing does. */
export function collabFilterProblem(filters: CollabFilters): string | null {
  const min = collabNumber(filters.priceMin);
  const max = collabNumber(filters.priceMax);
  if (min !== null && max !== null && min > max) return "Prețul minim este mai mare decât cel maxim.";
  const rooms = collabNumber(filters.roomsMin);
  if (rooms !== null && rooms > 30) return "Numărul de camere este prea mare.";
  return null;
}

const key = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

/** The places that match what was typed, without diacritics, the ones with most offers first; all of them when nothing is typed. */
export function searchCollabPlaces(places: readonly CollabPlace[], q: string, limit = 60): CollabPlace[] {
  const term = key(q);
  const found = term ? places.filter((p) => key(p.label).includes(term)) : [...places];
  return found.sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, "ro")).slice(0, limit);
}

export function collabPlacesSummary(places: CollabFilters["places"]): string {
  if (places.length === 0) return "Toate localitățile";
  if (places.length === 1) return places[0]!.label;
  return `${places.length} locuri alese`;
}

const grouped = (value: number) => String(Math.round(value)).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
const SIGNS: Record<string, string> = { EUR: "€", USD: "$", RON: "lei", GBP: "£" };
const de = (count: number) => (count % 100 === 0 || count % 100 >= 20 ? "de " : "");
const decimal = (value: number) => String(Math.round(value * 100) / 100).replace(".", ",");

/** „95.000 €”; an offer without a price says so. */
export function collabPrice(price: number | null, currency: string): string {
  return price === null ? "Preț nedisponibil" : `${grouped(price)} ${SIGNS[currency.toUpperCase()] ?? currency}`;
}

/** „1,5% comision”, as on the site's cards; null when the agency set none. */
export function collabCommission(percent: number | null): string | null {
  return percent === null ? null : `${decimal(percent)}% comision`;
}

/** The line under the title: type, rooms, surface — only what the offer has. */
export function collabFacts(offer: Pick<CollabOffer, "typeLabel" | "rooms" | "surface">): string {
  return [offer.typeLabel, offer.rooms ? (offer.rooms === 1 ? "o cameră" : `${offer.rooms} ${de(offer.rooms)}camere`) : null, offer.surface ? `${decimal(offer.surface)} m²` : null].filter(Boolean).join(", ");
}

/** „o ofertă”, „24 de oferte”, „nicio ofertă”. */
export function collabTotal(total: number): string {
  if (total <= 0) return "Nicio ofertă";
  return total === 1 ? "O ofertă" : `${grouped(total)} ${de(total)}oferte`;
}

/** What the card says about the agent's own proposals on the offer. */
export function collabProposalsSent(count: number): string | null {
  if (count <= 0) return null;
  return count === 1 ? "o propunere trimisă" : `${count} ${de(count)}propuneri trimise`;
}

/** The rows of the offer's details card, the ones the site's window shows; a missing value is left out. */
export function collabDetailRows(offer: CollabOfferDetail): { label: string; value: string }[] {
  const rows: [string, string | null][] = [
    ["Tip", offer.typeLabel],
    ["Tranzacție", offer.transactionLabel],
    ["Camere", offer.rooms ? String(offer.rooms) : null],
    ["Băi", offer.bathrooms ? String(offer.bathrooms) : null],
    ["Suprafață", offer.surface ? `${decimal(offer.surface)} m²` : null],
    ["Etaj", offer.floor !== null ? (offer.floor === 0 ? "Parter" : String(offer.floor)) : null],
    ["An construcție", offer.buildYear ? String(offer.buildYear) : null],
    ["Referință", offer.reference],
  ];
  return rows.filter((row): row is [string, string] => Boolean(row[1])).map(([label, value]) => ({ label, value }));
}

export const COLLAB_PRIVACY_NOTE = "Datele proprietarului rămân la agenția care deține mandatul. Comunicarea se face prin mesajele propunerii.";
export const COLLAB_CLIENT_NOTE = "Agenția care deține anunțul vede doar numele clientului propus, nu datele lui de contact.";
export const COLLAB_IMPORT_NOTE = "Adaugă oferta în portofoliul tău, ca anunț propriu pe care îl poți publica.";
export const COLLAB_IMPORT_QUESTION = "Imporți oferta în portofoliu?";
/** What the import does, said before it happens — the site's own four points. */
export const COLLAB_IMPORT_POINTS = [
  "Anunțul intră în portofoliul tău ca anunț nou, activ și nepublicat.",
  "Pozele apar treptat, în câteva minute.",
  "Agenția care deține anunțul este anunțată.",
  "Dacă oferta nu are locație exactă publică, pui tu poziția pe hartă înainte de publicare.",
];

const two = (n: number) => String(n).padStart(2, "0");
const MONTHS = ["ian.", "feb.", "mar.", "apr.", "mai", "iun.", "iul.", "aug.", "sept.", "oct.", "nov.", "dec."];
const dayStart = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

/** „azi, 09:05”, „ieri, 21:10”, „20 dec., 09:05”, with the year when it is another one. */
export function collabTime(iso: string, now: Date): string {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return "";
  const hour = `${two(at.getHours())}:${two(at.getMinutes())}`;
  const days = Math.round((dayStart(now) - dayStart(at)) / 86_400_000);
  if (days === 0) return `azi, ${hour}`;
  if (days === 1) return `ieri, ${hour}`;
  return `${collabDay(iso, now)}, ${hour}`;
}

export function collabDay(iso: string, now: Date): string {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return "";
  return `${at.getDate()} ${MONTHS[at.getMonth()]}${at.getFullYear() === now.getFullYear() ? "" : ` ${at.getFullYear()}`}`;
}

/** What the offer's page says about an import the agency already has. */
export function collabImportedLine(state: Pick<CollabImportState, "importedByMe" | "importedByName" | "importedAt">, now: Date): string {
  return `Importat de ${state.importedByMe ? "tine" : state.importedByName}, ${collabDay(state.importedAt, now)}`;
}

/** Under the imported line when the listing is a colleague's and cannot be opened. */
export function collabImportedElsewhere(state: Pick<CollabImportState, "reference">): string {
  return `Anunțul${state.reference ? ` ${state.reference}` : ""} este în portofoliul colegului tău.`;
}

/** What the screen says once the import answered: a new listing, or the one the agency already had. */
export function collabImportDone(result: CollabImportResult): string {
  if (result.created) return `Oferta a fost importată. Anunțul nou are referința ${result.reference ?? "nouă"}.`;
  return result.importedByMe ? "Oferta era deja importată de tine." : `Oferta era deja importată de ${result.importedByName}.`;
}

/** The other agency and, on a request received, the agent who sent it. */
export function proposalAgency(p: Pick<CollabProposal, "direction" | "ownerAgencyName" | "requesterAgencyName" | "requesterAgentName">): string {
  return p.direction === "incoming" ? `${p.requesterAgencyName}${p.requesterAgentName ? ` · ${p.requesterAgentName}` : ""}` : p.ownerAgencyName;
}

/** „Client: Ana Exemplu” on a request received, „Client propus: …” on one sent. */
export function proposalClient(p: Pick<CollabProposal, "direction" | "clientLabel">): string {
  return `${p.direction === "incoming" ? "Client" : "Client propus"}: ${p.clientLabel}`;
}

export function proposalMessages(count: number): string {
  if (count <= 0) return "Niciun mesaj";
  return count === 1 ? "Un mesaj" : `${count} ${de(count)}mesaje`;
}

/** The colours of a status, by the tone the CRM names; an unknown tone reads as neutral. */
export function collabTone(tone: string): { bg: string; text: string } {
  if (tone === "success") return { bg: "bg-[#dff3e6] dark:bg-[#1f4633]", text: "text-[#17663a] dark:text-[#8fd9ad]" };
  if (tone === "danger") return { bg: "bg-[#fbe3e1] dark:bg-[#4a2a28]", text: "text-[#a3271c] dark:text-[#f2a39b]" };
  if (tone === "info") return { bg: "bg-[#e1edf9] dark:bg-[#27466a]", text: "text-[#1d4f85] dark:text-[#9cc6ee]" };
  if (tone === "primary") return { bg: "bg-[#f5ecd9] dark:bg-[#463b25]", text: "text-[#7a5a12] dark:text-[#e3c888]" };
  return { bg: "bg-secondary", text: "text-muted-foreground" };
}

/** The three lists, with their counts; the offers leave when the agency does not take part. */
export function collabTabs(participating: boolean, counts: { offers: number | null; outgoing: number | null; incoming: number | null }): { value: CollabTab; label: string; count: string | null }[] {
  const count = (n: number | null) => (n === null || n <= 0 ? null : n > 999 ? "999+" : String(n));
  const tabs: { value: CollabTab; label: string; count: string | null }[] = [
    { value: "outgoing", label: "Trimise", count: count(counts.outgoing) },
    { value: "incoming", label: "Primite", count: count(counts.incoming) },
  ];
  return participating ? [{ value: "offers", label: "Oferte", count: count(counts.offers) }, ...tabs] : tabs;
}

export const COLLAB_TAB_TITLES: Record<CollabTab, string> = { offers: "Oferte partenere", outgoing: "Propunerile mele", incoming: "Cereri primite" };
export const COLLAB_EMPTY: Record<"outgoing" | "incoming", { title: string; text: string }> = {
  outgoing: { title: "Nu ai trimis propuneri", text: "Alege o ofertă din „Oferte” și propune-o unui client din portofoliul tău." },
  incoming: { title: "Nicio cerere primită", text: "Când o altă agenție Habitoo propune un client pentru una dintre proprietățile tale deschise spre colaborare, cererea apare aici." },
};

/** „2 așteaptă răspuns”, above the requests received. */
export function collabWaiting(pending: number): string | null {
  if (pending <= 0) return null;
  return pending === 1 ? "O cerere așteaptă răspuns" : `${pending} ${de(pending)}cereri așteaptă răspuns`;
}

export const COLLAB_MESSAGE_MAX = 4000;
export const COLLAB_PROPOSAL_MESSAGE_MAX = 2000;
/** The message as it is sent; null when there is nothing to send. */
export function collabMessageToSend(text: string): string | null {
  const body = text.trim().slice(0, COLLAB_MESSAGE_MAX);
  return body ? body : null;
}

/** Whether „Trimite propunerea” can be pressed, and why not. */
export function proposeProblem(client: CollabClient | null, sending: boolean): string | null {
  if (sending) return "Se trimite…";
  return client ? null : "Alege clientul pe care îl propui.";
}

/** Where a notification about a collaboration leads: its proposal, or the lists when it names none. Null for any other notification. */
export function collabNoticeRoute(notice: { collaboration?: { proposalId: string | null } | null | undefined }): { pathname: string; params?: Record<string, string> } | null {
  const target = notice.collaboration;
  if (!target) return null;
  return target.proposalId ? { pathname: "/collaboration/proposal/[id]", params: { id: target.proposalId } } : { pathname: "/collaboration", params: { tab: "incoming" } };
}

/** The words for a Colaborare screen that could not load. `sentence` is what the CRM wrote for the refusal. */
export function collabProblem(kind: ProblemKind, what: "offers" | "offer" | "proposals" | "proposal", sentence?: string | null): OwnerProblem {
  const said = sentence?.trim();
  if (kind === "offline") return { kind: "offline", title: "Fără internet", message: "Verifică conexiunea și încearcă din nou.", retry: true };
  if (kind === "session") return { kind: "session", title: "Sesiunea a expirat", message: "Ieși din cont și intră din nou.", retry: false };
  if (kind === "access") return { kind: "access", title: "Nu ai acces", message: said || "Contul agenției nu are acces la Colaborare.", retry: false };
  if (kind === "preview") return { kind: "preview", title: "Indisponibil în previzualizare", message: PROBLEM_TEXTS.preview, retry: false };
  if (kind === "missing") {
    return what === "proposal"
      ? { kind: "gone", title: "Propunerea nu mai există", message: said || "Nu mai există sau nu îți este accesibilă.", retry: false }
      : { kind: "gone", title: "Oferta nu mai este disponibilă", message: said || "A fost retrasă din Colaborare de agenția care o deține.", retry: false };
  }
  if (kind === "conflict" && said) return { kind: "access", title: "Colaborare indisponibilă", message: said, retry: false };
  const names = { offers: "Ofertele nu au putut fi încărcate", offer: "Oferta nu a putut fi încărcată", proposals: "Propunerile nu au putut fi încărcate", proposal: "Propunerea nu a putut fi încărcată" };
  return { kind: "server", title: names[what], message: said || "Încearcă din nou peste câteva momente.", retry: true };
}

/** Next page appended, without an offer shown twice when the list moved between two requests. */
export function mergeCollabOffers(current: readonly CollabOffer[], next: readonly CollabOffer[]): CollabOffer[] {
  const seen = new Set(current.map((o) => o.id));
  return [...current, ...next.filter((o) => !seen.has(o.id))];
}

// ---------- IP3: Raportează and Blochează agenția ----------

export type CollabModeration = NonNullable<CollabThread["moderation"]>;
export type CollabModerationMode = "report" | "block" | "unblock";
export interface CollabMenuItem {
  mode: CollabModerationMode;
  label: string;
  destructive: boolean;
  /** IP5: the action belongs to someone else (the agency's administrator); the row only says so. */
  locked?: string;
}

/**
 * The discreet menu of a proposal. An older server sends no `moderation`, so there is no menu. Everyone can report;
 * only the agency's administrator blocks and unblocks, and the server decides who that is. An agent sees the block row
 * too (IP5), marked `locked` with the server's short sentence: tapping it explains instead of blocking.
 */
export function collabMenu(thread: Pick<CollabThread, "moderation"> | null): CollabMenuItem[] {
  const m = thread?.moderation;
  if (!m) return [];
  return [
    { mode: "report", label: "Raportează", destructive: false },
    ...(m.canBlock ? [{ mode: "block" as const, label: "Blochează agenția", destructive: true }] : []),
    ...(!m.canBlock && !m.canUnblock && !m.blocked && m.blockNote ? [{ mode: "block" as const, label: m.blockNote, destructive: false, locked: COLLAB_BLOCK_ADMIN_ONLY }] : []),
    ...(m.canUnblock ? [{ mode: "unblock" as const, label: "Deblochează agenția", destructive: false }] : []),
  ];
}

/** Whether new messages can be written: never while a block stands between the two agencies. */
/** Whether this person may carry out a menu action: a locked row never counts. */
export function collabMenuAllows(thread: Pick<CollabThread, "moderation"> | null, mode: CollabModerationMode): boolean {
  return collabMenu(thread).some((item) => item.mode === mode && !item.locked);
}

export function collabCanWrite(thread: Pick<CollabThread, "moderation">): boolean {
  return thread.moderation?.blocked !== true;
}

/** What a locked block row answers when tapped. */
export const COLLAB_BLOCK_ADMIN_ONLY = "Doar administratorul agenției poate bloca sau debloca o agenție.";
export const COLLAB_REPORT_NOTE = "Raportarea ajunge la echipa Habitoo ca tichet, cu motivul ales și legătura spre această propunere. Cealaltă agenție nu este anunțată.";
export const COLLAB_BLOCK_POINTS = [
  "Propunerile și mesajele noi dintre cele două agenții se opresc, în ambele sensuri.",
  "Ofertele nu se mai văd de la o agenție la cealaltă.",
  "Istoricul rămâne vizibil.",
  "Poți debloca agenția oricând, din același meniu.",
];
export const COLLAB_UNBLOCK_POINTS = ["Cele două agenții își văd din nou ofertele.", "Se pot trimite din nou propuneri și mesaje."];

/** The words of the screen opened from the menu, with the other agency's name. */
export function collabModerationCopy(mode: CollabModerationMode, agencyName: string) {
  if (mode === "report") return { title: "Raportează propunerea", action: "Trimite raportarea", busy: "Se trimite…", points: [] as string[] };
  if (mode === "block") return { title: `Blochezi ${agencyName}?`, action: "Blochează agenția", busy: "Se blochează…", points: COLLAB_BLOCK_POINTS };
  return { title: `Deblochezi ${agencyName}?`, action: "Deblochează agenția", busy: "Se deblochează…", points: COLLAB_UNBLOCK_POINTS };
}

/** What is sent for a report: the reason is required and must be one the server offered; the details are cut to its limit. */
export function collabReportInput(moderation: CollabModeration, reason: string | null, details: string): { reason: string; details?: string } | null {
  if (!reason || !moderation.reasons.some((r) => r.value === reason)) return null;
  const text = details.trim().slice(0, moderation.detailsMax);
  return text ? { reason, details: text } : { reason };
}
