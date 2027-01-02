// Adding, editing and publishing a property: shapes, labels and the small rules its screens share. No React Native imports.
import type {
  CreateMobilePropertyInput,
  GetMobilePropertyFormOutput,
  GetMobilePropertyPortalsOutput,
  ListMobilePropertyPhotosOutput,
  PublishMobilePropertyOutput,
  SearchMobileLocalitiesOutput,
  SetMobilePropertyStatusInput,
} from "./api.gen";
import { tally } from "./home";

export type PropertyFields = CreateMobilePropertyInput;
export type PropertyForm = GetMobilePropertyFormOutput;
export type PropertyType = PropertyFields["propertyType"];
export type Currency = PropertyFields["saleCurrency"];
export type Locality = NonNullable<PropertyFields["locality"]>;
export type LocalityChoice = SearchMobileLocalitiesOutput["localities"][number];
export type PropertyPhoto = ListMobilePropertyPhotosOutput["photos"][number];
export type PropertyPortals = GetMobilePropertyPortalsOutput;
export type Portal = PropertyPortals["portals"][number];
export type PortalOutcome = PublishMobilePropertyOutput["results"][number];
/** Catalog Facebook, the agency's site and Colaborare Habitoo: the cards before the portals, drawn like them. */
export type PublishingExtra = PropertyPortals["extras"][number];
export type ExtraOutcome = PublishMobilePropertyOutput["extras"][number];
export type StatusChoice = SetMobilePropertyStatusInput["status"];

type Choice<T extends string> = { value: T; label: string };

/** The same types and names as on the site. */
export const PROPERTY_TYPES: Choice<PropertyType>[] = [
  { value: "apartment", label: "Apartament" },
  { value: "studio", label: "Garsonieră" },
  { value: "house", label: "Casă / Vilă" },
  { value: "land", label: "Teren" },
  { value: "commercial", label: "Spațiu comercial" },
  { value: "office", label: "Birou" },
  { value: "industrial", label: "Spațiu industrial" },
];

export const CURRENCIES: Choice<Currency>[] = [
  { value: "EUR", label: "EUR" },
  { value: "RON", label: "RON" },
  { value: "USD", label: "USD" },
];

/** Statuses an agent can choose on the phone. "Expirat" and "Arhivat" stay on the site. */
export const STATUS_CHOICES: Choice<StatusChoice>[] = [
  { value: "draft", label: "Ciornă" },
  { value: "active", label: "Activ" },
  { value: "reserved", label: "Rezervat" },
  { value: "negotiation", label: "În negociere" },
  { value: "sold", label: "Vândut" },
  { value: "rented", label: "Închiriat" },
];

const STATUS_NAMES: Record<string, string> = { ...Object.fromEntries(STATUS_CHOICES.map((s) => [s.value, s.label])), expired: "Expirat", archived: "Arhivat" };

export function statusName(status: string): string {
  return STATUS_NAMES[status] ?? "Alt status";
}

/** Marking a property sold or rented takes it off the portals, so the app asks first. */
export function statusWithdraws(status: StatusChoice): boolean {
  return status === "sold" || status === "rented";
}

export const FLOOR_LABELS = [
  "Demisol",
  "Parter",
  "Parter înalt",
  "Etaj 1",
  "Etaj 2",
  "Etaj 3",
  "Etaj 4",
  "Etaj 5",
  "Etaj 6",
  "Etaj 7",
  "Etaj 8",
  "Etaj 9",
  "Etaj 10+",
  "Penultimul etaj",
  "Ultimul etaj",
  "Mansardă",
] as const;

const FLOORS_WITHOUT_NUMBER = new Set<string>(["Etaj 10+", "Penultimul etaj", "Ultimul etaj", "Mansardă"]);

/** These floors have no number of their own, so the form asks for it, as the site does. */
export function floorNeedsNumber(label: string | null): boolean {
  return label !== null && FLOORS_WITHOUT_NUMBER.has(label);
}

export const LAND_TYPES = ["Construibil", "Agricol", "Pădure", "Livadă", "Fâneață", "Pășune", "Iaz"] as const;

/** Saved value and the name shown, as on the site. */
export const STREET_SURFACES: Choice<string>[] = [
  { value: "Asfaltate", label: "Asfaltată" },
  { value: "Betonate", label: "Betonată" },
  { value: "Pietruite", label: "Pietruită" },
  { value: "Neamenajate", label: "Neamenajată" },
];

