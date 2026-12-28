// Fila „Argus” din Anunțuri particulari, pe telefon: filtrele, textele și regulile ecranelor. Fără rețea și fără
// React. Anunțurile vin live de la Argus prin server și nu se păstrează; telefonul proprietarului se cere doar la apăsare.
import { creditsWord } from "./ai";
import type { GetMobileArgusListingOutput, GetMobileArgusStatusOutput, ListMobileArgusPlacesOutput, ListMobileArgusPropertyTypesOutput, SearchMobileArgusListingsInput, SearchMobileArgusListingsOutput } from "./api.gen";
import { type OwnerProblem, typedNumber } from "./owner-listings";
import { PROBLEM_TEXTS, problemKind, serverSentence } from "./problems";

export type ArgusStatus = GetMobileArgusStatusOutput;
export type ArgusListing = SearchMobileArgusListingsOutput["listings"][number];
export type ArgusPage = SearchMobileArgusListingsOutput;
export type ArgusDetail = GetMobileArgusListingOutput;
export type ArgusPlace = ListMobileArgusPlacesOutput["places"][number];
export type ArgusPropertyType = ListMobileArgusPropertyTypesOutput["types"][number];
export type ArgusPlaceKind = "counties" | "cities" | "areas";

/** The two lists of Anunțuri particulari, named as on the site. */
export type OwnerTab = "map" | "argus";
export const OWNER_TABS: { value: OwnerTab; label: string }[] = [
  { value: "map", label: "MAP Habitoo" },
  { value: "argus", label: "Argus" },
];

/** What the agent has chosen in the Argus filters. Number fields keep the text as typed. */
export interface ArgusFilters {
  transaction: "sale" | "rent" | null;
  county: ArgusPlace | null;
  city: ArgusPlace | null;
  areas: ArgusPlace[];
  propertyType: ArgusPropertyType | null;
  rooms: number[];
  priceMin: string;
  priceMax: string;
  surfaceMin: string;
  surfaceMax: string;
  /** As on the site: only owners' listings unless „Toți” is chosen. */
  listedBy: "owner" | "all";
}

export const NO_ARGUS_FILTERS: ArgusFilters = { transaction: null, county: null, city: null, areas: [], propertyType: null, rooms: [], priceMin: "", priceMax: "", surfaceMin: "", surfaceMax: "", listedBy: "owner" };

export const ARGUS_TRANSACTIONS = [
  { value: "sale" as const, label: "Vânzare" },
  { value: "rent" as const, label: "Închiriere" },
];
export const ARGUS_LISTED_BY = [
  { value: "owner" as const, label: "Proprietar" },
  { value: "all" as const, label: "Toți" },
];

const RANGES = { price: "Prețul", surface: "Suprafața" } as const;
type RangeKey = keyof typeof RANGES;
const range = (filters: ArgusFilters, key: RangeKey): [number | null, number | null] => [typedNumber(filters[`${key}Min`]), typedNumber(filters[`${key}Max`])];

/** What stops the filters from being applied; `null` when they can be. */
export function argusFilterProblem(filters: ArgusFilters): string | null {
  for (const key of Object.keys(RANGES) as RangeKey[]) {
    const [low, high] = range(filters, key);
    for (const [typed, value] of [[filters[`${key}Min`], low], [filters[`${key}Max`], high]] as const) {
      if (typed.trim() !== "" && value === null) return `${RANGES[key]} trebuie scris cu cifre.`;
      if (value !== null && value < 0) return `${RANGES[key]} nu poate fi sub zero.`;
    }
    if (low !== null && high !== null && low > high) return `${RANGES[key]}: „de la” e mai mare decât „până la”.`;
  }
  return null;
}

/** How many filters are on. „Proprietar” is where the list starts, so only „Toți” counts. */
export function activeArgusFilters(filters: ArgusFilters): number {
  return [
    filters.transaction !== null,
    filters.county !== null,
    filters.propertyType !== null,
    filters.rooms.length > 0,
    range(filters, "price").some((v) => v !== null),
    range(filters, "surface").some((v) => v !== null),
    filters.listedBy === "all",
  ].filter(Boolean).length;
}

