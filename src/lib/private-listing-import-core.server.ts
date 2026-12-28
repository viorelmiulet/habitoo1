// Importul unui anunț de la particulari în portofoliu: acordul, verificarea de dublură pe agenție,
// copierea pozelor și RPC-ul atomic. Aceeași funcție pentru pagina web și aplicația de telefon.
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

import type { Database } from "@/integrations/supabase/types";

type Db = SupabaseClient<Database>;

export const IMPORT_CONSENT_REQUIRED = "Acordul proprietarului este obligatoriu.";
export const IMPORT_LISTING_GONE = "Anunțul nu mai există.";

export async function importPrivateListingForUser(client: Db, userId: string, listingId: string, consent: boolean): Promise<{ propertyId: string; created: boolean; skipped: number }> {
  // Also check here; no reads or storage writes without explicit consent.
  if (consent !== true) throw new Error(IMPORT_CONSENT_REQUIRED);
  const { data: profile, error: profileError } = await client.from("profiles")
    .select("organization_id,is_active").eq("id", userId).maybeSingle();
  if (profileError || !profile?.organization_id || !profile.is_active) throw new Error("Nu ai acces la o agenție activă.");
  const { data: listing, error } = await client.from("listings")
    .select("id,source,external_id,images").eq("id", listingId).eq("is_owner", true).maybeSingle();
  if (error || !listing) throw new Error(IMPORT_LISTING_GONE);
  const { data: existing, error: existingError } = await client.from("private_listing_imports")
    .select("property_id").eq("organization_id", profile.organization_id)
    .eq("source", listing.source).eq("external_id", listing.external_id).maybeSingle();
  if (existingError) throw new Error("Importul nu poate fi verificat acum.");
  if (existing) return { propertyId: existing.property_id, created: false, skipped: 0 };
  const propertyId = crypto.randomUUID();
  const { copyListingPhotos } = await import("./private-listing-import.server");
  const copied = await copyListingPhotos(client, listing.images ?? [], profile.organization_id, propertyId);
  try {
    const result = await client.rpc("import_private_listing", {
      _listing_id: listing.id, _property_id: propertyId, _consent: true,
      _images: copied.paths.map(path => ({ path })),
    });
    if (result.error) throw new Error("Proprietatea nu a putut fi importată. Reîncearcă.");
    const parsed = z.object({ propertyId: z.string().uuid(), created: z.boolean() }).parse(result.data);
    if (!parsed.created && copied.paths.length) await client.storage.from("property-media").remove(copied.paths);
    return { ...parsed, skipped: parsed.created ? copied.skipped : 0 };
  } catch (error) {
    if (copied.paths.length) await client.storage.from("property-media").remove(copied.paths);
    throw error;
  }
}

/** Proprietatea în care agenția apelantului a importat deja anunțul, dacă există (RLS arată doar importurile ei). */
export async function importedPropertyFor(client: Db, listingId: string): Promise<string | null> {
  const { data, error } = await client.from("private_listing_imports").select("property_id").eq("listing_id", listingId).limit(1).maybeSingle();
  if (error) throw new Error("Importul nu poate fi verificat acum.");
  return data?.property_id ?? null;
}
