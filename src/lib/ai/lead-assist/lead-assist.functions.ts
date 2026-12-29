import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

import { LEAD_AI_FAILED_MESSAGE } from "./schema";

const insightInput = z.object({ insightId: z.string().uuid() });

/** Existing analysis engine, initiated on demand for every source or a saved lead note. */
export const analyzeLeadConversation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ leadId: z.string().uuid(), messageId: z.string().uuid().optional(), source: z.enum(["message", "note", "lead"]).default("lead") }).parse(d))
  .handler(async ({ data, context }): Promise<{ ok: boolean; message?: string }> => {
    const { analyzeLeadForUser } = await import("./manual.server");
    return analyzeLeadForUser(context.supabase, context.userId, data);
  });

/** Regenerează ciorna pentru un mesaj (1 credit). Nu trimite nimic. */
export const regenerateLeadDraft = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => insightInput.parse(d))
  .handler(async ({ data, context }): Promise<{ ok: boolean; message?: string }> => {
    // Vizibilitatea lead-ului se verifică prin RLS-ul apelantului.
    const { data: row } = await context.supabase.from("lead_ai_insights").select("id,organization_id,lead_id,message_id").eq("id", data.insightId).maybeSingle();
    if (!row) return { ok: false, message: "Lead-ul nu este disponibil." };
    const { createLeadAiDeps } = await import("./deps.server");
    const { processLeadInsight, LEAD_AI_INLINE_RETRY } = await import("./process.server");
    const deps = await createLeadAiDeps();
    if (!(await deps.isFeatureEnabled(row.organization_id))) {
      const { aiFeatureDisabledMessage } = await import("@/lib/ai/features/keys");
      return { ok: false, message: aiFeatureDisabledMessage("ai_lead_assist") };
    }
    const { aiCreditsBlockedMessage } = await import("@/lib/ai/credits/credits.server");
    const blocked = await aiCreditsBlockedMessage(row.organization_id);
    if (blocked) return { ok: false, message: blocked };
    try {
      const outcome = await processLeadInsight({ ...deps, readDb: context.supabase }, row, { regenerate: true, actorUserId: context.userId, retry: LEAD_AI_INLINE_RETRY });
      return outcome === "done" ? { ok: true } : { ok: false, message: LEAD_AI_FAILED_MESSAGE };
    } catch {
      return { ok: false, message: LEAD_AI_FAILED_MESSAGE };
    }
  });

/** Confirmation is explicit; the transactional RPC locks the lead to prevent duplicate requests. */
export const applyLeadRequestChanges = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => insightInput.extend({ fields: z.array(z.string()).min(1).max(20).optional() }).parse(d))
  .handler(async ({ data, context }): Promise<{ ok: boolean; message?: string }> => {
    const { applyLeadRequestForUser } = await import("./manual.server");
    return applyLeadRequestForUser(context.supabase, data);
  });
