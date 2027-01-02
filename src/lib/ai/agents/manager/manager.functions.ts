/**
 * Server functions ale Habitoo Manager Agent (Stage 17).
 *
 * Clientul trimite doar cererea în limbaj natural și opțiunile de conținut;
 * actorul (utilizator, agenție, rol) este reconstruit server-side, deci
 * interfața nu poate pretinde altă agenție și nu poate ocoli aprobările.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireActiveOrgAuth } from "@/lib/org-access";
import { AI_MAX_MESSAGE_CHARS } from "../../usage/limits";
import type { AiActor, AiRole } from "../../gateway/types";
import { aiFeatureDisabledMessage, type AiFeatureKey } from "@/lib/ai/features/keys";
import {
  MARKETING_CHANNELS,
  MARKETING_CONTENT_TYPES,
  MARKETING_LENGTHS,
  MARKETING_TONES,
} from "../marketing/channels";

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

export type ManagerTurn = import("./runtime.server").ManagerTurnResult & { conversationId?: string | null };
export type ManagerRun = import("./runtime.server").ManagerRunView;
export type ManagerDecisionResult = import("./runtime.server").ManagerDecision;
const AI_FEATURE: AiFeatureKey = "ai_assistant";

/** Mesajul de indisponibilitate când agenția nu are funcția activată. */
async function aiFeatureBlocked(organizationId: string): Promise<string | null> {
  const { isAiFeatureEnabled } = await import("@/lib/ai/features/features.server");
  return (await isAiFeatureEnabled(organizationId, AI_FEATURE))
    ? null
    : aiFeatureDisabledMessage(AI_FEATURE);
}


const runSchema = z.object({
  request: z.string().min(1).max(AI_MAX_MESSAGE_CHARS),
  propertyIds: z.array(z.string().uuid()).max(5).optional(),
  channel: z.enum(MARKETING_CHANNELS).optional(),
  contentType: z.enum(MARKETING_CONTENT_TYPES).optional(),
  tone: z.enum(MARKETING_TONES).optional(),
  length: z.enum(MARKETING_LENGTHS).optional(),
  /** Fereastra lui Habi: conversația în care se salvează schimbul (null = una nouă). */
  conversationId: z.string().uuid().nullable().optional(),
});

/** Rutează cererea, construiește planul și îl rulează până la aprobare/final. */
export const runManagerPlan = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((data: unknown) => runSchema.parse(data))
  .handler(async ({ data, context }): Promise<ManagerTurn> => {
    const { userId } = context as AuthContext;
    const { managerTurnForUser } = await import("@/lib/ai/assistant/cores.server");
    return managerTurnForUser(userId, data);
  });

/** Aprobă sau respinge acțiunea propusă. Execuția are loc doar la aprobare. */
export const decideManagerPlan = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((data: unknown) =>
    z.object({ runId: z.string().uuid(), approved: z.boolean() }).parse(data),
  )
  .handler(async ({ data, context }): Promise<ManagerDecisionResult> => {
    const { userId } = context as AuthContext;
    const { managerDecisionForUser } = await import("@/lib/ai/assistant/cores.server");
    return managerDecisionForUser(userId, data.runId, data.approved);
  });

/** Planurile proprii, cu starea persistată (supraviețuiesc reîncărcării). */
export const listManagerPlans = createServerFn({ method: "GET" })
  .middleware([requireActiveOrgAuth])
  .handler(async ({ context }): Promise<ManagerRun[]> => {
    const { userId } = context as AuthContext;
    const { managerRunsForUser } = await import("@/lib/ai/assistant/cores.server");
    return managerRunsForUser(userId);
  });

/** Un plan anume, pentru reluare după reîncărcarea paginii. */
export const getManagerPlan = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((data: unknown) => z.object({ runId: z.string().uuid() }).parse(data))
  .handler(async ({ data, context }): Promise<ManagerRun | null> => {
    const { userId } = context as AuthContext;
    const actor = await resolveActor(userId);
    if (!actor) return null;
    if (await aiFeatureBlocked(actor.organizationId)) return null;
    const { getManagerRun } = await import("./runtime.server");
    return getManagerRun(actor, data.runId);
  });
