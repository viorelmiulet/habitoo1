// lovable-skill: expo-backend-api@14. Generated from src/routes/api/public/ by `bun run gen:api`; do not edit.
import { api, setTokenProvider } from "./lovable-api";
import { getAccessToken } from "./api-auth";

export { ApiError } from "./lovable-api";

setTokenProvider(getAccessToken);

// An enum value in a response that this build was not generated with reaches screens as this literal.
export const UNKNOWN_ENUM_VALUE = "__unknown__";

interface EnumShape {
  enum?: unknown[];
  props?: Record<string, EnumShape>;
  items?: EnumShape;
  anyOf?: Record<string, EnumShape>;
}

function _knownEnums(value: unknown, shape: EnumShape): unknown {
  if (shape.enum) return shape.enum.includes(value) ? value : UNKNOWN_ENUM_VALUE;
  if (shape.anyOf) {
    const branch = shape.anyOf[value === null ? "null" : Array.isArray(value) ? "array" : typeof value];
    return branch ? _knownEnums(value, branch) : value;
  }
  if (Array.isArray(value)) {
    const items = shape.items;
    return items ? value.map((item) => _knownEnums(item, items)) : value;
  }
  if (value !== null && typeof value === "object" && shape.props) {
    const record = value as Record<string, unknown>;
    for (const [key, prop] of Object.entries(shape.props)) {
      if (Object.prototype.hasOwnProperty.call(record, key)) record[key] = _knownEnums(record[key], prop);
    }
  }
  return value;
}

export interface AddMobileLeadNoteInput {
  id: string;
  text: string;
}
export interface AddMobileLeadNoteOutput {
  id: string;
  text: string;
  at: string;
}
/** Adaugă o notiță la un lead pe care agentul îl vede. */
export function addMobileLeadNote(input: AddMobileLeadNoteInput): Promise<AddMobileLeadNoteOutput> {
  const { id, ...rest } = input;
  return api.post<AddMobileLeadNoteOutput>(`/api/public/mobile/leads/${encodeURIComponent(String(id))}/notes`, rest);
}

export interface CreateMobileContactInput {
  firstName: string;
  lastName?: string;
  type?: "owner" | "buyer" | "tenant" | "investor" | "agent" | "partner" | "developer" | "company";
  phone?: string;
  email?: string;
  company?: string;
  source?: string;
  notes?: string;
  consent?: boolean;
  consentMethod?: "verbal" | "scris" | "email" | "formular pe site";
}
export interface CreateMobileContactOutput {
  id: string;
  name: string;
  type: "owner" | "buyer" | "tenant" | "investor" | "agent" | "partner" | "developer" | "company" | "__unknown__";
  phone: string | null;
  email: string | null;
  company: string | null;
  consent: boolean;
  firstName: string;
  lastName: string;
  source: string | null;
  notes: string;
  consentMethod: string | null;
  consentAt: string | null;
  createdAt: string;
  requests: {
    id: string;
    title: string;
    kind: "buy" | "rent" | "invest" | "__unknown__";
    propertyType: string | null;
    budgetMin: number | null;
    budgetMax: number | null;
    currency: string;
    cities: string[];
    areas: string[];
    roomsMin: number | null;
    roomsMax: number | null;
    status: string;
    priority: string;
    contact: {
      id: string;
      name: string;
      phone: string | null;
    } | null;
    createdAt: string;
  }[];
}
/** Adaugă un contact asignat agentului care îl creează. */
export function createMobileContact(input: CreateMobileContactInput): Promise<CreateMobileContactOutput> {
  return api.post<CreateMobileContactOutput>(`/api/public/mobile/contacts`, input).then((data) => _knownEnums(data, {"props":{"type":{"enum":["owner","buyer","tenant","investor","agent","partner","developer","company"]},"requests":{"items":{"props":{"kind":{"enum":["buy","rent","invest"]}}}}}}) as CreateMobileContactOutput);
}

