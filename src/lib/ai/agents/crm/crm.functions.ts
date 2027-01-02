/**
 * Server functions ale CRM Agent (Stage 14).
 *
 * Interfața trimite doar textul utilizatorului; actorul (utilizator, agenție,
 * rol) este reconstruit server-side din baza de date, deci clientul nu poate
 * pretinde altă agenție sau alt rol.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireActiveOrgAuth } from "@/lib/org-access";
import { AI_MAX_MESSAGE_CHARS } from "../../usage/limits";
import type { AiActor, AiRole } from "../../gateway/types";
import { aiFeatureDisabledMessage, type AiFeatureKey } from "@/lib/ai/features/keys";

type AuthContext = { userId: string };

async function loadAdmin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

/** Actorul verificat: agenția și rolul vin din baza de date, nu din request. */
async function resolveActor(userId: string): Promise<AiActor | null> {
  const admin = await loadAdmin();
  const { data: profile } = await admin
    .from("profiles")
    .select("organization_id")
    .eq("id", userId)
    .maybeSingle();
  if (!profile?.organization_id) return null;
  const { data: roles } = await admin.from("user_roles").select("role").eq("user_id", userId);
  const { activeRoles } = await import("@/lib/workspace.server");
  // Rolul de platformă al unui cont care are și agenție contează numai în spațiul platformei (DU1).
  const list = await activeRoles(userId, (roles ?? []).map((row) => String(row.role)));
  const role: AiRole = list.includes("superadmin")
    ? "superadmin"
    : list.includes("agency_admin") || list.includes("admin")
      ? "admin"
      : "agent";
  return { userId, organizationId: profile.organization_id, role };
}

export type CrmAgentTurn = import("./runtime.server").CrmTurnResult & { conversationId?: string | null };
export type CrmAgentRun = import("./runtime.server").CrmRunView;
const AI_FEATURE: AiFeatureKey = "ai_assistant";

/** Mesajul de indisponibilitate când agenția nu are funcția activată. */
async function aiFeatureBlocked(organizationId: string): Promise<string | null> {
  const { isAiFeatureEnabled } = await import("@/lib/ai/features/features.server");
  return (await isAiFeatureEnabled(organizationId, AI_FEATURE))
    ? null
    : aiFeatureDisabledMessage(AI_FEATURE);
}


const askSchema = z.object({
  question: z.string().min(1).max(AI_MAX_MESSAGE_CHARS),
  leadId: z.string().uuid().nullable().optional(),
  contactId: z.string().uuid().nullable().optional(),
  /** Fereastra lui Habi: conversația în care se salvează schimbul (null = una nouă). */
  conversationId: z.string().uuid().nullable().optional(),
});

/** Întreabă CRM Agent. Nicio dată CRM nu se modifică în acest apel. */
export const askCrmAgent = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((data: unknown) => askSchema.parse(data))
  .handler(async ({ data, context }): Promise<CrmAgentTurn> => {
    const { userId } = context as AuthContext;
    const { crmTurnForUser } = await import("@/lib/ai/assistant/cores.server");
    return crmTurnForUser(userId, data);
  });

export type CrmAgentDecision = { ok: true; run: CrmAgentRun } | { ok: false; message: string };

/** Aprobă sau respinge acțiunea propusă. Execuția are loc doar la aprobare. */
export const decideCrmAction = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((data: unknown) =>
    z.object({ runId: z.string().uuid(), approved: z.boolean() }).parse(data),
  )
  .handler(async ({ data, context }): Promise<CrmAgentDecision> => {
    const { userId } = context as AuthContext;
    const { crmDecisionForUser } = await import("@/lib/ai/assistant/cores.server");
    return crmDecisionForUser(userId, data.runId, data.approved, (context as { supabase?: unknown }).supabase);
  });

/** HP1 — ce au răspuns portalurile la o publicare sau o retragere aprobată. `pending` = încă în lucru. */
export const readPortalActionOutcome = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((data: unknown) => z.object({ runId: z.string().uuid() }).parse(data))
  .handler(async ({ data, context }): Promise<{ pending: boolean; texts: string[] }> => {
    const { userId } = context as AuthContext;
    const { portalOutcomesForUser } = await import("@/lib/ai/assistant/cores.server");
    return portalOutcomesForUser(userId, { runId: data.runId });
  });

/** Rulările proprii ale CRM Agent, cu starea persistată. */
export const listCrmAgentRuns = createServerFn({ method: "GET" })
  .middleware([requireActiveOrgAuth])
  .handler(async ({ context }): Promise<CrmAgentRun[]> => {
    const { userId } = context as AuthContext;
    const { crmRunsForUser } = await import("@/lib/ai/assistant/cores.server");
    return crmRunsForUser(userId);
  });
