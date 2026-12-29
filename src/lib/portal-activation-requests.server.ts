// Nucleele cererilor de activare portal din SuperAdmin, chemate de funcțiile site-ului și de aplicația de telefon.
// Cel care cheamă a verificat deja rolul de superadmin în baza de date.
import { isActivationNoticePortal } from "@/lib/portals/activation-notice";
import { isKeyRequestPortal, type NotifyOutcome } from "@/lib/portals/imospot-key-request";
import { portalDisplayName } from "@/lib/portals/registry";

export const PORTAL_REQUEST_GONE = "Cererea nu a fost găsită.";
export const PORTAL_REQUEST_RESOLVED = "Cererea a fost deja rezolvată.";

export type PortalActivationRequestRow = {
  id: string;
  organizationId: string;
  organizationName: string;
  portalId: string;
  portalName: string;
  status: "pending" | "approved" | "rejected";
  requestedAt: string;
  requestedByName: string | null;
  resolvedAt: string | null;
  rejectionReason: string | null;
  note: string | null;
  providerNotifyRequired: boolean;
  providerNotifiedAt: string | null;
  providerNotifyError: string | null;
};

async function loadAdmin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

/** Lista cererilor. Fără `page`, primele 200, ca pe site; cu `page`, o pagină (telefonul). */
export async function listPortalActivationRequestsCore(status: "pending" | "approved" | "rejected" | "all", page?: { offset: number; limit: number }): Promise<PortalActivationRequestRow[]> {
  const admin = await loadAdmin();

  let query = admin
    .from("portal_activation_requests")
    .select(
      "id, organization_id, portal, status, requested_at, requested_by, resolved_at, rejection_reason, note, provider_notify_required, provider_notified_at, provider_notify_error",
    )
    .order("requested_at", { ascending: false });
  query = page ? query.order("id", { ascending: false }).range(page.offset, page.offset + page.limit - 1) : query.limit(200);
  if (status !== "all") query = query.eq("status", status);

  const { data: rows, error } = await query;
  if (error) throw new Error(error.message);
  const list = rows ?? [];
  if (list.length === 0) return [];

  const orgIds = Array.from(new Set(list.map((r) => r.organization_id)));
  const userIds = Array.from(
    new Set(list.map((r) => r.requested_by).filter((v): v is string => !!v)),
  );
  const [{ data: orgs }, { data: profiles }] = await Promise.all([
    admin.from("organizations").select("id, name").in("id", orgIds),
    userIds.length > 0
      ? admin.from("profiles").select("id, full_name").in("id", userIds)
      : Promise.resolve({ data: [] as { id: string; full_name: string }[] }),
  ]);
  const orgName = new Map((orgs ?? []).map((o) => [o.id, o.name]));
  const userName = new Map((profiles ?? []).map((p) => [p.id, p.full_name]));

  return list.map((r) => ({
    id: r.id,
    organizationId: r.organization_id,
    organizationName: orgName.get(r.organization_id) ?? "Agenție",
    portalId: r.portal,
    portalName: portalDisplayName(r.portal),
    status: r.status as "pending" | "approved" | "rejected",
    requestedAt: r.requested_at,
    requestedByName: r.requested_by ? (userName.get(r.requested_by) ?? null) : null,
    resolvedAt: r.resolved_at,
    rejectionReason: r.rejection_reason,
    note: r.note,
    providerNotifyRequired: r.provider_notify_required === true,
    providerNotifiedAt: r.provider_notified_at,
    providerNotifyError: r.provider_notify_error,
  }));
}

/** Marchează o cerere ca aprobată sau respinsă, cu rândul din jurnalul de audit. */
export async function resolvePortalActivationRequestCore(userId: string, data: { requestId: string; status: "approved" | "rejected"; reason?: string | undefined }) {
  const admin = await loadAdmin();

  const { data: request } = await admin
    .from("portal_activation_requests")
    .select("id, organization_id, portal, status")
    .eq("id", data.requestId)
    .maybeSingle();
  if (!request) throw new Error(PORTAL_REQUEST_GONE);
  if (request.status !== "pending") throw new Error(PORTAL_REQUEST_RESOLVED);

  const { error } = await admin
    .from("portal_activation_requests")
    .update({
      status: data.status,
      resolved_by: userId,
      resolved_at: new Date().toISOString(),
      rejection_reason: data.status === "rejected" ? (data.reason ?? null) : null,
      // Aprobările portalurilor cu cerere de cheie trimit cererea către portal;
      // la cele cu cerere de activare, emailul a plecat deja și starea lui se păstrează.
      ...(isActivationNoticePortal(request.portal)
        ? {}
        : { provider_notify_required: data.status === "approved" && isKeyRequestPortal(request.portal) }),
    } as never)
    .eq("id", request.id);
  if (error) throw new Error(error.message);

  await admin.from("audit_logs").insert({
    organization_id: request.organization_id,
    actor_id: userId,
    action:
      data.status === "approved"
        ? "portal.activation_request_approved"
        : "portal.activation_request_rejected",
    entity: "portal_activation_requests",
    entity_id: request.id,
    old_values: { status: "pending" },
    new_values: { status: data.status, reason: data.reason ?? null, portal: request.portal },
    created_by: userId,
  } as never);

  let providerNotify: NotifyOutcome | null = null;
  if (data.status === "approved" && isKeyRequestPortal(request.portal)) {
    const { notifyKeyRequest } = await import("@/lib/portals/imospot-key-request.server");
    providerNotify = await notifyKeyRequest(request.id, userId);
  }
  return { ok: true as const, providerNotify };
}