export interface CreateMobileLeadInput {
  name: string;
  phone?: string;
  wants?: string;
}
export interface CreateMobileLeadOutput {
  id: string;
  name: string;
  phone: string | null;
  wants: string;
  source: string;
  stage:
    | "new"
    | "contacted"
    | "qualified"
    | "viewing"
    | "offer"
    | "negotiation"
    | "transaction"
    | "won"
    | "lost"
    | "__unknown__";
  createdAt: string;
  propertyId: string | null;
}
/** Adaugă un lead asignat agentului care îl creează. */
export function createMobileLead(input: CreateMobileLeadInput): Promise<CreateMobileLeadOutput> {
  return api.post<CreateMobileLeadOutput>(`/api/public/mobile/leads`, input).then((data) => _knownEnums(data, {"props":{"stage":{"enum":["new","contacted","qualified","viewing","offer","negotiation","transaction","won","lost"]}}}) as CreateMobileLeadOutput);
}

export interface CreateMobileRequestInput {
  title?: string;
  kind: "buy" | "rent" | "invest";
  contactId?: string | null;
  propertyType?: string | null;
  budgetMin?: number | null;
  budgetMax?: number | null;
  currency?: "EUR" | "RON" | "USD";
  /**
   * @maxItems 20
   */
  cities?: string[];
  /**
   * @maxItems 40
   */
  areas?: string[];
  roomsMin?: number | null;
  roomsMax?: number | null;
  surfaceMin?: number | null;
  furnished?: boolean;
  wantsParking?: boolean;
  wantsBalcony?: boolean;
  priority?: "low" | "medium" | "high";
  status?: "new" | "active" | "working" | "paused" | "solved" | "lost";
  notes?: string;
}
export interface CreateMobileRequestOutput {
  id: string;
  title: string;
  kind: "buy" | "rent" | "invest" | "__unknown__";
  propertyType: string | null;
  budgetMin: number | null;
  budgetMax: number | null;
  currency: string;
  cities: string[];
  areas: string[];
  roomsMin: number | null;
  roomsMax: number | null;
  status: string;
  priority: string;
  contact: {
    id: string;
    name: string;
    phone: string | null;
  } | null;
  createdAt: string;
  surfaceMin: number | null;
  floorPreference: string | null;
  furnished: boolean;
  wantsParking: boolean;
  wantsBalcony: boolean;
  features: string[];
  term: string | null;
  source: string | null;
  notes: string;
}
/** Adaugă o cerere asignată agentului care o creează. */
export function createMobileRequest(input: CreateMobileRequestInput): Promise<CreateMobileRequestOutput> {
  return api.post<CreateMobileRequestOutput>(`/api/public/mobile/requests`, input).then((data) => _knownEnums(data, {"props":{"kind":{"enum":["buy","rent","invest"]}}}) as CreateMobileRequestOutput);
}

export interface GetMobileContactInput {
  id: string;
}
export interface GetMobileContactOutput {
  id: string;
  name: string;
  type: "owner" | "buyer" | "tenant" | "investor" | "agent" | "partner" | "developer" | "company" | "__unknown__";
  phone: string | null;
  email: string | null;
  company: string | null;
  consent: boolean;
  firstName: string;
  lastName: string;
  source: string | null;
  notes: string;
  consentMethod: string | null;
  consentAt: string | null;
  createdAt: string;
  requests: {
    id: string;
    title: string;
    kind: "buy" | "rent" | "invest" | "__unknown__";
    propertyType: string | null;
    budgetMin: number | null;
    budgetMax: number | null;
    currency: string;
    cities: string[];
    areas: string[];
    roomsMin: number | null;
    roomsMax: number | null;
    status: string;
    priority: string;
    contact: {
      id: string;
      name: string;
      phone: string | null;
    } | null;
    createdAt: string;
  }[];
}
/** Fișa unui contact, cu acordul și cererile lui. */
export function getMobileContact(input: GetMobileContactInput): Promise<GetMobileContactOutput> {
  const { id, ...rest } = input;
  return api.get<GetMobileContactOutput>(`/api/public/mobile/contacts/${encodeURIComponent(String(id))}` + "?input=" + encodeURIComponent(JSON.stringify(rest))).then((data) => _knownEnums(data, {"props":{"type":{"enum":["owner","buyer","tenant","investor","agent","partner","developer","company"]},"requests":{"items":{"props":{"kind":{"enum":["buy","rent","invest"]}}}}}}) as GetMobileContactOutput);
}

