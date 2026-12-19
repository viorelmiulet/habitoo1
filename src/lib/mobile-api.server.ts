// Citiri comune pentru operațiile aplicației de telefon. Tot ce se citește aici trece prin clientul
// apelantului, deci regulile de acces din bază (RLS) sunt aceleași ca în CRM-ul web.
import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/integrations/supabase/types";
import { MEDIA_BUCKET_NAME } from "@/lib/mobile-api";

type Db = SupabaseClient<Database>;

export const PROPERTY_COLUMNS =
  "id,title,district,city,address,street,street_number,transaction_kind,price,currency,rooms,usable_surface,surface,status" as const;

export type PropertyRow = {
  id: string;
  title: string;
  district: string | null;
  city: string | null;
  address: string | null;
  street: string | null;
  street_number: string | null;
  transaction_kind: "sale" | "rent";
  price: number | null;
  currency: string;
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
    rooms: row.rooms,
    area: row.usable_surface ?? row.surface,
    status: row.status,
    photoUrl,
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

export const LEAD_COLUMNS = "id,name,phone,notes,source,stage,created_at,property_id" as const;

export type LeadRow = {
  id: string;
  name: string;
  phone: string | null;
  notes: string | null;
  source: string | null;
  stage: Database["public"]["Enums"]["lead_stage"];
  created_at: string;
  property_id: string | null;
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
