// Contacts and requests: names, labels and the small rules their screens share. No React Native imports.
import type {
  GetMobileContactOutput,
  GetMobileRequestOutput,
  ListMobileContactsOutput,
  ListMobileRequestsOutput,
  UpdateMobileContactInput,
  UpdateMobileRequestInput,
} from "./api.gen";

export type Contact = ListMobileContactsOutput["contacts"][number];
export type ContactDetail = GetMobileContactOutput;
export type ClientRequest = ListMobileRequestsOutput["requests"][number];
export type RequestDetail = GetMobileRequestOutput;
export type ContactFields = Omit<UpdateMobileContactInput, "id">;
export type RequestFields = Omit<UpdateMobileRequestInput, "id">;
export type ContactType = NonNullable<ContactFields["type"]>;
export type ConsentMethod = NonNullable<ContactFields["consentMethod"]>;
export type RequestKind = NonNullable<RequestFields["kind"]>;
export type RequestStatus = NonNullable<RequestFields["status"]>;
export type RequestPriority = NonNullable<RequestFields["priority"]>;

type Choice<T extends string> = { value: T; label: string };

export const CONTACT_TYPES: Choice<ContactType>[] = [
  { value: "buyer", label: "Cumpărător" },
  { value: "tenant", label: "Chiriaș" },
  { value: "owner", label: "Proprietar" },
  { value: "investor", label: "Investitor" },
  { value: "agent", label: "Agent" },
  { value: "partner", label: "Partener" },
  { value: "developer", label: "Dezvoltator" },
  { value: "company", label: "Companie" },
];

export const CONSENT_METHODS: Choice<ConsentMethod>[] = [
  { value: "verbal", label: "Verbal" },
  { value: "scris", label: "Scris" },
  { value: "email", label: "Email" },
  { value: "formular pe site", label: "Formular pe site" },
];

/** The exact wording the CRM uses for the consent tick. */
export const CONSENT_LABEL = "Clientul și-a dat acordul pentru prelucrarea datelor și pentru a primi oferte";

export const CONTACT_SOURCES = ["Storia", "Imobiliare.ro", "OLX", "Anunțuri particulari (MAP)", "Site-ul agenției", "Recomandare", "Telefon", "Vizită la birou", "Colaborare"];

export const REQUEST_KINDS: Choice<RequestKind>[] = [
  { value: "buy", label: "Cumpărare" },
  { value: "rent", label: "Închiriere" },
  { value: "invest", label: "Investiție" },
];

export const PROPERTY_TYPES: Choice<string>[] = [
  { value: "apartment", label: "Apartament" },
  { value: "studio", label: "Garsonieră" },
  { value: "house", label: "Casă / Vilă" },
  { value: "land", label: "Teren" },
  { value: "commercial", label: "Spațiu comercial" },
  { value: "office", label: "Birou" },
  { value: "industrial", label: "Industrial" },
];

export const REQUEST_STATUSES: Choice<RequestStatus>[] = [
  { value: "new", label: "Nouă" },
  { value: "active", label: "Activă" },
  { value: "working", label: "În lucru" },
  { value: "paused", label: "Pauză" },
  { value: "solved", label: "Rezolvată" },
  { value: "lost", label: "Pierdută" },
];

export const REQUEST_PRIORITIES: Choice<RequestPriority>[] = [
  { value: "low", label: "Scăzută" },
  { value: "medium", label: "Medie" },
  { value: "high", label: "Ridicată" },
];

const label = (choices: Choice<string>[], value: string | null | undefined, fallback: string) =>
  choices.find((choice) => choice.value === value)?.label ?? fallback;

export const contactTypeLabel = (type: string) => label(CONTACT_TYPES, type, "Alt tip");
export const requestKindLabel = (kind: string) => label(REQUEST_KINDS, kind, "Cerere");
export const propertyTypeLabel = (type: string | null) => (type ? label(PROPERTY_TYPES, type, type) : null);
/** A status or priority the CRM stores as free text keeps its own word. */
export const requestStatusLabel = (status: string) => label(REQUEST_STATUSES, status, status);
export const requestPriorityLabel = (priority: string) => label(REQUEST_PRIORITIES, priority, priority === "normal" ? "Normală" : priority);

/** "90.000", "90 000 €" or "90000" → 90000; nothing typed → null. */
export function parseAmount(text: string): number | null {
  const digits = text.replace(/\D/g, "");
  return digits ? Number(digits) : null;
}

const SIGNS: Record<string, string> = { EUR: "€", USD: "$", RON: "lei" };
const grouped = (amount: number) => String(Math.round(amount)).replace(/\B(?=(\d{3})+(?!\d))/g, ".");

/** "până la 90.000 €", "de la 50.000 €", "50.000 – 90.000 €"; null without a budget. */
export function budgetLabel(min: number | null, max: number | null, currency: string): string | null {
  const sign = SIGNS[currency.toUpperCase()] ?? currency;
  if (min !== null && max !== null) return min === max ? `${grouped(max)} ${sign}` : `${grouped(min)} – ${grouped(max)} ${sign}`;
  if (max !== null) return `până la ${grouped(max)} ${sign}`;
  if (min !== null) return `de la ${grouped(min)} ${sign}`;
  return null;
}

const rooms = (count: number) => (count === 1 ? "o cameră" : `${count} camere`);

/** "2–3 camere", "cel puțin 2 camere", "cel mult 3 camere"; null without a room count. */
export function roomsRange(min: number | null, max: number | null): string | null {
  if (min !== null && max !== null) return min === max ? rooms(min) : `${min}–${max} camere`;
  if (min !== null) return `cel puțin ${rooms(min)}`;
  if (max !== null) return `cel mult ${rooms(max)}`;
  return null;
}

/** What a request row says under its title: the budget first, then where. */
export function requestLine(request: Pick<ClientRequest, "budgetMin" | "budgetMax" | "currency" | "areas" | "cities">): string {
  const where = [...request.areas, ...request.cities].slice(0, 2).join(", ");
  return [budgetLabel(request.budgetMin, request.budgetMax, request.currency), where].filter(Boolean).join(", ");
}

/** "Titan, Dristor" → ["Titan", "Dristor"]. */
export function splitList(text: string): string[] {
  return text
    .split(/[,;\n]/)
    .map((part) => part.trim())
    .filter(Boolean);
}