/** Choosing a county forgets the town and the areas under the old one; choosing a town forgets the areas. */
export function withArgusCounty(filters: ArgusFilters, county: ArgusPlace | null): ArgusFilters {
  return county?.id === filters.county?.id ? filters : { ...filters, county, city: null, areas: [] };
}
export function withArgusCity(filters: ArgusFilters, city: ArgusPlace | null): ArgusFilters {
  return city?.id === filters.city?.id ? filters : { ...filters, city, areas: [] };
}
export function toggleArgusArea(areas: readonly ArgusPlace[], area: ArgusPlace): ArgusPlace[] {
  return areas.some((a) => a.id === area.id) ? areas.filter((a) => a.id !== area.id) : [...areas, area];
}

/** What the server is asked for: only what is set. Pages start at 1, as at Argus. */
export function argusSearchInput(filters: ArgusFilters, page: number): SearchMobileArgusListingsInput {
  const input: SearchMobileArgusListingsInput = {};
  if (page > 1) input.page = page;
  if (filters.transaction) input.transaction = filters.transaction;
  if (filters.propertyType) input.propertyType = filters.propertyType.id;
  if (filters.rooms.length) input.rooms = [...filters.rooms].sort((a, b) => a - b);
  const [priceMin, priceMax] = range(filters, "price");
  if (priceMin !== null) input.priceMin = priceMin;
  if (priceMax !== null) input.priceMax = priceMax;
  const [surfaceMin, surfaceMax] = range(filters, "surface");
  if (surfaceMin !== null) input.surfaceMin = surfaceMin;
  if (surfaceMax !== null) input.surfaceMax = surfaceMax;
  if (filters.county) input.countyId = filters.county.id;
  if (filters.city) input.cityId = filters.city.id;
  if (filters.areas.length) input.areaIds = filters.areas.map((a) => a.id);
  if (filters.listedBy === "all") input.listedBy = "all";
  return input;
}

/** The same question asked again within five minutes is answered from memory, as on the site, to spare the Argus quota. */
export const ARGUS_CACHE_MS = 5 * 60_000;
export function freshAnswer<T>(cache: Map<string, { at: number; value: T }>, key: string, now: number): T | undefined {
  const kept = cache.get(key);
  if (!kept) return undefined;
  if (now - kept.at >= ARGUS_CACHE_MS) {
    cache.delete(key);
    return undefined;
  }
  return kept.value;
}

const grouped = (value: number) => String(Math.round(value)).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
const de = (count: number) => (count % 100 === 0 || count % 100 >= 20 ? "de " : "");

/** „82.000 €”; a listing without a price says so, as on the site. */
export function argusPrice(listing: Pick<ArgusListing, "price">): string {
  return listing.price === null ? "Preț nespecificat" : `${grouped(listing.price)} €`;
}

