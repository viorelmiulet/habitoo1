import { WATERMARK_ORG_COLUMNS, watermarkFingerprint } from "@/lib/watermark";

type Admin = Awaited<typeof import("@/integrations/supabase/client.server")>["supabaseAdmin"];

/**
 * Amprenta watermark-ului agenției, citită din setările ei curente.
 * La eroare de citire întoarce `null` (adresa fără amprentă rămâne validă:
 * ruta media servește oricum varianta curentă a agenției).
 */
export async function loadWatermarkFingerprint(db: unknown, organizationId: string): Promise<string | null> {
  try {
    const { data, error } = await (db as Admin)
      .from("organizations")
      .select(WATERMARK_ORG_COLUMNS)
      .eq("id", organizationId)
      .maybeSingle();
    if (error || !data) return null;
    return watermarkFingerprint(data);
  } catch {
    return null;
  }
}