export function emptyFields(): PropertyFields {
  return {
    title: "",
    propertyType: "apartment",
    forSale: true,
    forRent: false,
    salePrice: null,
    saleCurrency: "EUR",
    rentPrice: null,
    rentCurrency: "EUR",
    pricePlusVat: false,
    rooms: null,
    bathrooms: null,
    usableSurface: null,
    landSurface: null,
    floorLabel: null,
    floor: null,
    buildingFloors: null,
    buildYear: null,
    locality: null,
    district: "",
    address: "",
    description: "",
    internalNotes: "",
    ownerContactId: null,
    commission: "",
    landType: null,
    streetFrontage: null,
    streetSurface: null,
  };
}

const isType = (value: string): value is PropertyType => PROPERTY_TYPES.some((t) => t.value === value);
const isCurrency = (value: string): value is Currency => CURRENCIES.some((c) => c.value === value);

/** The saved values as the form edits them. A type or currency this version does not know falls back to the first choice. */
export function fieldsFromForm(form: PropertyForm): PropertyFields {
  const { id: _id, status: _status, reference: _reference, ownerName: _ownerName, missing: _missing, ...rest } = form;
  return {
    ...rest,
    propertyType: isType(form.propertyType) ? form.propertyType : "apartment",
    saleCurrency: isCurrency(form.saleCurrency) ? form.saleCurrency : "EUR",
    rentCurrency: isCurrency(form.rentCurrency) ? form.rentCurrency : "EUR",
  };
}

/** MA2: beside which price the „+ TVA” button stands, by the site's rule (`plusVatPlacement`): the rent only for a rent-only offer. */
export function plusVatPlacement(fields: Pick<PropertyFields, "forSale" | "forRent">): "sale" | "rent" {
  return fields.forRent && !fields.forSale ? "rent" : "sale";
}
export const PLUS_VAT_ON = "La preț se adaugă TVA";
export const PLUS_VAT_OFF = "Prețul afișat este cel final";

/** "85 000", "85.000", "72,5" or "72.5 mp" → the number; null when there is none. */
export function parseNumber(text: string): number | null {
  let raw = text.replace(/[^\d.,-]/g, "");
  if (!raw || !/\d/.test(raw)) return null;
  // A dot or comma followed by exactly three digits groups thousands; the last other separator is the decimal point.
  raw = raw.replace(/[.,](?=\d{3}(?:[.,]|$))/g, "");
  const value = Number(raw.replace(",", "."));
  return Number.isFinite(value) ? value : null;
}

export function numberText(value: number | null): string {
  return value === null ? "" : String(value).replace(".", ",");
}

export type FieldProblems = Partial<Record<"title" | "transaction" | "salePrice" | "rentPrice" | "landType" | "streetFrontage" | "streetSurface" | "floor", string>>;

/** What stops a save, said beside the field. The same rules as the site's form; the server checks them again. */
export function fieldProblems(fields: PropertyFields): FieldProblems {
  const problems: FieldProblems = {};
  if (!fields.title.trim()) problems.title = "Scrie un titlu ca să poți salva proprietatea.";
  if (!fields.forSale && !fields.forRent) problems.transaction = "Alege tipul tranzacției: de vânzare, de închiriere sau ambele.";
  if (fields.salePrice !== null && fields.salePrice <= 0) problems.salePrice = "Prețul trebuie să fie mai mare decât zero.";
  if (fields.rentPrice !== null && fields.rentPrice <= 0) problems.rentPrice = "Prețul trebuie să fie mai mare decât zero.";
  if (fields.propertyType === "land") {
    if (!fields.landType) problems.landType = "Alege tipul terenului.";
    if (fields.streetFrontage === null || fields.streetFrontage < 0) problems.streetFrontage = "Completează frontul stradal, în metri.";
    if (!fields.streetSurface) problems.streetSurface = "Alege amenajarea străzii.";
  }
  if (floorNeedsNumber(fields.floorLabel) && fields.floor === null) problems.floor = "Scrie numărul etajului.";
  return problems;
}

/** What goes to the CRM: text trimmed, and no price for a transaction that is not ticked. */
export function cleanFields(fields: PropertyFields): PropertyFields {
  return {
    ...fields,
    title: fields.title.trim(),
    district: fields.district.trim(),
    address: fields.address.trim(),
    description: fields.description.trim(),
    internalNotes: fields.internalNotes.trim(),
    commission: fields.commission.trim(),
    salePrice: fields.forSale ? fields.salePrice : null,
    rentPrice: fields.forRent ? fields.rentPrice : null,
  };
}

