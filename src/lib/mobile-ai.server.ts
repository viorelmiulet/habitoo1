/** Citiri comune pentru funcțiile AI din aplicația de telefon. Totul trece prin clientul apelantului, deci RLS decide. */
import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/integrations/supabase/types";
import { apiError } from "@/lib/api-route";
import { toMobileLeadInsight } from "@/lib/mobile-ai";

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
