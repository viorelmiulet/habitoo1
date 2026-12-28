// „Anunțuri particulari” (MAP Habitoo) pe telefon: filtrele, textele și regulile ecranelor. Fără rețea și fără
// React: datele vin prin useStore(), iar regulile de acces, import și AI rămân pe server.
import { creditsWord } from "./ai";
import type {
  GetMobileOwnerListingOutput,
  ListMobileOwnerListingCommentsOutput,
  ListMobileOwnerListingsInput,
  ListMobileOwnerListingsOutput,
  ListMobileOwnerPlacesOutput,
} from "./api.gen";

export type OwnerListing = ListMobileOwnerListingsOutput["listings"][number];
export type OwnerListingPage = ListMobileOwnerListingsOutput;
export type OwnerSource = ListMobileOwnerListingsOutput["sources"][number];
export type OwnerListingDetail = GetMobileOwnerListingOutput;
export type OwnerComment = ListMobileOwnerListingCommentsOutput["comments"][number];
export type OwnerPlace = ListMobileOwnerPlacesOutput["places"][number];

export type OwnerTransaction = NonNullable<ListMobileOwnerListingsInput["transaction"]>;
export type OwnerCategory = NonNullable<ListMobileOwnerListingsInput["category"]>;
export type OwnerSort = NonNullable<ListMobileOwnerListingsInput["sort"]>;

/** A place chosen in „Localități și zone”: the code the server filters by and the path shown to the agent. */
export interface PickedPlace {
  token: string;
  label: string;
}

/** What the agent has chosen. Number fields keep the text as typed; `ownerFilterInput` reads them. */
export interface OwnerFilters {
  q: string;
  transaction: OwnerTransaction | null;
  category: OwnerCategory | null;
  places: PickedPlace[];
  rooms: number[];
  priceMin: string;
  priceMax: string;
  surfaceMin: string;
  surfaceMax: string;
  floorMin: string;
  floorMax: string;
  yearMin: string;
  yearMax: string;
  /** As on the site: a year range keeps listings without a year unless this is turned off. */
  yearUnknown: boolean;
  source: string | null;
  days: number | null;
  sort: OwnerSort;
  /** The listing's ID at its source, as the site's „ID anunț” field. */
  externalId: string;
}

export const NO_OWNER_FILTERS: OwnerFilters = {
  q: "", transaction: null, category: null, places: [], rooms: [], priceMin: "", priceMax: "", surfaceMin: "", surfaceMax: "",
  floorMin: "", floorMax: "", yearMin: "", yearMax: "", yearUnknown: true, source: null, days: null, sort: "newest", externalId: "",
};

type Choice<T> = { value: T; label: string };

// The names the site uses for the same choices.
export const OWNER_TRANSACTIONS: Choice<OwnerTransaction>[] = [
  { value: "sale", label: "Vânzare" },
  { value: "rent", label: "Închiriere" },
  { value: "rent_day", label: "Regim hotelier" },
];
export const OWNER_CATEGORIES: Choice<OwnerCategory>[] = [
  { value: "apartamente", label: "Apartamente" },
  { value: "case", label: "Case/Vile" },
  { value: "comerciale", label: "Comerciale" },
  { value: "terenuri", label: "Terenuri" },
];
export const OWNER_ROOMS: Choice<number>[] = [1, 2, 3, 4, 5].map((value) => ({ value, label: value === 5 ? "5+" : String(value) }));
export const OWNER_DAYS: Choice<number>[] = [
  { value: 0, label: "De azi" },
  { value: 2, label: "Ultimele 2 zile" },
  { value: 3, label: "Ultimele 3 zile" },
  { value: 7, label: "Ultimele 7 zile" },
];
export const OWNER_SORTS: Choice<OwnerSort>[] = [
  { value: "newest", label: "Cele mai noi" },
  { value: "price_asc", label: "Preț crescător" },
  { value: "price_desc", label: "Preț descrescător" },
  { value: "surface_desc", label: "Suprafață descrescătoare" },
];

/** A whole number typed in a field: digits only, with a minus for floors („-1” is the basement). `null` when empty or not a number. */
export function typedNumber(text: string): number | null {
  const cleaned = text.replace(/[^\d-]/g, "");
  if (!/^-?\d+$/.test(cleaned)) return null;
  const value = Number(cleaned);
  return Number.isSafeInteger(value) ? value : null;
}

type RangeKey = "price" | "surface" | "floor" | "year";
const RANGES: Record<RangeKey, { name: string; min: number; max: number }> = {
  price: { name: "Prețul", min: 0, max: 1e9 },
  surface: { name: "Suprafața", min: 0, max: 1e6 },
  floor: { name: "Etajul", min: -5, max: 100 },
  year: { name: "Anul construcției", min: 1800, max: 2100 },
};
const range = (filters: OwnerFilters, key: RangeKey): [number | null, number | null] => [typedNumber(filters[`${key}Min`]), typedNumber(filters[`${key}Max`])];