/** The line under the title: type, rooms, surface, floor — only what the listing has. */
export function argusFacts(listing: Pick<ArgusListing, "propertyTypeLabel" | "rooms" | "surface" | "floor">): string {
  return [
    listing.propertyTypeLabel,
    listing.rooms !== null && listing.rooms > 0 ? (listing.rooms === 1 ? "o cameră" : `${listing.rooms} ${de(listing.rooms)}camere`) : null,
    listing.surface !== null && listing.surface > 0 ? `${String(Math.round(listing.surface * 10) / 10).replace(".", ",")} m²` : null,
    listing.floor ? `etaj ${listing.floor}` : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

/** „adăugat 20.12.2026”, from the day Argus gives. */
export function argusAdded(date: string | null): string | null {
  const found = date ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(date) : null;
  return found ? `adăugat ${found[3]}.${found[2]}.${found[1]}` : null;
}

/** „1.234 de rezultate”, „Un rezultat”, „Niciun rezultat”. */
export function argusTotal(total: number): string {
  if (total <= 0) return "Niciun rezultat";
  if (total === 1) return "Un rezultat";
  return `${grouped(total)} ${de(total)}rezultate`;
}
export const ARGUS_LIVE_NOTE = "Rezultate live de la Argus — nu se salvează în Habitoo.";

/** The row „Județ, localitate, zone” in the filters. */
export function argusPlaceSummary(filters: Pick<ArgusFilters, "county" | "city" | "areas">): string {
  if (!filters.county) return "Toată țara";
  const areas = filters.areas.length === 0 ? null : filters.areas.length === 1 ? (filters.areas[0]?.name ?? null) : `${filters.areas.length} ${de(filters.areas.length)}zone`;
  return [areas, filters.city?.name, filters.county.name].filter(Boolean).join(", ");
}

/** What the Argus tab says when the agency has no connection: what must be done, and by whom. */
export function argusNotConnected(status: Pick<ArgusStatus, "canConnect">): { title: string; message: string } {
  return {
    title: "Argus nu este conectat pentru agenția ta",
    message: status.canConnect
      ? "Conectarea se face de pe site, de către tine, ca administrator al agenției: Setări → Integrări → Argus. După aceea, anunțurile apar aici."
      : "Conectarea o face administratorul agenției, de pe site: Setări → Integrări → Argus. Cere-i să o facă, apoi anunțurile apar aici.",
  };
}

/** The owner's phone on an Argus listing: asked for only when the agent taps. */
export type ArgusContactState = { step: "idle" } | { step: "loading" } | { step: "failed"; message: string } | { step: "done"; phones: string[] };

export function argusContactView(state: ArgusContactState, hasOriginal: boolean): { button: string | null; note: string | null; phones: string[] } {
  switch (state.step) {
    case "idle":
      return { button: "Arată telefon", note: "Telefonul se cere de la Argus doar când apeși.", phones: [] };
    case "loading":
      return { button: "Se încarcă…", note: null, phones: [] };
    case "failed":
      return { button: "Încearcă din nou", note: state.message, phones: [] };
    default:
      return state.phones.length > 0
        ? { button: null, note: null, phones: state.phones }
        : { button: null, note: hasOriginal ? "Anunțul nu are un telefon disponibil. Îl găsești în anunțul original." : "Anunțul nu are un telefon disponibil.", phones: [] };
  }
}

/** „Mesaj de abordare · 1 credit”. */
export function argusApproachLabel(cost: number, busy: boolean, hasDraft: boolean): string {
  if (busy) return "Se pregătește…";
  return `${hasDraft ? "Regenerează mesajul" : "Mesaj de abordare"} · ${creditsWord(cost)}`;
}

/** Why an Argus screen has nothing to show: Argus's own sentence when the server passed one on, else the situation. */
export function argusProblem(error: unknown, what: "list" | "listing"): OwnerProblem {
  const kind = problemKind(error);
  const sentence = serverSentence(error);
  switch (kind) {
    case "preview":
      return { kind: "preview", title: "Indisponibil aici", message: PROBLEM_TEXTS.preview, retry: false };
    case "offline":
      return { kind: "offline", title: "Fără internet", message: "Verifică conexiunea și încearcă din nou.", retry: true };
    case "session":
      return { kind: "session", title: "Sesiunea a expirat", message: "Ieși din cont și intră din nou.", retry: false };
    case "access":
      return { kind: "access", title: "Nu ai acces", message: sentence ?? "Contul agenției nu are acces la Anunțuri particulari.", retry: false };
    case "missing":
      if (what === "listing") return { kind: "gone", title: "Anunțul nu mai este disponibil", message: sentence ?? "A fost retras de la sursă sau a ieșit din Argus.", retry: false };
      break;
    case "busy":
      return { kind: "server", title: "Limita Argus a fost atinsă", message: sentence ?? "Așteaptă puțin și încearcă din nou.", retry: true };
    case "conflict":
      return { kind: "server", title: "Argus nu poate fi folosit acum", message: sentence ?? "Conexiunea Argus a agenției trebuie verificată pe site, în Setări → Integrări → Argus.", retry: true };
    default:
      break;
  }
  return {
    kind: "server",
    title: what === "list" ? "Anunțurile Argus nu au putut fi încărcate" : "Anunțul nu a putut fi încărcat",
    message: sentence ?? "Încearcă din nou peste câteva momente.",
    retry: true,
  };
}