const PORTAL_STATES: Record<string, string> = {
  coming_soon: "Inactiv",
  not_configured: "Neconfigurat",
  not_selected: "Nepublicat",
  selected: "Selectat",
  syncing: "Se sincronizează",
  needs_packet: "Necesită pachet OLX",
  published: "Publicat",
  in_feed: "Publicat",
  error: "Refuzat",
  expired: "Expirat",
  withdrawn: "Nepublicat",
};

/** The same words as on the site's Publicare tab; a state this version does not know reads "Altă stare". */
export function portalStateLabel(state: Portal["state"]): string {
  return PORTAL_STATES[state] ?? "Altă stare";
}

export function portalTone(state: Portal["state"]): "good" | "waiting" | "bad" | "quiet" {
  if (state === "published" || state === "in_feed") return "good";
  if (state === "error") return "bad";
  if (state === "selected" || state === "syncing" || state === "needs_packet" || state === "expired") return "waiting";
  return "quiet";
}

/**
 * Why a portal's tick cannot be changed now; null when it can. The server decides, with the site's rules (no free
 * slots, an operation in progress, missing contact details, a scheduled publication, missing fields). An older server
 * sends no answer, and then the rules this app shipped with apply: a ticked portal can always be unticked.
 */
export function portalLock(portal: Portal): string | null {
  const served: unknown = (portal as { lock?: unknown }).lock;
  if (typeof served === "string") return served.trim() || null;
  if (served === null) return null;
  if (portal.scheduled) return "Publicarea e programată pe site.";
  if (portal.selected) return null;
  if (!portal.configured) return "Portalul nu este conectat. Conectează-l din Setări, pe site.";
  if (portal.missing.length > 0) return `Lipsesc: ${portal.missing.join(", ")}.`;
  return null;
}

/** The tick the card shows: a portal whose tick cannot be changed keeps its saved one, whatever was tapped before. */
export function portalTicked(portal: Portal, changed: Readonly<Record<string, boolean>>): boolean {
  return portalLock(portal) === null ? (changed[portal.id] ?? portal.selected) : portal.selected;
}

const SERVED_TONES = { published: "good", pending: "waiting", error: "bad", inactive: "quiet" } as const;

/** The state's words and colour, as on the site's card (e.g. "În moderare OLX"); an older server sends only the state. */
export function portalStateView(portal: Portal): { label: string; tone: "good" | "waiting" | "bad" | "quiet" } {
  const served = portal as { stateLabel?: unknown; stateTone?: unknown };
  const label = typeof served.stateLabel === "string" && served.stateLabel.trim() ? served.stateLabel : portalStateLabel(portal.state);
  const tone = typeof served.stateTone === "string" && served.stateTone in SERVED_TONES ? SERVED_TONES[served.stateTone as keyof typeof SERVED_TONES] : portalTone(portal.state);
  return { label, tone };
}

/** "X din Y sloturi", on the portals where the agent has slots; nothing on an older server. */
export function portalSlots(portal: Portal): string | null {
  const served: unknown = (portal as { slots?: unknown }).slots;
  return typeof served === "string" && served.trim() ? served : null;
}

/** The cards before the portals; none on an older server, which sends no list. */
export function publishingExtras(data: PropertyPortals | null): PublishingExtra[] {
  const served: unknown = (data as { extras?: unknown } | null)?.extras;
  return Array.isArray(served) ? (served as PublishingExtra[]) : [];
}

/** The ticks of those cards that the agent changed: only these are sent, so an untouched card is never written. */
export function extraChecks(extras: readonly PublishingExtra[], changed: Readonly<Record<string, boolean>>): { id: string; enabled: boolean }[] {
  return extras.filter((extra) => portalTicked(extra, changed) !== extra.selected).map((extra) => ({ id: extra.id, enabled: portalTicked(extra, changed) }));
}

/** Under the title: on how many portals and cards the listing shows now, as on the site. */
export function portalActiveLine(portals: readonly Portal[], extras: readonly PublishingExtra[] = []): string {
  const active = portals.filter((portal) => portalStateView(portal).tone === "good").length + extras.filter((extra) => extra.selected).length;
  return `Publicat pe ${active} din ${tally(portals.length + extras.length, "portal", "portaluri")}`;
}

/** How many changes "Publică" applies, counted as on the site: every ticked portal, every portal tick that changed and every changed card. */
export function portalPending(portals: readonly Portal[], changed: Readonly<Record<string, boolean>>, extras: readonly PublishingExtra[] = []): number {
  return portals.filter((portal) => !portal.scheduled && (portalTicked(portal, changed) || portal.selected)).length + extraChecks(extras, changed).length;
}