/** What stops the filters from being applied, in the agent's words; `null` when they can be. */
export function ownerFilterProblem(filters: OwnerFilters): string | null {
  for (const key of Object.keys(RANGES) as RangeKey[]) {
    const { name, min, max } = RANGES[key];
    const [low, high] = range(filters, key);
    for (const [typed, value] of [[filters[`${key}Min`], low], [filters[`${key}Max`], high]] as const) {
      if (typed.trim() !== "" && value === null) return `${name} trebuie scris cu cifre.`;
      if (value !== null && (value < min || value > max)) return `${name} trebuie să fie între ${min} și ${max}.`;
    }
    if (low !== null && high !== null && low > high) return `${name}: „de la” e mai mare decât „până la”.`;
  }
  return null;
}

/** How many filters are on. The search text and the sort order are not filters. */
export function activeOwnerFilters(filters: OwnerFilters): number {
  const filled = (key: RangeKey) => range(filters, key).some((value) => value !== null);
  return [
    filters.transaction !== null,
    filters.category !== null,
    filters.places.length > 0,
    filters.rooms.length > 0,
    filled("price"),
    filled("surface"),
    filled("floor"),
    filled("year"),
    filters.source !== null,
    filters.days !== null,
    filters.externalId.trim() !== "",
  ].filter(Boolean).length;
}

/** „Șterge filtrele”: everything off; the search text and the sort order stay. */
export function clearOwnerFilters(filters: OwnerFilters): OwnerFilters {
  return { ...NO_OWNER_FILTERS, q: filters.q, sort: filters.sort };
}

/** What the server is asked for: only what is set. */
export function ownerFilterInput(filters: OwnerFilters, page: number): ListMobileOwnerListingsInput {
  const input: ListMobileOwnerListingsInput = {};
  const q = filters.q.trim();
  if (q) input.q = q.slice(0, 200);
  if (filters.transaction) input.transaction = filters.transaction;
  if (filters.category) input.category = filters.category;
  if (filters.places.length) input.places = filters.places.map((place) => place.token);
  if (filters.rooms.length) input.rooms = [...filters.rooms].sort((a, b) => a - b);
  const [priceMin, priceMax] = range(filters, "price");
  if (priceMin !== null) input.priceMin = priceMin;
  if (priceMax !== null) input.priceMax = priceMax;
  const [surfaceMin, surfaceMax] = range(filters, "surface");
  if (surfaceMin !== null) input.surfaceMin = surfaceMin;
  if (surfaceMax !== null) input.surfaceMax = surfaceMax;
  const [floorMin, floorMax] = range(filters, "floor");
  if (floorMin !== null) input.floorMin = floorMin;
  if (floorMax !== null) input.floorMax = floorMax;
  const [yearMin, yearMax] = range(filters, "year");
  if (yearMin !== null) input.yearMin = yearMin;
  if (yearMax !== null) input.yearMax = yearMax;
  if ((yearMin !== null || yearMax !== null) && !filters.yearUnknown) input.yearUnknown = false;
  if (filters.source) input.source = filters.source;
  if (filters.days !== null) input.days = filters.days;
  if (filters.sort !== "newest") input.sort = filters.sort;
  if (page > 0) input.page = page;
  const externalId = filters.externalId.trim();
  if (externalId) input.externalId = externalId.slice(0, 200);
  return input;
}

/** Two filter sets ask the server for the same list. */
export const sameOwnerFilters = (a: OwnerFilters, b: OwnerFilters) => JSON.stringify(ownerFilterInput(a, 0)) === JSON.stringify(ownerFilterInput(b, 0));

export function toggleRoom(rooms: readonly number[], room: number): number[] {
  return rooms.includes(room) ? rooms.filter((r) => r !== room) : [...rooms, room].sort((a, b) => a - b);
}

export function togglePlace(places: readonly PickedPlace[], place: Pick<OwnerPlace, "token" | "path">): PickedPlace[] {
  return places.some((p) => p.token === place.token) ? places.filter((p) => p.token !== place.token) : [...places, { token: place.token, label: place.path }];
}

/** The row „Localități și zone” in the filters: nothing chosen, the one place, or how many. */
export function placesSummary(places: readonly PickedPlace[]): string {
  if (places.length === 0) return "Toată țara";
  if (places.length === 1) return places[0]?.label ?? "";
  return `${places.length} locuri alese`;
}

/** A later page added to the list; a listing the server sends twice stays once. */
export function mergeOwnerPage<T extends { id: string }>(current: readonly T[], next: readonly T[]): T[] {
  const seen = new Set(current.map((listing) => listing.id));
  return [...current, ...next.filter((listing) => !seen.has(listing.id))];
}

