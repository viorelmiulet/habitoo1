// Citiri comune pentru operațiile aplicației de telefon. Tot ce se citește aici trece prin clientul
// apelantului, deci regulile de acces din bază (RLS) sunt aceleași ca în CRM-ul web.
import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/integrations/supabase/types";
import { apiError } from "@/lib/api-route";
import { hasListingDescription, MEDIA_BUCKET_NAME } from "@/lib/mobile-api";

type Db = SupabaseClient<Database>;

export const PROPERTY_COLUMNS =
  "id,title,description,district,city,address,street,street_number,transaction_kind,price,currency,price_plus_vat,rooms,usable_surface,surface,status" as const;

export type PropertyRow = {
  id: string;
  title: string;
  /** Citită doar ca să spunem dacă există; textul nu pleacă în rezumat. */
  description: string | null;
  district: string | null;
  city: string | null;
  address: string | null;
  street: string | null;
  street_number: string | null;
  transaction_kind: "sale" | "rent";
  price: number | null;
  currency: string;
  price_plus_vat?: boolean | null;
  rooms: number | null;
  usable_surface: number | null;
  surface: number | null;
  status: Database["public"]["Enums"]["property_status"];
};

const SIGNED_SECONDS = 6 * 60 * 60;

export function propertyAddress(row: Pick<PropertyRow, "address" | "street" | "street_number" | "city">): string {
  if (row.address?.trim()) return row.address.trim();
  const street = [row.street, row.street_number].filter(Boolean).join(" ");
  return [street, row.city].filter(Boolean).join(", ");
}

export function toPropertySummary(row: PropertyRow, photoUrl: string | null) {
  return {
    id: row.id,
    title: row.title,
    zone: row.district?.trim() || row.city?.trim() || "",
    address: propertyAddress(row),
    deal: row.transaction_kind,
    price: row.price,
    currency: row.currency || "EUR",
    pricePlusVat: row.price_plus_vat === true,
    rooms: row.rooms,
    area: row.usable_surface ?? row.surface,
    status: row.status,
    photoUrl,
    hasDescription: hasListingDescription(row.description),
  };
}

type ImageRow = { property_id: string; storage_path: string | null; url: string | null };

const imagePath = (image: ImageRow) => image.storage_path || image.url || null;

