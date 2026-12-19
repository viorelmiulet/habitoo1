import type { SupabaseClient } from "@supabase/supabase-js";
import { computeCompleteness, completenessInputFromRow, missingRequiredMessage } from "@/lib/property-completeness";

/** Citește proprietatea și fotografiile și calculează gradul de completare. */
export async function loadPropertyCompleteness(client: SupabaseClient, propertyId: string) {
  const [{ data: property, error }, { data: images }] = await Promise.all([
    client.from("properties").select("*").eq("id", propertyId).maybeSingle(),
    client.from("property_images").select("is_primary").eq("property_id", propertyId),
  ]);
  if (error) throw new Error(error.message);
  if (!property) throw new Error("Proprietatea nu a fost găsită.");
  const imageCount = images?.length ?? 0;
  const result = computeCompleteness(completenessInputFromRow(property as Record<string, unknown>, {
    imageCount, hasCover: imageCount > 0,
  }));
  return { property: property as Record<string, unknown>, result, message: missingRequiredMessage(result) };
}

/** Publică anunțul pe site după verificarea câmpurilor obligatorii; ciorna devine „Activ”. */
export async function publishPropertyCheckedCore(client: SupabaseClient, propertyId: string): Promise<void> {
  const { property, message } = await loadPropertyCompleteness(client, propertyId);
  if (message) throw new Error(message);
  const { withDeadlockRetry } = await import("@/lib/db-deadlock");
  const { error } = await withDeadlockRetry(() => client.from("properties").update({
    publish_status: "published",
    published_at: new Date().toISOString(),
    ...(property["status"] === "draft" ? { status: "active" } : {}),
  } as never).eq("id", propertyId));
  if (error) throw new Error(error.message);
}