export function portalPendingLine(count: number): string | null {
  return count > 0 ? `${tally(count, "modificare", "modificări")} de aplicat` : null;
}

/** The portal's logo addresses; none when it has no logo or an older server sends no list, and then the initials show. */
export function portalLogos(portal: Portal): string[] {
  const logos: unknown = (portal as { logos?: unknown }).logos;
  return Array.isArray(logos) ? logos.filter((url): url is string => typeof url === "string" && url.trim().length > 0) : [];
}

/** What stands in for a missing logo: the first two letters of the name, as on the site. */
export function portalInitials(name: string): string {
  return name.trim().slice(0, 2).toUpperCase();
}

/** The ticks after a tap on a portal's card; null when the portal cannot be ticked now, so nothing changes. */
export function portalToggle(portal: Portal, changed: Readonly<Record<string, boolean>>): Record<string, boolean> | null {
  if (portalLock(portal) !== null) return null;
  return { ...changed, [portal.id]: !portalTicked(portal, changed) };
}

/** What a screen reader says for a portal's card, before the tick's own "checked" state. */
export function portalAnnouncement(portal: Portal, ticked: boolean): string {
  return [portal.name, portalStateView(portal).label, ticked ? "bifat" : "nebifat", portalSlots(portal), portalLock(portal)].filter(Boolean).join(", ");
}

const GRID = { margin: 20, gap: 12, card: 128, most: 4, widest: 960 } as const;

/**
 * The portal grid: two columns on a phone, up to four on a tablet, and one when the text size chosen in the phone's
 * settings no longer fits two. `content` is the grid's width with its margins, `card` each card's width.
 */
export function portalGrid(windowWidth: number, fontScale: number): { columns: number; card: number; content: number; gap: number; margin: number } {
  const content = Math.min(windowWidth, GRID.widest);
  const inner = Math.max(0, content - GRID.margin * 2);
  const least = GRID.card * Math.max(1, fontScale || 1);
  const columns = Math.min(GRID.most, Math.max(1, Math.floor((inner + GRID.gap) / (least + GRID.gap))));
  return { columns, card: Math.floor((inner - GRID.gap * (columns - 1)) / columns), content, gap: GRID.gap, margin: GRID.margin };
}

/** The ticks as the agent left them: what they changed over what is saved. */
export function portalChecks(portals: readonly Portal[], changed: Readonly<Record<string, boolean>>): { portalId: string; enabled: boolean }[] {
  return portals.filter((p) => !p.scheduled).map((p) => ({ portalId: p.id, enabled: portalTicked(p, changed) }));
}

/** One line after "Publică": what went to the queue and what was refused. */
export function publishSummary(results: readonly PortalOutcome[], extras: readonly ExtraOutcome[] = []): { message: string; refused: string[]; notes: string[] } {
  const queued = results.filter((r) => r.queued).length;
  const saved = extras.filter((extra) => extra.saved).length;
  // What was not saved on the cards comes first, then what the portals refused.
  const refused = [...new Set([...extras.filter((extra) => !extra.saved).map((extra) => extra.message), ...results.filter((r) => !r.queued && r.message).map((r) => r.message as string)])];
  // An accepted portal can carry a note (BF2: the withdrawal starts once the running publication ends).
  const notes = [...new Set(results.filter((r) => r.queued && r.message).map((r) => r.message as string))];
  const sent = queued === 0 ? null : queued === 1 ? "Un portal primește anunțul în fundal" : `${queued} portaluri primesc anunțul în fundal`;
  const kept = saved === 0 ? null : saved === 1 ? "o modificare salvată" : `${saved} modificări salvate`;
  const message = sent && kept ? `${sent}; ${kept}` : (sent ?? (kept ? `${kept.charAt(0).toUpperCase()}${kept.slice(1)}` : refused.length > 0 ? (extras.length > 0 ? "Nimic nu a fost salvat" : "Nimic nu a plecat spre portaluri") : "Nimic de trimis"));
  return { message, refused, notes };
}

/** The longest side the site keeps for uploaded photographs. */
const MAX_SIDE = 1920;

/** The size a photograph is sent at: the longest side at most 1920, never enlarged. */
export function sendSize(width: number, height: number): { width: number; height: number } {
  const longest = Math.max(width, height);
  if (longest <= MAX_SIDE || longest === 0) return { width, height };
  const scale = MAX_SIDE / longest;
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
}