/** Semnează căile din spațiul privat de poze; o adresă completă rămâne neschimbată. */
export async function signPhotoPaths(supabase: Db, paths: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const toSign: string[] = [];
  for (const path of new Set(paths)) {
    if (/^https?:\/\//.test(path)) out.set(path, path);
    else toSign.push(path);
  }
  if (toSign.length > 0) {
    const { data } = await supabase.storage.from(MEDIA_BUCKET_NAME).createSignedUrls(toSign, SIGNED_SECONDS);
    for (const item of data ?? []) if (item.path && item.signedUrl) out.set(item.path, item.signedUrl);
  }
  return out;
}

/** Poza de copertă a fiecărei proprietăți: cea principală, altfel prima din galerie. */
export async function coverPhotos(supabase: Db, propertyIds: string[]): Promise<Map<string, string>> {
  const covers = new Map<string, string>();
  if (propertyIds.length === 0) return covers;
  const pathById = new Map<string, string>();
  const { data: primary } = await supabase
    .from("property_images")
    .select("property_id,storage_path,url")
    .in("property_id", propertyIds)
    .eq("is_primary", true)
    .eq("is_floor_plan", false);
  for (const image of primary ?? []) {
    const path = imagePath(image);
    if (path && !pathById.has(image.property_id)) pathById.set(image.property_id, path);
  }
  const missing = propertyIds.filter((id) => !pathById.has(id));
  if (missing.length > 0) {
    const { data: first } = await supabase
      .from("property_images")
      .select("property_id,storage_path,url,position")
      .in("property_id", missing)
      .eq("is_floor_plan", false)
      .lte("position", 1)
      .order("position", { ascending: true });
    for (const image of first ?? []) {
      const path = imagePath(image);
      if (path && !pathById.has(image.property_id)) pathById.set(image.property_id, path);
    }
  }
  const signed = await signPhotoPaths(supabase, [...pathById.values()]);
  for (const [id, path] of pathById) {
    const url = signed.get(path);
    if (url) covers.set(id, url);
  }
  return covers;
}

export async function propertySummaries(supabase: Db, ids: string[]) {
  const unique = [...new Set(ids)];
  const map = new Map<string, ReturnType<typeof toPropertySummary>>();
  if (unique.length === 0) return map;
  const { data, error } = await supabase.from("properties").select(PROPERTY_COLUMNS).in("id", unique).is("deleted_at", null);
  if (error) throw error;
  const rows = (data ?? []) as PropertyRow[];
  const covers = await coverPhotos(supabase, rows.map((row) => row.id));
  for (const row of rows) map.set(row.id, toPropertySummary(row, covers.get(row.id) ?? null));
  return map;
}

/** Proprietatea vine prin RLS-ul apelantului: una care nu se vede întoarce `null`. */
export const LEAD_COLUMNS = "id,name,phone,notes,source,stage,created_at,property_id,property:properties(title,deleted_at)" as const;

export type LeadRow = {
  id: string;
  name: string;
  phone: string | null;
  notes: string | null;
  source: string | null;
  stage: Database["public"]["Enums"]["lead_stage"];
  created_at: string;
  property_id: string | null;
  property?: { title: string | null; deleted_at: string | null } | null;
};

export function toLeadSummary(row: LeadRow) {
  return {
    id: row.id,
    name: row.name.trim() || "Fără nume",
    phone: row.phone?.trim() || null,
    wants: row.notes?.trim() || "",
    source: row.source?.trim() || "",
    stage: row.stage,
    createdAt: new Date(row.created_at).toISOString(),
    propertyId: row.property_id,
    propertyTitle: (row.property && !row.property.deleted_at ? row.property.title?.trim() : "") || null,
  };
}

export async function currentOrg(supabase: Db): Promise<string | null> {
  const { data, error } = await supabase.rpc("current_org");
  if (error) throw error;
  return data ?? null;
}

/** Jurnalul de audit e „best effort”, ca în CRM-ul web. */
export async function audit(
  supabase: Db,
  entry: { organizationId: string; actorId: string; action: string; entity: string; entityId: string; oldValues?: unknown; newValues?: unknown },
): Promise<void> {
  try {
    await supabase.from("audit_logs").insert({
      organization_id: entry.organizationId,
      actor_id: entry.actorId,
      action: entry.action,
      entity: entry.entity,
      entity_id: entry.entityId,
      old_values: (entry.oldValues ?? null) as never,
      new_values: (entry.newValues ?? null) as never,
    } as never);
  } catch {
    /* fără efect asupra operației */
  }
}

// —— Clienți: contacte și cereri ——
export const CONTACT_COLUMNS =
  "id,first_name,last_name,type,phone,email,company,source,notes,gdpr_consent,gdpr_consent_method,gdpr_consent_at,created_at" as const;

export type ContactRow = {
  id: string;
  first_name: string;
  last_name: string;
  type: Database["public"]["Enums"]["contact_type"];
  phone: string | null;
  email: string | null;
  company: string | null;
  source: string | null;
  notes: string | null;
  gdpr_consent: boolean | null;
  gdpr_consent_method: string | null;
  gdpr_consent_at: string | null;
  created_at: string;
};

export function contactName(row: { first_name: string | null; last_name: string | null; company?: string | null }): string {
  return [row.first_name, row.last_name].map((part) => part?.trim()).filter(Boolean).join(" ") || row.company?.trim() || "Fără nume";
}

export function toContactSummary(row: ContactRow) {
  return {
    id: row.id,
    name: contactName(row),
    type: row.type,
    phone: row.phone?.trim() || null,
    email: row.email?.trim() || null,
    company: row.company?.trim() || null,
    consent: row.gdpr_consent === true,
  };
}

export function toContactDetail(row: ContactRow, requests: ReturnType<typeof toRequestSummary>[]) {
  return {
    ...toContactSummary(row),
    firstName: row.first_name ?? "",
    lastName: row.last_name ?? "",
    source: row.source?.trim() || null,
    notes: row.notes?.trim() || "",
    consentMethod: row.gdpr_consent === true ? row.gdpr_consent_method : null,
    consentAt: row.gdpr_consent === true && row.gdpr_consent_at ? new Date(row.gdpr_consent_at).toISOString() : null,
    createdAt: new Date(row.created_at).toISOString(),
    requests,
  };
}

export const REQUEST_COLUMNS =
  "id,title,kind,property_type,budget_min,budget_max,currency,cities,areas,rooms_min,rooms_max,status,priority,contact_id,created_at,surface_min,floor_preference,furnished,wants_parking,wants_balcony,term,source,notes,features" as const;

export type RequestRow = {
  id: string;
  title: string;
  kind: Database["public"]["Enums"]["request_kind"];
  property_type: string | null;
  budget_min: number | null;
  budget_max: number | null;
  currency: string;
  cities: string[] | null;
  areas: string[] | null;
  rooms_min: number | null;
  rooms_max: number | null;
  status: string;
  priority: string;
  contact_id: string | null;
  created_at: string;
  surface_min: number | null;
  floor_preference: string | null;
  furnished: boolean | null;
  wants_parking: boolean | null;
  wants_balcony: boolean | null;
  term: string | null;
  source: string | null;
  notes: string | null;
  features: string[] | null;
};

type ContactMini = { id: string; name: string; phone: string | null };

export function toRequestSummary(row: RequestRow, contact: ContactMini | null) {
  return {
    id: row.id,
    title: row.title?.trim() || "Cerere",
    kind: row.kind,
    propertyType: row.property_type,
    budgetMin: row.budget_min,
    budgetMax: row.budget_max,
    currency: row.currency || "EUR",
    cities: row.cities ?? [],
    areas: row.areas ?? [],
    roomsMin: row.rooms_min,
    roomsMax: row.rooms_max,
    status: row.status,
    priority: row.priority,
    contact,
    createdAt: new Date(row.created_at).toISOString(),
  };
}

export function toRequestDetail(row: RequestRow, contact: ContactMini | null) {
  return {
    ...toRequestSummary(row, contact),
    surfaceMin: row.surface_min,
    floorPreference: row.floor_preference?.trim() || null,
    furnished: row.furnished === true,
    wantsParking: row.wants_parking === true,
    wantsBalcony: row.wants_balcony === true,
    features: row.features ?? [],
    term: row.term?.trim() || null,
    source: row.source?.trim() || null,
    notes: row.notes?.trim() || "",
  };
}

/** Numele și telefonul contactelor de care sunt legate cererile (RLS decide ce se vede). */
export async function contactMinis(supabase: Db, ids: (string | null)[]): Promise<Map<string, ContactMini>> {
  const unique = [...new Set(ids.filter((id): id is string => Boolean(id)))];
  const map = new Map<string, ContactMini>();
  if (unique.length === 0) return map;
  const { data, error } = await supabase.from("contacts").select("id,first_name,last_name,company,phone").in("id", unique);
  if (error) throw error;
  for (const row of data ?? []) map.set(row.id, { id: row.id, name: contactName(row), phone: row.phone?.trim() || null });
  return map;
}

// —— Calendar și activități ——
export const ACTIVITY_COLUMNS =
  "id,organization_id,kind,title,description,starts_at,duration_minutes,status,done,assigned_to,property_id,lead_id,contact_id,request_id" as const;

export type ActivityRow = {
  id: string;
  organization_id: string;
  kind: Database["public"]["Enums"]["activity_kind"];
  title: string;
  description: string | null;
  starts_at: string;
  duration_minutes: number;
  status: Database["public"]["Enums"]["activity_status"];
  done: boolean;
  assigned_to: string | null;
  property_id: string | null;
  lead_id: string | null;
  contact_id: string | null;
  request_id: string | null;
};

const uniqueIds = (values: (string | null)[]) => [...new Set(values.filter((value): value is string => Boolean(value)))];

/** Activitățile, cu numele celor de care sunt legate (fiecare citit prin RLS-ul apelantului). */
export async function toActivities(supabase: Db, rows: ActivityRow[]) {
  const propertyIds = uniqueIds(rows.map((row) => row.property_id));
  const leadIds = uniqueIds(rows.map((row) => row.lead_id));
  const requestIds = uniqueIds(rows.map((row) => row.request_id));
  const agentIds = uniqueIds(rows.map((row) => row.assigned_to));
  const none = Promise.resolve({ data: [] as never[] });
  const [{ data: properties }, { data: leads }, contacts, { data: requests }, { data: agents }] = await Promise.all([
    propertyIds.length ? supabase.from("properties").select("id,title").in("id", propertyIds) : none,
    leadIds.length ? supabase.from("leads").select("id,name,phone").in("id", leadIds).is("deleted_at", null) : none,
    contactMinis(supabase, rows.map((row) => row.contact_id)),
    requestIds.length ? supabase.from("requests").select("id,title").in("id", requestIds) : none,
    agentIds.length ? supabase.from("profiles").select("id,full_name,email").in("id", agentIds) : none,
  ]);
  const propertyById = new Map((properties ?? []).map((row) => [row.id, row]));
  const leadById = new Map((leads ?? []).map((row) => [row.id, row]));
  const requestById = new Map((requests ?? []).map((row) => [row.id, row]));
  const agentById = new Map((agents ?? []).map((row) => [row.id, row]));
  return rows.map((row) => {
    const property = row.property_id ? propertyById.get(row.property_id) : undefined;
    const lead = row.lead_id ? leadById.get(row.lead_id) : undefined;
    const request = row.request_id ? requestById.get(row.request_id) : undefined;
    const agent = row.assigned_to ? agentById.get(row.assigned_to) : undefined;
    return {
      id: row.id,
      kind: row.kind,
      title: row.title,
      description: row.description?.trim() || "",
      at: new Date(row.starts_at).toISOString(),
      durationMinutes: row.duration_minutes,
      status: row.status,
      assignedTo: agent ? { id: agent.id, name: agent.full_name?.trim() || agent.email || "Agent" } : null,
      property: property ? { id: property.id, title: property.title } : null,
      lead: lead ? { id: lead.id, name: lead.name.trim() || "Fără nume", phone: lead.phone?.trim() || null } : null,
      contact: row.contact_id ? (contacts.get(row.contact_id) ?? null) : null,
      request: request ? { id: request.id, title: request.title?.trim() || "Cerere" } : null,
    };
  });
}

/** Agenția suspendată sau fără date publice nu poate scrie nici din telefon; mesajul ajunge la agent fără cod intern. */
export async function assertMobileOrgActive(userId: string): Promise<void> {
  const { assertOrgActive } = await import("@/lib/org-access.server");
  try {
    await assertOrgActive(userId);
  } catch (problem) {
    throw apiError(403, userMessage(problem, "Contul agenției nu are acces."));
  }
}

/** Mesajul în română al unei erori din regulile CRM-ului, fără prefixul de cod (`COD:motiv: text`). */
export function userMessage(problem: unknown, fallback: string): string {
  if (problem instanceof Error && "status" in problem) throw problem;
  const raw = problem instanceof Error ? problem.message : "";
  const text = raw.replace(/^[A-Z_]+(?::[a-z_]+)?:\s*/, "").trim();
  return text || fallback;
}

/** Galeria unei proprietăți, în ordinea de pe site (coperta prima), cu adrese semnate. */
export async function propertyPhotos(supabase: Db, propertyId: string): Promise<{ id: string; url: string | null; cover: boolean }[]> {
  const { data, error } = await supabase
    .from("property_images")
    .select("id,storage_path,url,is_primary,position")
    .eq("property_id", propertyId)
    .eq("is_floor_plan", false)
    .order("is_primary", { ascending: false })
    .order("position", { ascending: true })
    .order("id", { ascending: true })
    .limit(100);
  if (error) throw error;
  const rows = data ?? [];
  const paths = rows.map((row) => row.storage_path || row.url).filter((path): path is string => Boolean(path));
  const signed = await signPhotoPaths(supabase, paths);
  return rows.map((row, index) => ({ id: row.id, url: signed.get(row.storage_path || row.url || "") ?? null, cover: index === 0 }));
}