export interface GetMobileLeadInput {
  id: string;
}
export interface GetMobileLeadOutput {
  id: string;
  name: string;
  phone: string | null;
  wants: string;
  source: string;
  stage:
    | "new"
    | "contacted"
    | "qualified"
    | "viewing"
    | "offer"
    | "negotiation"
    | "transaction"
    | "won"
    | "lost"
    | "__unknown__";
  createdAt: string;
  propertyId: string | null;
  notes: {
    id: string;
    text: string;
    at: string;
  }[];
  property: {
    id: string;
    title: string;
    zone: string;
    address: string;
    deal: "sale" | "rent" | "__unknown__";
    price: number | null;
    currency: string;
    rooms: number | null;
    area: number | null;
    status:
      "draft" | "active" | "reserved" | "negotiation" | "sold" | "rented" | "expired" | "archived" | "__unknown__";
    photoUrl: string | null;
  } | null;
}
/** Fișa unui lead: notițe și proprietatea de care e legat. */
export function getMobileLead(input: GetMobileLeadInput): Promise<GetMobileLeadOutput> {
  const { id, ...rest } = input;
  return api.get<GetMobileLeadOutput>(`/api/public/mobile/leads/${encodeURIComponent(String(id))}` + "?input=" + encodeURIComponent(JSON.stringify(rest))).then((data) => _knownEnums(data, {"props":{"stage":{"enum":["new","contacted","qualified","viewing","offer","negotiation","transaction","won","lost"]},"property":{"anyOf":{"object":{"props":{"deal":{"enum":["sale","rent"]},"status":{"enum":["draft","active","reserved","negotiation","sold","rented","expired","archived"]}}}}}}}) as GetMobileLeadOutput);
}

export interface GetMobileLinksOutput {
  forgotPasswordUrl: string;
  webAppUrl: string;
  privacyUrl: string;
}
/** Adresele paginilor web deschise din aplicație. Fără date private. */
export function getMobileLinks(): Promise<GetMobileLinksOutput> {
  return api.get<GetMobileLinksOutput>(`/api/public/mobile/links`);
}

export interface GetMobileProfileOutput {
  userId: string;
  name: string;
  email: string | null;
  agencyName: string | null;
  isAdmin: boolean;
}
/** Agentul autentificat și agenția lui. */
export function getMobileProfile(): Promise<GetMobileProfileOutput> {
  return api.get<GetMobileProfileOutput>(`/api/public/mobile/me`);
}

export interface GetMobilePropertyInput {
  id: string;
}
export interface GetMobilePropertyOutput {
  id: string;
  title: string;
  zone: string;
  address: string;
  deal: "sale" | "rent" | "__unknown__";
  price: number | null;
  currency: string;
  rooms: number | null;
  area: number | null;
  status: "draft" | "active" | "reserved" | "negotiation" | "sold" | "rented" | "expired" | "archived" | "__unknown__";
  photoUrl: string | null;
  reference: string | null;
  floor: string | null;
  year: number | null;
  description: string;
  photoUrls: string[];
  owner: {
    name: string;
    phone: string | null;
  } | null;
  portals: string[];
}
/** Fișa unei proprietăți: poze, proprietar și portalurile pe care e publicată. */
export function getMobileProperty(input: GetMobilePropertyInput): Promise<GetMobilePropertyOutput> {
  const { id, ...rest } = input;
  return api.get<GetMobilePropertyOutput>(`/api/public/mobile/properties/${encodeURIComponent(String(id))}` + "?input=" + encodeURIComponent(JSON.stringify(rest))).then((data) => _knownEnums(data, {"props":{"deal":{"enum":["sale","rent"]},"status":{"enum":["draft","active","reserved","negotiation","sold","rented","expired","archived"]}}}) as GetMobilePropertyOutput);
}

export interface GetMobileRequestInput {
  id: string;
}
export interface GetMobileRequestOutput {
  id: string;
  title: string;
  kind: "buy" | "rent" | "invest" | "__unknown__";
  propertyType: string | null;
  budgetMin: number | null;
  budgetMax: number | null;
  currency: string;
  cities: string[];
  areas: string[];
  roomsMin: number | null;
  roomsMax: number | null;
  status: string;
  priority: string;
  contact: {
    id: string;
    name: string;
    phone: string | null;
  } | null;
  createdAt: string;
  surfaceMin: number | null;
  floorPreference: string | null;
  furnished: boolean;
  wantsParking: boolean;
  wantsBalcony: boolean;
  features: string[];
  term: string | null;
  source: string | null;
  notes: string;
}
/** Fișa unei cereri. */
export function getMobileRequest(input: GetMobileRequestInput): Promise<GetMobileRequestOutput> {
  const { id, ...rest } = input;
  return api.get<GetMobileRequestOutput>(`/api/public/mobile/requests/${encodeURIComponent(String(id))}` + "?input=" + encodeURIComponent(JSON.stringify(rest))).then((data) => _knownEnums(data, {"props":{"kind":{"enum":["buy","rent","invest"]}}}) as GetMobileRequestOutput);
}

