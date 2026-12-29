/**
 * Analiza pornită de agent pe un lead și confirmarea cererii propuse. Aceleași reguli pe site și pe telefon:
 * citirile trec prin RLS-ul apelantului, nimic nu se trimite clientului, iar cererea se scrie doar la confirmare.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { savedOrReported } from "../reliability/saved";
import type { Database } from "@/integrations/supabase/types";
import { LEAD_AI_FAILED_MESSAGE, type ExtractedRequest } from "./schema";

type UserDb = SupabaseClient<Database>;
export type LeadAiOutcome = { ok: boolean; message?: string };

export async function analyzeLeadForUser(userDb: UserDb, userId: string, data: { leadId: string; messageId?: string | undefined; source: "message" | "note" | "lead" }): Promise<LeadAiOutcome> {
  const { data: lead } = await userDb.from("leads").select("id,organization_id,notes,deleted_at").eq("id", data.leadId).maybeSingle();
  if (!lead || lead.deleted_at) return { ok: false, message: "Lead-ul nu este disponibil." };
  const { createLeadAiDeps } = await import("./deps.server");
  const deps = await createLeadAiDeps();
  if (!(await deps.isFeatureEnabled(lead.organization_id))) return { ok: false, message: "Funcțiile AI nu sunt activate pentru agenția ta." };
  const { aiCreditsBlockedMessage } = await import("@/lib/ai/credits/credits.server");
  const blocked = await aiCreditsBlockedMessage(lead.organization_id);
  if (blocked) return { ok: false, message: blocked };
  let messageId: string | null = null;
  if (data.source !== "note") {
    let query = userDb.from("portal_messages").select("id").eq("lead_id", lead.id).eq("organization_id", lead.organization_id).eq("direction", "in");
    if (data.messageId) query = query.eq("id", data.messageId);
    const { data: incoming } = await query.order("sent_at", { ascending: false }).limit(1).maybeSingle();
    if (data.messageId && !incoming) return { ok: false, message: "Mesajul nu este disponibil." };
    messageId = incoming?.id ?? null;
  }
  if (data.source === "note" && !lead.notes?.trim()) return { ok: false, message: "Lead-ul nu are o notă de analizat." };
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  let insightId: string | null = null;
  if (messageId) {
    const { data: old } = await userDb.from("lead_ai_insights").select("id,status,locked_until,updated_at").eq("message_id", messageId).maybeSingle();
    if (old?.status === "processing" && old.locked_until && Date.parse(old.locked_until) > Date.now()) return { ok: false, message: "O analiză este deja în curs pentru acest mesaj." };
    insightId = old?.id ?? null;
    if (old) {
      const { data: claimed } = await supabaseAdmin.from("lead_ai_insights").update({ status: "processing", locked_until: new Date(Date.now() + 300000).toISOString() })
        .eq("id", old.id).eq("updated_at", old.updated_at).eq("status", old.status).select("id");
      if (!claimed?.length) return { ok: false, message: "O analiză este deja în curs pentru acest mesaj." };
    }
  }
  if (!insightId) {
    const { data: created, error } = await supabaseAdmin.from("lead_ai_insights").insert({
      organization_id: lead.organization_id, lead_id: lead.id, message_id: messageId,
      source_kind: data.source, status: "processing", locked_until: new Date(Date.now() + 300000).toISOString(),
    }).select("id").single();
    if (error || !created) return { ok: false, message: "O analiză este deja în curs pentru acest mesaj." };
    insightId = created.id;
  }
  const { processLeadInsight, LEAD_AI_INLINE_RETRY } = await import("./process.server");
  try {
    // Un eșec temporar al furnizorului se reia aici de cel mult trei ori, cu pauze crescătoare.
    const outcome = await processLeadInsight({ ...deps, readDb: userDb }, {
      id: insightId, organization_id: lead.organization_id, lead_id: lead.id, message_id: messageId, source_kind: data.source,
    }, { actorUserId: userId, retry: LEAD_AI_INLINE_RETRY });
    return outcome === "done" ? { ok: true } : { ok: false, message: LEAD_AI_FAILED_MESSAGE };
  } catch (error) {
    await savedOrReported("lead_insight.failed_mark", () => supabaseAdmin.from("lead_ai_insights").update({ status: "failed", locked_until: null, skip_reason: "analysis_failed", updated_at: new Date().toISOString() }).eq("id", insightId), { organizationId: lead.organization_id, userId, retry: true });
    return { ok: false, message: error instanceof Error && error.name === "AiCreditsExhaustedError" ? error.message : LEAD_AI_FAILED_MESSAGE };
  }
}

/** Confirmarea e explicită; RPC-ul tranzacțional blochează lead-ul ca să nu apară cereri duble. */
export async function applyLeadRequestForUser(userDb: UserDb, data: { insightId: string; fields?: string[] | undefined }): Promise<LeadAiOutcome> {
  const { data: row } = await userDb.from("lead_ai_insights").select("id,proposed_changes,changes_applied_at,lead_id").eq("id", data.insightId).maybeSingle();
  if (!row) return { ok: false, message: "Analiza nu este disponibilă." };
  if (row.changes_applied_at) return { ok: true };
  const changes = Array.isArray(row.proposed_changes) ? row.proposed_changes as unknown as { field: keyof ExtractedRequest }[] : [];
  const fields = data.fields ?? changes.map(c => c.field);
  // Se pot confirma doar propunerile stocate și validate, niciodată valori venite de la client.
  const { error } = await userDb.rpc("confirm_lead_ai_request", { _insight: row.id, _fields: fields });
  if (error) return { ok: false, message: "Cererea nu a fost salvată. Confirmă tipul cererii și verifică dreptul de acces." };
  return { ok: true };
}
