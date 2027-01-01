// Nucleele cererilor de activare portal din SuperAdmin, chemate de funcțiile site-ului și de aplicația de telefon.
// Cel care cheamă a verificat deja rolul de superadmin în baza de date.
import { isActivationNoticePortal } from "@/lib/portals/activation-notice";
import { isKeyRequestPortal, type NotifyOutcome } from "@/lib/portals/imospot-key-request";
import { getPortalDefinition, portalDisplayName } from "@/lib/portals/registry";
import { CONFIRMATION_REASON_REQUIRED, confirmationNotice } from "@/lib/portals/portal-confirmation";
import { orgPrintedCui } from "@/lib/company-vat";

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
  /** PI2: cerere la un portal cu confirmare: aprobarea activează portalul, respingerea cere motiv. */
  confirmation: boolean;
  /** Denumirea firmei și CUI-ul, ca SuperAdmin să le compare cu confirmarea portalului. */
  legalName: string | null;
  cui: string | null;
};

/** Motivul este obligatoriu la respingerea unei cereri cu confirmarea portalului. */
export function confirmationRejectProblem(confirmation: boolean, status: "approved" | "rejected", reason: string | null | undefined): string | null {
  return confirmation && status === "rejected" && !(reason ?? "").trim() ? CONFIRMATION_REASON_REQUIRED : null;
}

async function loadAdmin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

/** Lista cererilor. Fără `page`, primele 200, ca pe site; cu `page`, o pagină (telefonul). */
export async function listPortalActivationRequestsCore(status: "pending" | "approved" | "rejected" | "all", page?: { offset: number; limit: number }): Promise<PortalActivationRequestRow[]> {
  // PI2: și cererile unui portal ascuns agențiilor își arată numele și modul.
  const { withHiddenPortalCatalog } = await import("@/lib/portal-catalog.server");
  return withHiddenPortalCatalog(() => listRequests(status, page));
}

async function listRequests(status: "pending" | "approved" | "rejected" | "all", page?: { offset: number; limit: number }): Promise<PortalActivationRequestRow[]> {
  const admin = await loadAdmin();

  let query = admin
    .from("portal_activation_requests")
    .select(
      "id, organization_id, portal, status, requested_at, requested_by, resolved_at, rejection_reason, note, provider_notify_required, provider_notified_at, provider_notify_error",
    )
    .order("requested_at", { ascending: false });
  query = page ? query.order("id", { ascending: false }).range(page.offset, page.offset + page.limit - 1) : query.limit(200);
  // Cererile anulate de agenție (PI2) nu apar în lista SuperAdmin.
  query = status !== "all" ? query.eq("status", status) : query.neq("status", "cancelled");

  const { data: rows, error } = await query;
  if (error) throw new Error(error.message);
  const list = rows ?? [];
  if (list.length === 0) return [];

  const orgIds = Array.from(new Set(list.map((r) => r.organization_id)));
  const userIds = Array.from(
    new Set(list.map((r) => r.requested_by).filter((v): v is string => !!v)),
  );
  const [{ data: orgs }, { data: profiles }] = await Promise.all([
    admin.from("organizations").select("id, name, legal_name, cui, company_vat_payer").in("id", orgIds),
    userIds.length > 0
      ? admin.from("profiles").select("id, full_name").in("id", userIds)
      : Promise.resolve({ data: [] as { id: string; full_name: string }[] }),
  ]);
  const orgName = new Map((orgs ?? []).map((o) => [o.id, o.name]));
  const orgById = new Map((orgs ?? []).map((o) => [o.id, o]));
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
    confirmation: getPortalDefinition(r.portal)?.activation === "portal_confirmation",
    legalName: orgById.get(r.organization_id)?.legal_name?.trim() || null,
    cui: orgPrintedCui(orgById.get(r.organization_id)),
  }));
}

/** Marchează o cerere ca aprobată sau respinsă, cu rândul din jurnalul de audit. */
export async function resolvePortalActivationRequestCore(userId: string, data: { requestId: string; status: "approved" | "rejected"; reason?: string | undefined }) {
  const { withHiddenPortalCatalog } = await import("@/lib/portal-catalog.server");
  return withHiddenPortalCatalog(() => resolveRequest(userId, data));
}

async function resolveRequest(userId: string, data: { requestId: string; status: "approved" | "rejected"; reason?: string | undefined }) {
  const admin = await loadAdmin();

  const { data: request } = await admin
    .from("portal_activation_requests")
    .select("id, organization_id, portal, status")
    .eq("id", data.requestId)
    .maybeSingle();
  if (!request) throw new Error(PORTAL_REQUEST_GONE);
  if (request.status !== "pending") throw new Error(PORTAL_REQUEST_RESOLVED);
  const definition = getPortalDefinition(request.portal);
  const confirmation = definition?.activation === "portal_confirmation";
  const reason = data.reason?.trim() || null;
  const problem = confirmationRejectProblem(confirmation, data.status, reason);
  if (problem) throw new Error(problem);

  const { data: changed, error } = await admin
    .from("portal_activation_requests")
    .update({
      status: data.status,
      resolved_by: userId,
      resolved_at: new Date().toISOString(),
      rejection_reason: data.status === "rejected" ? reason : null,
      // Aprobările portalurilor cu cerere de cheie trimit cererea către portal;
      // la cele cu cerere de activare, emailul a plecat deja și starea lui se păstrează.
      ...(isActivationNoticePortal(request.portal)
        ? {}
        : { provider_notify_required: data.status === "approved" && isKeyRequestPortal(request.portal) }),
    } as never)
    .eq("id", request.id)
    .eq("status", "pending")
    .select("id");
  if (error) throw new Error(error.message);
  if (!changed?.length) throw new Error(PORTAL_REQUEST_RESOLVED);

  // PI2: aprobarea unei cereri cu confirmarea portalului activează portalul; dacă activarea eșuează, cererea rămâne în așteptare.
  if (confirmation && data.status === "approved") {
    try {
      const { applyPortalActivationForOrg } = await import("@/lib/portals.functions");
      await applyPortalActivationForOrg({ organizationId: request.organization_id, portalId: request.portal, activated: true, actorId: userId, source: "portal_confirmation" });
    } catch (failure) {
      await admin.from("portal_activation_requests").update({ status: "pending", resolved_by: null, resolved_at: null } as never).eq("id", request.id);
      throw failure;
    }
  }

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

  if (confirmation) {
    // Administratorii agenției află în aplicație; eșecul notificării nu schimbă rezultatul.
    try {
      const notice = confirmationNotice(definition?.display_name ?? request.portal, data.status, reason);
      const { data: roles } = await admin.from("user_roles").select("user_id").eq("organization_id", request.organization_id).eq("role", "agency_admin");
      const ids = [...new Set((roles ?? []).map((row) => row.user_id))];
      if (ids.length > 0) {
        await admin.from("notifications").insert(
          ids.map((id) => ({ organization_id: request.organization_id, user_id: id, type: notice.type, title: notice.title, body: notice.body, link: "/app/settings?tab=portals", created_by: userId })) as never,
        );
      }
    } catch (failure) {
      console.error("[portal-confirmation] agency notice failed", (failure as Error).message);
    }
  }

  let providerNotify: NotifyOutcome | null = null;
  if (data.status === "approved" && isKeyRequestPortal(request.portal)) {
    const { notifyKeyRequest } = await import("@/lib/portals/imospot-key-request.server");
    providerNotify = await notifyKeyRequest(request.id, userId);
  }
  return { ok: true as const, providerNotify };
}
