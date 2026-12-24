import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { notifyPlatformInbox } from "./platform-request-email.server";
import { REGISTRATION_EMAIL_ACTION, registrationEmail } from "./registration-request-email";

/**
 * Anunță căsuța platformei despre cererea de înscriere în așteptare a utilizatorului sesiunii.
 * Cererea se citește aici, cu clientul utilizatorului (RLS) și doar după `user_id`; fără cerere în așteptare nu pleacă nimic.
 */
export async function notifyRegistrationRequest(db: SupabaseClient<Database>, userId: string) {
  const { data: request, error } = await db
    .from("agency_registration_requests")
    .select("id, updated_at, agency_name, legal_name, cui, trade_registry_number, full_name, phone, email, requested_plan, requested_term, anaf_status, anaf_inactive_since, anaf_verified_at")
    .eq("user_id", userId)
    .eq("status", "pending")
    .maybeSingle();
  if (error || !request) return null;
  const email = registrationEmail(request);
  return notifyPlatformInbox(email.data, {
    idempotencyKey: email.idempotencyKey,
    replyTo: email.replyTo,
    audit: { entity: "agency_registration_requests", entityId: request.id, action: REGISTRATION_EMAIL_ACTION, actorId: userId, organizationId: null },
  });
}
