import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { assertNoActiveImpersonation } from "@/lib/impersonation.functions";
import { subscriptionChoiceSchema, subscriptionResolutionSchema } from "@/lib/subscription-requests";
const summarySchema = z.object({ organizationId: z.string(), organizationName: z.string(), plan: z.string(), activeAgents: z.number(), activeAccounts: z.number().optional(), status: z.string(), legacyPricePlan: z.string().nullable().optional() });
export const getSubscriptionChoices = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const { data, error } = await context.supabase.rpc("subscription_request_summary");
  if (error) throw new Error(error.message);
  const summary = summarySchema.parse(data);
  const { data: requests, error: requestError } = await context.supabase.from("subscription_requests").select("*").eq("organization_id", summary.organizationId).order("requested_at", { ascending: false }).limit(30);
  if (requestError) throw new Error(requestError.message);
  const { subscriptionEmailEvidence } = await import("./subscription-request-email.server");
  const emails = await subscriptionEmailEvidence((requests ?? []).map(r => r.id));
  return { ...summary, requests: (requests ?? []).map(r => ({ ...r, email: emails.get(r.id) ?? null })) };
});
export const submitSubscriptionRequest = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator((input: unknown) => subscriptionChoiceSchema.parse(input)).handler(async ({ data, context }) => {
  await assertNoActiveImpersonation(context.userId);
  const { data: id, error } = await context.supabase.rpc("submit_subscription_request", { _plan: data.plan, _term: data.term, _note: data.note ?? "", _replace: data.replace ?? undefined });
  if (error) throw new Error(error.code === "23505" ? "Există deja o cerere în așteptare. O poți schimba sau anula." : error.message);
  if (id) {
    try {
      const { notifySubscriptionRequest } = await import("./subscription-request-email.server");
      await notifySubscriptionRequest(id, context.userId);
    } catch {
      console.error("[subscription-request] Email notification could not be recorded");
    }
  }
  return { id };
});
export const cancelSubscriptionRequest = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator((input: unknown) => z.object({ requestId: z.string().uuid() }).parse(input)).handler(async ({ data, context }) => {
  await assertNoActiveImpersonation(context.userId);
  const { error } = await context.supabase.rpc("cancel_subscription_request", { _request: data.requestId });
  if (error) throw new Error(error.message);
  return { ok: true };
});
export const listSubscriptionRequests = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const { listSubscriptionRequestsCore } = await import("./subscription-requests.server");
  return listSubscriptionRequestsCore(context.supabase);
});
export const resolveSubscriptionRequest = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator((input: unknown) => subscriptionResolutionSchema.parse(input)).handler(async ({ data, context }) => {
  const { resolveSubscriptionRequestCore } = await import("./subscription-requests.server");
  return resolveSubscriptionRequestCore(context.supabase, context.userId, data);
});
