/**
 * SuperAdmin → Funcții AI → „Credite”: setările și consumul tuturor agențiilor. Cine cheamă a verificat deja că
 * utilizatorul este superadmin; `db` este clientul lui.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { savedOrReported } from "../reliability/saved";
import { AI_CREDIT_ACTIONS, AI_CREDIT_PLANS, DEFAULT_AI_CREDIT_COSTS, DEFAULT_AI_PLAN_CREDITS, type AiCreditAction, type AiCreditPlan } from "./credits";
import type { AiCreditSettings, AiCreditUsageRow } from "./settings";

type Db = SupabaseClient<Database>;

export async function getAiCreditSettingsCore(db: Db): Promise<AiCreditSettings> {
    const [{ data: plans }, { data: costs }] = await Promise.all([
      db.from("ai_credit_plans").select("plan,monthly_credits"),
      db.from("ai_credit_costs").select("action,credits"),
    ]);
    const out: AiCreditSettings = { plans: { ...DEFAULT_AI_PLAN_CREDITS }, costs: { ...DEFAULT_AI_CREDIT_COSTS } };
    for (const row of plans ?? []) if ((AI_CREDIT_PLANS as readonly string[]).includes(row.plan)) out.plans[row.plan as AiCreditPlan] = row.monthly_credits;
    for (const row of costs ?? []) if ((AI_CREDIT_ACTIONS as readonly string[]).includes(row.action)) out.costs[row.action as AiCreditAction] = row.credits;
    return out;
}

export async function saveAiCreditSettingsCore(db: Db, userId: string, data: AiCreditSettings): Promise<{ ok: true }> {
    const now = new Date().toISOString();
    const { error: planError } = await db.from("ai_credit_plans").upsert(
      AI_CREDIT_PLANS.map((plan) => ({ plan, monthly_credits: data.plans[plan], updated_at: now, updated_by: userId })),
      { onConflict: "plan" },
    );
    if (planError) throw new Error("Creditele pe plan nu au putut fi salvate.");
    const { error: costError } = await db.from("ai_credit_costs").upsert(
      AI_CREDIT_ACTIONS.map((action) => ({ action, credits: data.costs[action], updated_at: now, updated_by: userId })),
      { onConflict: "action" },
    );
    if (costError) throw new Error("Costurile în credite nu au putut fi salvate.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await savedOrReported("audit.credits", () => supabaseAdmin.from("audit_logs").insert({
      actor_id: userId,
      action: "platform.ai_credit_settings_changed",
      entity: "ai_credit_plans",
      new_values: data,
    } as never), {});
    return { ok: true as const };
}

export async function listAiCreditUsageCore(db: Db): Promise<AiCreditUsageRow[]> {
    const { data, error } = await db.rpc("ai_credit_usage_all");
    if (error) throw new Error("Consumul de credite AI nu a putut fi citit.");
    return (data ?? []).map((row) => ({
      organizationId: row.organization_id,
      organizationName: row.organization_name,
      plan: row.plan,
      bonus: row.bonus,
      used: row.used,
      limit: row.credit_limit,
    }));
}