export interface ListMobileContactsInput {
  q?: string;
  offset?: number;
}
export interface ListMobileContactsOutput {
  contacts: {
    id: string;
    name: string;
    type: "owner" | "buyer" | "tenant" | "investor" | "agent" | "partner" | "developer" | "company" | "__unknown__";
    phone: string | null;
    email: string | null;
    company: string | null;
    consent: boolean;
  }[];
  hasMore: boolean;
}
/** Contactele agenției, cele mai noi întâi, cu căutare după nume, telefon, email sau companie. */
export function listMobileContacts(input: ListMobileContactsInput = {}): Promise<ListMobileContactsOutput> {
  return api.get<ListMobileContactsOutput>(`/api/public/mobile/contacts` + "?input=" + encodeURIComponent(JSON.stringify(input))).then((data) => _knownEnums(data, {"props":{"contacts":{"items":{"props":{"type":{"enum":["owner","buyer","tenant","investor","agent","partner","developer","company"]}}}}}}) as ListMobileContactsOutput);
}

export interface ListMobileLeadsInput {
  offset?: number;
}
export interface ListMobileLeadsOutput {
  leads: {
    id: string;
    name: string;
    phone: string | null;
    wants: string;
    source: string;
    stage:
      | "new"
      | "contacted"
      | "qualified"
      | "viewing"
      | "offer"
      | "negotiation"
      | "transaction"
      | "won"
      | "lost"
      | "__unknown__";
    createdAt: string;
    propertyId: string | null;
  }[];
  hasMore: boolean;
}
/** Lead-urile agentului (asignate lui sau neasignate), cele mai noi întâi. */
export function listMobileLeads(input: ListMobileLeadsInput = {}): Promise<ListMobileLeadsOutput> {
  return api.get<ListMobileLeadsOutput>(`/api/public/mobile/leads` + "?input=" + encodeURIComponent(JSON.stringify(input))).then((data) => _knownEnums(data, {"props":{"leads":{"items":{"props":{"stage":{"enum":["new","contacted","qualified","viewing","offer","negotiation","transaction","won","lost"]}}}}}}) as ListMobileLeadsOutput);
}

export interface ListMobilePropertiesInput {
  q?: string;
  deal?: "sale" | "rent";
  offset?: number;
}
export interface ListMobilePropertiesOutput {
  properties: {
    id: string;
    title: string;
    zone: string;
    address: string;
    deal: "sale" | "rent" | "__unknown__";
    price: number | null;
    currency: string;
    rooms: number | null;
    area: number | null;
    status:
      "draft" | "active" | "reserved" | "negotiation" | "sold" | "rented" | "expired" | "archived" | "__unknown__";
    photoUrl: string | null;
  }[];
  hasMore: boolean;
}
/** Proprietățile pe care agentul le vede în CRM, cele mai recent modificate întâi. */
export function listMobileProperties(input: ListMobilePropertiesInput = {}): Promise<ListMobilePropertiesOutput> {
  return api.get<ListMobilePropertiesOutput>(`/api/public/mobile/properties` + "?input=" + encodeURIComponent(JSON.stringify(input))).then((data) => _knownEnums(data, {"props":{"properties":{"items":{"props":{"deal":{"enum":["sale","rent"]},"status":{"enum":["draft","active","reserved","negotiation","sold","rented","expired","archived"]}}}}}}) as ListMobilePropertiesOutput);
}