const grouped = (value: number) => String(Math.round(value)).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
const SIGNS: Record<string, string> = { EUR: "€", USD: "$", RON: "lei", GBP: "£" };
const money = (value: number, currency: string) => `${grouped(value)} ${SIGNS[currency.toUpperCase()] ?? currency}`;

/** „95.000 €”, „450 € / lună”; a listing without a price says so, as on the site. */
export function ownerPrice(listing: Pick<OwnerListing, "price" | "currency" | "priceSuffix">): string {
  return listing.price === null ? "Preț nedisponibil" : `${money(listing.price, listing.currency)}${listing.priceSuffix}`;
}

const de = (count: number) => (count % 100 === 0 || count % 100 >= 20 ? "de " : "");
const roomsWord = (rooms: number) => (rooms === 1 ? "o cameră" : `${rooms} ${de(rooms)}camere`);
const surfaceWord = (surface: number) => `${String(Math.round(surface * 10) / 10).replace(".", ",")} m²`;

/** The line under the price on a card: type, rooms, surface, floor — only what the listing has. */
export function ownerFacts(listing: Pick<OwnerListing, "propertyType" | "rooms" | "surface" | "floor">): string {
  return [listing.propertyType, listing.rooms !== null && listing.rooms > 0 ? roomsWord(listing.rooms) : null, listing.surface !== null && listing.surface > 0 ? surfaceWord(listing.surface) : null, listing.floor ? `etaj ${listing.floor}` : null]
    .filter(Boolean)
    .join(" · ");
}

const MONTHS = ["ian.", "feb.", "mar.", "apr.", "mai", "iun.", "iul.", "aug.", "sept.", "oct.", "nov.", "dec."];
const dayStart = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
const shortDate = (date: Date, now: Date) => `${date.getDate()} ${MONTHS[date.getMonth()]}${date.getFullYear() === now.getFullYear() ? "" : ` ${date.getFullYear()}`}`;

/** How long the listing has been on the market: „azi”, „ieri”, „acum 3 zile”, then the date. `null` when unknown. */
export function ownerAge(firstSeenAt: string | null, now: Date): string | null {
  if (!firstSeenAt) return null;
  const seen = new Date(firstSeenAt);
  if (Number.isNaN(seen.getTime())) return null;
  const days = Math.round((dayStart(now) - dayStart(seen)) / 86_400_000);
  if (days <= 0) return "azi";
  if (days === 1) return "ieri";
  if (days <= 30) return `acum ${days} ${de(days)}zile`;
  return shortDate(seen, now);
}

/** „1.234 de anunțuri”, „un anunț”, „Niciun anunț”. */
export function ownerTotal(total: number): string {
  if (total <= 0) return "Niciun anunț";
  if (total === 1) return "Un anunț";
  return `${grouped(total)} ${de(total)}anunțuri`;
}

/** „12 noi azi”; nothing when no listing came in today. */
export function ownerNewToday(count: number): string | null {
  if (count <= 0) return null;
  return count === 1 ? "unul nou azi" : `${grouped(count)} noi azi`;
}

/** The rows of the details card, in the site's order, without the empty ones. */
export function ownerDetailRows(listing: OwnerListingDetail, now: Date): { label: string; value: string }[] {
  const age = ownerAge(listing.firstSeenAt, now);
  const added = listing.firstSeenAt ? shortDate(new Date(listing.firstSeenAt), now) : null;
  const rows: [string, string | null][] = [
    ["Tip proprietate", listing.propertyType],
    ["Camere", listing.rooms !== null ? String(listing.rooms) : null],
    ["Suprafață", listing.surface !== null ? surfaceWord(listing.surface) : null],
    ["Etaj", listing.floor],
    ["An construcție", listing.yearBuilt !== null ? String(listing.yearBuilt) : null],
    ["Preț pe m²", listing.pricePerM2 !== null ? money(listing.pricePerM2, listing.currency) : null],
    ["Tip anunț", listing.transactionLabel],
    ["Zonă", listing.place || null],
    ["Sursă", listing.sourceLabel],
    ["Adăugat", added && age && age !== added ? `${added} (${age})` : added],
  ];
  return rows.flatMap(([label, value]) => (value ? [{ label, value }] : []));
}

/** How the owner can be reached from this listing. Without a phone, the screen says so and points to the original listing. */
export type OwnerContact = { kind: "phone"; phone: string } | { kind: "missing"; message: string; canOpenOriginal: boolean };

