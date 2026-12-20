/** Citiri comune pentru funcțiile AI din aplicația de telefon. Totul trece prin clientul apelantului, deci RLS decide. */
import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/integrations/supabase/types";
import { apiError } from "@/lib/api-route";
import { toMobileLeadInsight } from "@/lib/mobile-ai";
import { MEDIA_BUCKET_NAME } from "@/lib/mobile-api";

/** Lead-ul așa cum îl vede agentul, cu ultima lui analiză AI reușită. */
export async function loadMobileLeadAi(supabase: SupabaseClient<Database>, leadId: string) {
  const { data: lead, error } = await supabase.from("leads").select("id,notes,email").eq("id", leadId).is("deleted_at", null).maybeSingle();
  if (error) throw error;
  if (!lead) throw apiError(404, "Lead-ul nu a fost găsit.");
  const { data: row, error: insightError } = await supabase
    .from("lead_ai_insights")
    .select("id,updated_at,intent,score,score_reason,draft,request_id,request_created,changes_applied_at,proposed_changes")
    .eq("lead_id", leadId)
    .eq("status", "done")
    .order("updated_at", { ascending: false })
    .order("id")
    .limit(1)
    .maybeSingle();
  if (insightError) throw insightError;
  return { insight: row ? toMobileLeadInsight(row) : null, hasNote: Boolean(lead.notes?.trim()), email: lead.email?.trim() || null };
}

const MAX_PHOTO_BYTES = 1_000_000;

export type MobileAiPhoto = { mimeType: "image/jpeg" | "image/png" | "image/webp"; base64: string };

/**
 * Pozele publicabile ale anunțului, micșorate pentru model (1024 px, fără planuri și fără poze confidențiale).
 * Pe rând, ca memoria serverului să țină o singură poză nemicșorată o dată; o poză care lipsește e sărită.
 */
export async function loadMobileListingPhotos(supabase: SupabaseClient<Database>, propertyId: string, limit: number): Promise<MobileAiPhoto[]> {
  const images: MobileAiPhoto[] = [];
  const { data: photos } = await supabase
    .from("property_images")
    .select("storage_path")
    .eq("property_id", propertyId)
    .eq("is_confidential", false)
    .eq("is_floor_plan", false)
    .not("storage_path", "is", null)
    .order("position", { ascending: true })
    .limit(limit);
  for (const photo of photos ?? []) {
    if (!photo.storage_path) continue;
    try {
      const signed = await supabase.storage.from(MEDIA_BUCKET_NAME).createSignedUrl(photo.storage_path, 60, { transform: { width: 1024, height: 1024, resize: "contain", quality: 75 } });
      if (!signed.data?.signedUrl) continue;
      const response = await fetch(signed.data.signedUrl, { signal: AbortSignal.timeout(8000) });
      const type = (response.headers.get("content-type") ?? "").split(";")[0];
      if (!response.ok || (type !== "image/jpeg" && type !== "image/png" && type !== "image/webp")) continue;
      const bytes = await response.arrayBuffer();
      if (bytes.byteLength > MAX_PHOTO_BYTES) continue;
      images.push({ mimeType: type, base64: Buffer.from(bytes).toString("base64") });
    } catch {
      continue;
    }
  }
  return images;
}