export interface ListMobileRequestsInput {
  q?: string;
  offset?: number;
}
export interface ListMobileRequestsOutput {
  requests: {
    id: string;
    title: string;
    kind: "buy" | "rent" | "invest" | "__unknown__";
    propertyType: string | null;
    budgetMin: number | null;
    budgetMax: number | null;
    currency: string;
    cities: string[];
    areas: string[];
    roomsMin: number | null;
    roomsMax: number | null;
    status: string;
    priority: string;
    contact: {
      id: string;
      name: string;
      phone: string | null;
    } | null;
    createdAt: string;
  }[];
  hasMore: boolean;
}
/** Cererile pe care agentul le vede în CRM, cele mai noi întâi. */
export function listMobileRequests(input: ListMobileRequestsInput = {}): Promise<ListMobileRequestsOutput> {
  return api.get<ListMobileRequestsOutput>(`/api/public/mobile/requests` + "?input=" + encodeURIComponent(JSON.stringify(input))).then((data) => _knownEnums(data, {"props":{"requests":{"items":{"props":{"kind":{"enum":["buy","rent","invest"]}}}}}}) as ListMobileRequestsOutput);
}

export interface ListMobileViewingsInput {
  from: string;
}
export interface ListMobileViewingsOutput {
  viewings: {
    id: string;
    at: string;
    title: string;
    done: boolean;
    property: {
      id: string;
      title: string;
      zone: string;
      address: string;
      deal: "sale" | "rent" | "__unknown__";
      price: number | null;
      currency: string;
      rooms: number | null;
      area: number | null;
      status:
        "draft" | "active" | "reserved" | "negotiation" | "sold" | "rented" | "expired" | "archived" | "__unknown__";
      photoUrl: string | null;
    } | null;
    person: {
      name: string;
      phone: string | null;
      leadId: string | null;
    } | null;
  }[];
}
/** Vizionările agentului din ziua cerută și din următoarele 7 zile. */
export function listMobileViewings(input: ListMobileViewingsInput): Promise<ListMobileViewingsOutput> {
  return api.get<ListMobileViewingsOutput>(`/api/public/mobile/viewings` + "?input=" + encodeURIComponent(JSON.stringify(input))).then((data) => _knownEnums(data, {"props":{"viewings":{"items":{"props":{"property":{"anyOf":{"object":{"props":{"deal":{"enum":["sale","rent"]},"status":{"enum":["draft","active","reserved","negotiation","sold","rented","expired","archived"]}}}}}}}}}}) as ListMobileViewingsOutput);
}

export interface RemoveMobileLeadInput {
  id: string;
}
export interface RemoveMobileLeadOutput {
  removed: boolean;
}
/** Șterge lead-ul după regulile CRM (ștergere recuperabilă de superadmin). */
export function removeMobileLead(input: RemoveMobileLeadInput): Promise<RemoveMobileLeadOutput> {
  const { id, ...rest } = input;
  return api.delete<RemoveMobileLeadOutput>(`/api/public/mobile/leads/${encodeURIComponent(String(id))}` + "?input=" + encodeURIComponent(JSON.stringify(rest)));
}

export interface SetMobileLeadStageInput {
  id: string;
  stage: "new" | "contacted" | "qualified" | "viewing" | "offer" | "negotiation" | "transaction" | "won" | "lost";
  lostReason?: string;
}
export interface SetMobileLeadStageOutput {
  id: string;
  name: string;
  phone: string | null;
  wants: string;
  source: string;
  stage:
    | "new"
    | "contacted"
    | "qualified"
    | "viewing"
    | "offer"
    | "negotiation"
    | "transaction"
    | "won"
    | "lost"
    | "__unknown__";
  createdAt: string;
  propertyId: string | null;
}
/** Mută lead-ul în altă etapă și scrie schimbarea în istoricul lui, ca în CRM. */
export function setMobileLeadStage(input: SetMobileLeadStageInput): Promise<SetMobileLeadStageOutput> {
  const { id, ...rest } = input;
  return api.post<SetMobileLeadStageOutput>(`/api/public/mobile/leads/${encodeURIComponent(String(id))}/stage`, rest).then((data) => _knownEnums(data, {"props":{"stage":{"enum":["new","contacted","qualified","viewing","offer","negotiation","transaction","won","lost"]}}}) as SetMobileLeadStageOutput);
}