export function ownerContact(listing: Pick<OwnerListingDetail, "phone" | "originalUrl" | "sourceLabel">): OwnerContact {
  const phone = listing.phone?.trim();
  if (phone) return { kind: "phone", phone };
  return listing.originalUrl
    ? { kind: "missing", canOpenOriginal: true, message: `Anunțul nu are telefon în Habitoo. Îl găsești în anunțul original de pe ${listing.sourceLabel}.` }
    : { kind: "missing", canOpenOriginal: false, message: "Anunțul nu are telefon în Habitoo și nici link către anunțul original." };
}

export const OWNER_COMMENT_MAX = 1000;
export const OWNER_COMMENTS_NOTE = "Comentariile sunt vizibile tuturor agenților care deschid acest anunț, din orice agenție.";

/** The comment as it will be saved, or `null` when there is nothing to send. */
export function commentToSend(text: string): string | null {
  const body = text.trim();
  return body.length > 0 && body.length <= OWNER_COMMENT_MAX ? body : null;
}

const two = (n: number) => String(n).padStart(2, "0");

/** „azi, 10:05”, „ieri, 21:10”, then the date with the hour. */
export function commentTime(iso: string, now: Date): string {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return "";
  const hour = `${two(at.getHours())}:${two(at.getMinutes())}`;
  const days = Math.round((dayStart(now) - dayStart(at)) / 86_400_000);
  if (days <= 0) return `azi, ${hour}`;
  if (days === 1) return `ieri, ${hour}`;
  return `${shortDate(at, now)}, ${hour}`;
}

export const IMPORT_QUESTION = "Ai obținut acordul proprietarului?";
export const IMPORT_NOTE = "Anunțul intră în portofoliu ca ciornă, cu tine ca agent responsabil. Nu se publică nimic.";

/** The import button: a listing the agency already imported opens its draft instead. */
export function importLabel(listing: Pick<OwnerListingDetail, "importedPropertyId">, busy: boolean): string {
  if (busy) return "Se importă…";
  return listing.importedPropertyId ? "Importat · deschide ciorna" : "Importă în portofoliu";
}

/** What the toast says after an import. */
export function importDone(result: { created: boolean; skippedPhotos: number }): string {
  if (!result.created) return "Anunțul era deja importat. Am deschis ciorna.";
  if (result.skippedPhotos === 1) return "Importat ca ciornă. O fotografie nu a putut fi copiată.";
  if (result.skippedPhotos > 1) return `Importat ca ciornă. ${result.skippedPhotos} ${de(result.skippedPhotos)}fotografii nu au putut fi copiate.`;
  return "Importat ca ciornă.";
}

/** „Mesaj de abordare · 1 credit”. */
export function approachLabel(cost: number, busy: boolean, hasDraft: boolean): string {
  if (busy) return "Se pregătește…";
  return `${hasDraft ? "Regenerează mesajul" : "Mesaj de abordare"} · ${creditsWord(cost)}`;
}
export const APPROACH_NOTE = "Ciornă AI: verifică și schimbă ce vrei. Mesajul nu pleacă singur — îl trimiți tu.";

/** Why a screen could not load, as the screens tell them apart. */
export type OwnerProblemKind = "offline" | "access" | "session" | "gone" | "preview" | "server";

/** `status` is the server's answer; `null` when no answer came at all. */
export function ownerProblemKind(status: number | null, preview = false): OwnerProblemKind {
  if (preview) return "preview";
  if (status === null) return "offline";
  if (status === 401) return "session";
  if (status === 403) return "access";
  if (status === 404) return "gone";
  return "server";
}

export interface OwnerProblem {
  kind: OwnerProblemKind;
  title: string;
  message: string;
  /** Trying again can help. */
  retry: boolean;
}

/** The words for a failed load. `serverMessage` is the sentence the CRM wrote for a refused access. */
export function ownerProblem(kind: OwnerProblemKind, what: "list" | "listing", serverMessage?: string | null): OwnerProblem {
  switch (kind) {
    case "offline":
      return { kind, title: "Fără internet", message: "Verifică conexiunea și încearcă din nou.", retry: true };
    case "access":
      return { kind, title: "Nu ai acces", message: serverMessage?.trim() || "Contul agenției nu are acces la Anunțuri particulari.", retry: false };
    case "session":
      return { kind, title: "Sesiunea a expirat", message: "Ieși din cont și intră din nou.", retry: false };
    case "gone":
      return { kind, title: "Anunțul nu mai există", message: "A fost retras sau a ieșit din lista de anunțuri.", retry: false };
    case "preview":
      return { kind, title: "Indisponibil aici", message: "Datele agenției nu sunt disponibile în această previzualizare.", retry: false };
    default:
      return {
        kind,
        title: what === "list" ? "Anunțurile nu au putut fi încărcate" : "Anunțul nu a putut fi încărcat",
        message: what === "list" ? "Încearcă din nou sau șterge filtrele." : "Încearcă din nou peste câteva momente.",
        retry: true,
      };
  }
}
