// Cererile de abonament pentru SuperAdmin: nucleele folosite de pagina de pe site și de aplicația de telefon.
// Rolul îl hotărăște baza de date (`is_superadmin`, apoi RPC-ul), nu cel care cheamă.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { z } from "zod";

import type { Database } from "@/integrations/supabase/types";
import type { subscriptionResolutionSchema } from "@/lib/subscription-requests";

type Db = SupabaseClient<Database>;

export async function listSubscriptionRequestsCore(supabase: Db) {
  const { data: allowed, error: roleError } = await supabase.rpc("is_superadmin");
  if (roleError || !allowed) throw new Error("Acces rezervat superadminului.");
  const { data, error } = await supabase.from("subscription_requests").select("*, organizations(name, legacy_price_plan, plan, subscription_expires_at)").order("requested_at", { ascending: false }).limit(500);
  if (error) throw new Error(error.message);
  const ids = [...new Set((data ?? []).map(r => r.requested_by))];
  const profiles = ids.length ? await supabase.from("profiles").select("id, full_name").in("id", ids) : { data: [], error: null };
  if (profiles.error) throw new Error(profiles.error.message);
  const names = new Map((profiles.data ?? []).map(p => [p.id, p.full_name]));
  const { subscriptionEmailEvidence } = await import("./subscription-request-email.server");
  const emails = await subscriptionEmailEvidence((data ?? []).map(r => r.id));
  return (data ?? []).map(r => ({ ...r, email: emails.get(r.id) ?? null, organizationName: r.organizations?.name ?? "Agenție", legacyPricePlan: r.organizations?.legacy_price_plan ?? null, requestedByName: names.get(r.requested_by) ?? "Administrator agenție" }));
}

/** Activarea sau respingerea: RPC-ul verifică rolul, starea „în așteptare”, limita planului și scrie notificarea agenției. */
export async function resolveSubscriptionRequestCore(supabase: Db, userId: string, data: z.infer<typeof subscriptionResolutionSchema>) {
  const { assertNoActiveImpersonation } = await import("@/lib/impersonation.functions");
  await assertNoActiveImpersonation(userId);
  const { error } = await supabase.rpc("resolve_subscription_request", { _request: data.requestId, _status: data.status, _starts: data.starts, _expires: data.expires, _reason: data.reason });
  if (error) throw new Error(error.message);
  return { ok: true };
}
