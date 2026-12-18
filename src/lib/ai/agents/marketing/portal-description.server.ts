import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { DESCRIPTION_PORTALS, portalDescriptionFromDraft, type DescriptionPortal, type SavedPortalDescription } from "./portal-description";

export { portalDescriptionFromDraft };

/** Only explicitly applied portal drafts; CRM text and unpublished choices stay unchanged. */
export async function readPortalDescription(db: SupabaseClient<Database>, organizationId: string, property: Record<string, unknown>, portal: string): Promise<string | null> {
  if (!(DESCRIPTION_PORTALS as readonly string[]).includes(portal)) return null;
  const { data, error } = await db.from("marketing_drafts").select("body,context_hash,context_snapshot,applied_at").eq("organization_id", organizationId).eq("property_id", String(property["id"])).contains("context_snapshot", { portalDescription: portal as DescriptionPortal }).not("applied_at", "is", null).order("applied_at", { ascending: false }).order("id", { ascending: false }).limit(1).maybeSingle();
  if (error) throw new Error("Descrierea selectată pentru portal nu a putut fi citită.");
  return portalDescriptionFromDraft(data, property, portal);
}

/** Feed inventories: newest applied draft per property, in bounded ID batches instead of one query per offer. */
export async function readPortalDescriptionDrafts(db: SupabaseClient<Database>, organizationId: string, propertyIds: string[], portal: string, batchSize = 200): Promise<Map<string, SavedPortalDescription>> {
  const drafts = new Map<string, SavedPortalDescription>();
  if (!(DESCRIPTION_PORTALS as readonly string[]).includes(portal)) return drafts;
  for (let i = 0; i < propertyIds.length; i += batchSize) {
    const chunk = propertyIds.slice(i, i + batchSize);
    for (let from = 0; ; from += 500) {
      const { data, error } = await db.from("marketing_drafts").select("property_id,body,context_hash,context_snapshot,applied_at").eq("organization_id", organizationId).in("property_id", chunk).contains("context_snapshot", { portalDescription: portal as DescriptionPortal }).not("applied_at", "is", null).order("applied_at", { ascending: false }).order("id", { ascending: false }).range(from, from + 499);
      if (error || !data) throw new Error("Descrierea selectată pentru portal nu a putut fi citită.");
      for (const row of data) if (row.property_id && !drafts.has(row.property_id)) drafts.set(row.property_id, row as SavedPortalDescription);
      if (data.length < 500) break;
    }
  }
  return drafts;
}
