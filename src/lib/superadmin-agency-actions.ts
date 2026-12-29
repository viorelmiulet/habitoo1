// Acțiunile SuperAdmin pe o agenție, cu clientul celui care cheamă (accesul îl decide baza de date). Aceleași funcții
// pentru site (clientul din browser) și pentru aplicația de telefon (clientul sesiunii, pe server).
import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/integrations/supabase/types";
import { PLAN_AGENT_LIMITS, type PlanKey } from "@/lib/plans";
import type { SubscriptionTerm } from "@/lib/subscription";

type Db = SupabaseClient<Database>;

/** Schimbă câmpuri ale agenției (de exemplu starea: activă sau suspendată). */
export async function updateAgency(db: Db, id: string, patch: Record<string, unknown>): Promise<void> {
  const { error } = await db.from("organizations").update(patch as never).eq("id", id);
  if (error) throw error;
}

/** Termenul abonamentului; data de expirare o calculează baza de date, din momentul salvării. */
export async function setAgencySubscription(db: Db, id: string, term: SubscriptionTerm | null): Promise<void> {
  const { error } = await db.rpc("set_organization_subscription", { _org: id, _term: term as string });
  if (error) throw error;
}

/** Planul agenției, cu rândul din jurnalul de audit. */
export async function saveAgencyPlan(db: Db, input: { id: string; plan: PlanKey; previous: string }): Promise<void> {
  const { error } = await db.from("organizations").update({ plan: input.plan }).eq("id", input.id);
  if (error) throw error;
  await db.from("audit_logs").insert({ organization_id: input.id, action: "organization.plan_changed", entity: "organizations", entity_id: input.id, old_values: { plan: input.previous }, new_values: { plan: input.plan, agent_limit: PLAN_AGENT_LIMITS[input.plan] } });
}
