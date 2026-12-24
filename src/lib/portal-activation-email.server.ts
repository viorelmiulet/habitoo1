import { notifyPlatformInbox } from "./platform-request-email.server";
import {
  PORTAL_REQUEST_EMAIL_ACTION,
  PORTAL_SELF_ACTIVATION_EMAIL_ACTION,
  portalActivationRequestEmail,
  portalSelfActivationEmail,
  type PortalEmailPerson,
} from "./portal-activation-email";
import type { NotifyOutcome } from "./portals/imospot-key-request";

async function loadAdmin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}
type Admin = Awaited<ReturnType<typeof loadAdmin>>;

export async function agencyName(db: Admin, organizationId: string) {
  const { data } = await db.from("organizations").select("name").eq("id", organizationId).maybeSingle();
  return data?.name?.trim() || "Agenție";
}

/** Numele din profil; emailul din profil sau, când lipsește, din contul de autentificare. */
export async function person(db: Admin, userId: string | null): Promise<PortalEmailPerson> {
  if (!userId) return { name: null, email: null };
  const { data: profile } = await db.from("profiles").select("full_name, email").eq("id", userId).maybeSingle();
  let email = profile?.email ?? null;
  if (!email) {
    try {
      email = (await db.auth.admin.getUserById(userId)).data.user?.email ?? null;
    } catch {
      email = null;
    }
  }
  return { name: profile?.full_name ?? null, email };
}

/**
 * Anunță căsuța platformei despre cererea de activare tocmai creată de server pentru agenția sesiunii.
 * Cererea se citește aici după id-ul ei; din browser nu vine nimic. Nu aruncă: cererea rămâne făcută.
 */
export async function notifyPortalActivationRequest(input: { requestId: string; portalName: string; providerNotify: NotifyOutcome | null }) {
  try {
    const db = await loadAdmin();
    const { data: request } = await db
      .from("portal_activation_requests")
      .select("id, organization_id, status, note, requested_at, requested_by")
      .eq("id", input.requestId)
      .maybeSingle();
    if (!request) return null;
    const [agency, requester] = await Promise.all([agencyName(db, request.organization_id), person(db, request.requested_by)]);
    const email = portalActivationRequestEmail({
      id: request.id,
      portalName: input.portalName,
      agencyName: agency,
      requester,
      note: request.note,
      auto: request.status === "approved",
      providerNotify: input.providerNotify,
      requestedAt: request.requested_at ?? new Date().toISOString(),
    });
    return await notifyPlatformInbox(email.data, {
      idempotencyKey: email.idempotencyKey,
      replyTo: email.replyTo,
      audit: { entity: "portal_activation_requests", entityId: request.id, action: PORTAL_REQUEST_EMAIL_ACTION, actorId: request.requested_by, organizationId: request.organization_id },
    });
  } catch {
    console.error("[portal-activation] Request email notification failed");
    return null;
  }
}

/** Anunță căsuța platformei că agenția și-a activat singură un portal. Nu aruncă: activarea rămâne făcută. */
export async function notifyPortalSelfActivation(input: { organizationId: string; portalId: string; portalName: string; actorId: string }) {
  try {
    const db = await loadAdmin();
    const at = new Date().toISOString();
    const [{ data: connection }, agency, actor] = await Promise.all([
      db.from("portal_connections").select("id").eq("organization_id", input.organizationId).eq("portal", input.portalId).maybeSingle(),
      agencyName(db, input.organizationId),
      person(db, input.actorId),
    ]);
    const connectionId = connection?.id ?? input.organizationId;
    const email = portalSelfActivationEmail({ connectionId, portalName: input.portalName, agencyName: agency, actor, at });
    return await notifyPlatformInbox(email.data, {
      idempotencyKey: email.idempotencyKey,
      replyTo: email.replyTo,
      audit: { entity: "portal_connections", entityId: connectionId, action: PORTAL_SELF_ACTIVATION_EMAIL_ACTION, actorId: input.actorId, organizationId: input.organizationId },
    });
  } catch {
    console.error("[portal-activation] Self-activation email notification failed");
    return null;
  }
}