export interface SetMobileViewingDoneInput {
  id: string;
  done: boolean;
}
export interface SetMobileViewingDoneOutput {
  id: string;
  done: boolean;
}
/** Bifează sau redeschide o vizionare pe care agentul o vede. */
export function setMobileViewingDone(input: SetMobileViewingDoneInput): Promise<SetMobileViewingDoneOutput> {
  const { id, ...rest } = input;
  return api.post<SetMobileViewingDoneOutput>(`/api/public/mobile/viewings/${encodeURIComponent(String(id))}`, rest);
}

export interface UpdateMobileContactInput {
  firstName?: string;
  lastName?: string;
  type?: "owner" | "buyer" | "tenant" | "investor" | "agent" | "partner" | "developer" | "company";
  phone?: string;
  email?: string;
  company?: string;
  source?: string;
  notes?: string;
  consent?: boolean;
  consentMethod?: "verbal" | "scris" | "email" | "formular pe site";
  id: string;
}
export interface UpdateMobileContactOutput {
  id: string;
  name: string;
  type: "owner" | "buyer" | "tenant" | "investor" | "agent" | "partner" | "developer" | "company" | "__unknown__";
  phone: string | null;
  email: string | null;
  company: string | null;
  consent: boolean;
  firstName: string;
  lastName: string;
  source: string | null;
  notes: string;
  consentMethod: string | null;
  consentAt: string | null;
  createdAt: string;
  requests: {
    id: string;
    title: string;
    kind: "buy" | "rent" | "invest" | "__unknown__";
    propertyType: string | null;
    budgetMin: number | null;
    budgetMax: number | null;
    currency: string;
    cities: string[];
    areas: string[];
    roomsMin: number | null;
    roomsMax: number | null;
    status: string;
    priority: string;
    contact: {
      id: string;
      name: string;
      phone: string | null;
    } | null;
    createdAt: string;
  }[];
}
/** Schimbă datele unui contact; acordul se trimite doar când se schimbă. */
export function updateMobileContact(input: UpdateMobileContactInput): Promise<UpdateMobileContactOutput> {
  const { id, ...rest } = input;
  return api.patch<UpdateMobileContactOutput>(`/api/public/mobile/contacts/${encodeURIComponent(String(id))}`, rest).then((data) => _knownEnums(data, {"props":{"type":{"enum":["owner","buyer","tenant","investor","agent","partner","developer","company"]},"requests":{"items":{"props":{"kind":{"enum":["buy","rent","invest"]}}}}}}) as UpdateMobileContactOutput);
}

export interface UpdateMobileRequestInput {
  title?: string;
  kind?: "buy" | "rent" | "invest";
  contactId?: string | null;
  propertyType?: string | null;
  budgetMin?: number | null;
  budgetMax?: number | null;
  currency?: "EUR" | "RON" | "USD";
  /**
   * @maxItems 20
   */
  cities?: string[];
  /**
   * @maxItems 40
   */
  areas?: string[];
  roomsMin?: number | null;
  roomsMax?: number | null;
  surfaceMin?: number | null;
  furnished?: boolean;
  wantsParking?: boolean;
  wantsBalcony?: boolean;
  priority?: "low" | "medium" | "high";
  status?: "new" | "active" | "working" | "paused" | "solved" | "lost";
  notes?: string;
  id: string;
}
export interface UpdateMobileRequestOutput {
  id: string;
  title: string;
  kind: "buy" | "rent" | "invest" | "__unknown__";
  propertyType: string | null;
  budgetMin: number | null;
  budgetMax: number | null;
  currency: string;
  cities: string[];
  areas: string[];
  roomsMin: number | null;
  roomsMax: number | null;
  status: string;
  priority: string;
  contact: {
    id: string;
    name: string;
    phone: string | null;
  } | null;
  createdAt: string;
  surfaceMin: number | null;
  floorPreference: string | null;
  furnished: boolean;
  wantsParking: boolean;
  wantsBalcony: boolean;
  features: string[];
  term: string | null;
  source: string | null;
  notes: string;
}
/** Schimbă o cerere: criterii, stare sau prioritate. */
export function updateMobileRequest(input: UpdateMobileRequestInput): Promise<UpdateMobileRequestOutput> {
  const { id, ...rest } = input;
  return api.patch<UpdateMobileRequestOutput>(`/api/public/mobile/requests/${encodeURIComponent(String(id))}`, rest).then((data) => _knownEnums(data, {"props":{"kind":{"enum":["buy","rent","invest"]}}}) as UpdateMobileRequestOutput);
}
