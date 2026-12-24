/**
 * Cereri de activare portal.
 *
 * Fluxul are două capete strict separate:
 *  - administratorul agenției vede DOAR catalogul de portaluri + statusul
 *    agenției lui și poate trimite o cerere de activare (fără nicio
 *    configurare, fără credențiale);
 *  - Superadminul vede cererile, le aprobă (activând portalul din ecranul
 *    existent) sau le respinge cu motiv opțional.
 *
 * Totul este verificat server-side și jurnalizat în `audit_logs`.
 */
import { homedirectKeyMissing } from "@/lib/portals/homedirect/config";
import { oferaConfigured } from "@/lib/portals/ofera/config";
import { zupConfigured } from "@/lib/portals/zup/config";
import { houseraConfigured, houseraOAuthInfo, type HouseraOAuthInfo } from "@/lib/portals/housera/config";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireActiveOrgAuth } from "@/lib/org-access";
import {
  agencySettingsPortals,
  derivePortalConnectionStatus,
  getPortalDefinition,
  portalActivationMode,
  type PortalActivationMode,
  type PortalConnectionStatus,
  isPortalCovered,
  portalDisplayName,
} from "@/lib/portals/registry";
import { facebookCatalogState } from "@/lib/facebook-catalog-status";
import {
  KEY_REQUEST_PORTAL_IDS,
  KEY_REQUEST_PORTALS,
  isKeyRequestPortal,
  imospotSettingsSchema,
  missingImospotFields,
  type ImospotSettings,
  type NotifyOutcome,
} from "@/lib/portals/imospot-key-request";
import {
  ACTIVATION_NOTICE_PORTALS,
  ACTIVATION_NOTICE_PORTAL_IDS,
  activationNoticeSettingsSchema,
  isActivationNoticePortal,
  type ActivationNoticeSettings,
} from "@/lib/portals/activation-notice";

type AuthContext = {
  supabase: {
    rpc: (fn: string) => PromiseLike<{ data: unknown; error: unknown }>;
    from: (table: string) => {
      select: (cols: string) => {
        eq: (
          col: string,
          value: string,
        ) => {
          maybeSingle: () => PromiseLike<{ data: { organization_id: string | null } | null }>;
        };
      };
    };
  };
  userId: string;
};

async function loadAdmin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

async function requireSuperadmin(context: AuthContext): Promise<void> {
  const { data } = await context.supabase.rpc("is_superadmin");
  if (data !== true) {
    throw new Error("Acces refuzat: doar Superadmin poate rezolva cererile de activare.");
  }
}

/** Agenția vine din sesiune, niciodată din input, și doar pentru agency_admin. */
export async function requireOrgAdminOrg(context: AuthContext): Promise<string> {
  const { data: isOrgAdmin } = await context.supabase.rpc("is_org_admin");
  if (isOrgAdmin !== true) {
    throw new Error(
      "Acces refuzat: doar administratorul agenției poate cere activarea unui portal.",
    );
  }
  const { data: profile } = await context.supabase
    .from("profiles")
    .select("organization_id")
    .eq("id", context.userId)
    .maybeSingle();
  if (!profile?.organization_id) throw new Error("Contul nu este asociat unei agenții.");
  return profile.organization_id;
}

export type AgencyPortalCatalogItem = {
  id: string;
  displayName: string;
  description: string;
  availability: string;
  activated: boolean;
  activation: PortalActivationMode;
  connectionStatus: PortalConnectionStatus;
  request: {
    id: string;
    status: "pending" | "approved" | "rejected";
    requestedAt: string;
    rejectionReason: string | null;
  } | null;
  /** Doar la portalurile cu cerere pe email (cheie sau activare): câmpurile firmei lipsă. */
  companyDataMissing: string[];
  zupConfigured?: boolean;
  zupConnected?: boolean;
  houseraConfigured?: boolean;
  houseraConnected?: boolean;
  houseraOAuth?: HouseraOAuthInfo | null;
};

/** Catalogul platformei, cu statusul agenției din sesiune. READ-ONLY. */
export const getAgencyPortalCatalog = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .handler(async ({ context }): Promise<AgencyPortalCatalogItem[]> => {
    const organizationId = await requireOrgAdminOrg(context as unknown as AuthContext);
    const admin = await loadAdmin();

    const [{ data: connections }, { data: requests }, { data: catalogTokens }, { data: catalogLogs }] = await Promise.all([
      admin
        .from("portal_connections")
        .select("portal, activated, external_account_id, portal_credentials_encrypted, last_sync_error, last_sync_status, settings")
        .eq("organization_id", organizationId),
      admin
        .from("portal_activation_requests")
        .select("id, portal, status, requested_at, rejection_reason")
        .eq("organization_id", organizationId)
        .order("requested_at", { ascending: false }),
      admin
        .from("site_feed_tokens")
        .select("id")
        .eq("organization_id", organizationId)
        .in("scope", ["site", "facebook_catalog"])
        .is("revoked_at", null)
        .limit(1),
      admin
        .from("site_feed_access_logs")
        .select("status, token_prefix, created_at")
        .eq("organization_id", organizationId)
        .eq("endpoint", "catalog.facebook")
        .gte("created_at", new Date(Date.now() - 48 * 3600 * 1000).toISOString())
        .order("created_at", { ascending: false })
        .limit(20),
    ]);

    const activated = new Set(
      (connections ?? []).filter((c) => c.activated === true).map((c) => c.portal),
    );
    type RequestRow = {
      id: string;
      portal: string;
      status: string;
      requested_at: string;
      rejection_reason: string | null;
    };
    const latest = new Map<string, RequestRow>();
    for (const row of requests ?? []) {
      if (!latest.has(row.portal)) latest.set(row.portal, row);
    }

    const rows = new Map((connections ?? []).map((c) => [c.portal, c]));
    const keyMissing = new Map<string, string[]>();
    for (const portal of [...KEY_REQUEST_PORTAL_IDS, ...ACTIVATION_NOTICE_PORTAL_IDS]) {
      const req = latest.get(portal);
      if (!req || req.status === "rejected" || activated.has(portal)) continue;
      const { loadImospotCompanyData } = await import("@/lib/portals/imospot-key-request.server");
      const { data: reqRow } = await admin
        .from("portal_activation_requests")
        .select("requested_by")
        .eq("id", req.id)
        .maybeSingle();
      keyMissing.set(
        portal,
        missingImospotFields(await loadImospotCompanyData(organizationId, reqRow?.requested_by ?? null)),
      );
    }
    return agencySettingsPortals().map((p) => {
      const req = latest.get(p.id);
      const row = rows.get(p.id);
      const catalogStatus = p.id === "facebook_catalog"
        ? facebookCatalogState({
            hasToken: (catalogTokens ?? []).length > 0,
            logs: (catalogLogs ?? []).map((log) => ({
              status: log.status,
              tokenPrefix: log.token_prefix,
              createdAt: log.created_at,
            })),
          })
        : null;
      return {
        ...(p.id === "housera" ? { houseraConfigured: houseraConfigured(process.env), houseraConnected: Boolean(row?.portal_credentials_encrypted), houseraOAuth: houseraOAuthInfo((row as { settings?: unknown } | undefined)?.settings) } : {}),
        ...(p.id === "zup" ? { zupConfigured: zupConfigured(process.env), zupConnected: Boolean(row?.portal_credentials_encrypted) } : {}),
        companyDataMissing: keyMissing.get(p.id) ?? [],
        activation: portalActivationMode(p.id),
        connectionStatus: catalogStatus ?? derivePortalConnectionStatus({
          definition: p,
          activated: row?.activated === true,
          externalAccountId: row?.external_account_id ?? null,
          hasPortalCredential: Boolean(row?.portal_credentials_encrypted),
          hasOAuthTokens: Boolean(row?.portal_credentials_encrypted),
          serverKeyMissing: homedirectKeyMissing(p.id) || (p.id === "ofera" && !oferaConfigured(process.env)) || (p.id === "zup" && !zupConfigured(process.env)) || (p.id === "vumsi" && !process.env["VUMSI_API_KEY"]?.trim()),
          lastError: row?.last_sync_error ?? null,
          lastSyncStatus: row?.last_sync_status ?? null,
        }),
        id: p.id,
        displayName: portalDisplayName(p.id),
        description: p.description,
        availability: p.status,
        activated: p.id === "facebook_catalog" ? (catalogTokens ?? []).length > 0 : activated.has(p.id),
        request: req
          ? {
              id: req.id,
              status: req.status as "pending" | "approved" | "rejected",
              requestedAt: req.requested_at,
              rejectionReason: req.rejection_reason ?? null,
            }
          : null,
      };
    });
  });

/** Nucleul cererii de activare, pentru agenția din sesiune. */
export async function requestPortalActivationForSession(
  context: AuthContext,
  data: { portalId: string; note?: string | undefined },
) {
    const organizationId = await requireOrgAdminOrg(context);
    const definition = getPortalDefinition(data.portalId);
    if (!definition) throw new Error("Portal necunoscut.");
    // Portalurile acoperite de o altă integrare nu se activează separat.
    if (isPortalCovered(data.portalId)) throw new Error("Portal necunoscut.");
    // Portalurile self-service se activează direct, fără cerere.
    if (portalActivationMode(definition.id) === "self_service") {
      throw new Error("Acest portal se activează direct, fără cerere.");
    }

    const admin = await loadAdmin();

    const { data: connection } = await admin
      .from("portal_connections")
      .select("activated")
      .eq("organization_id", organizationId)
      .eq("portal", definition.id)
      .maybeSingle();
    if (connection?.activated === true) {
      throw new Error("Portalul este deja activat pentru agenția ta.");
    }

    const isImospot = isKeyRequestPortal(definition.id);
    // Portalurile cu cerere de activare pe email: cererea rămâne în așteptare până la aprobarea SuperAdmin.
    const isNotice = isActivationNoticePortal(definition.id);
    const { data: existing } = await admin
      .from("portal_activation_requests")
      .select("id")
      .eq("organization_id", organizationId)
      .eq("portal", definition.id)
      .in("status", isImospot ? ["pending", "approved"] : ["pending"])
      .limit(1)
      .maybeSingle();
    if (existing) {
      if (isImospot) {
        // Cerere anterioară (inclusiv pending, din fluxul vechi): același mecanism de retry.
        const { retryPendingKeyRequests } = await import("@/lib/portals/imospot-key-request.server");
        await retryPendingKeyRequests(organizationId, context.userId, definition.id as "imospot" | "vdi");
      } else if (isNotice) {
        // Aceeași cerere, netrimisă încă (destinatar sau date lipsă): o singură trimitere, fără dubluri.
        const { notifyActivationNotice } = await import("@/lib/portals/activation-notice.server");
        try {
          await notifyActivationNotice(existing.id, context.userId);
        } catch (e) {
          console.error(`[${definition.id}] activation notice failed`, (e as Error).message);
        }
      }
      return { ok: true as const, alreadyPending: true as const };
    }

    const nowIso = new Date().toISOString();
    const { data: inserted, error } = await admin
      .from("portal_activation_requests")
      .insert({
        organization_id: organizationId,
        portal: definition.id,
        status: isImospot ? "approved" : "pending",
        requested_by: context.userId,
        note: data.note ?? null,
        ...(isImospot
          ? { resolved_at: nowIso, resolved_by: null, provider_notify_required: true }
          : isNotice
            ? { provider_notify_required: true }
            : {}),
      } as never)
      .select("id")
      .maybeSingle();
    if (error) throw new Error(error.message);

    const [{ data: org }, { data: profile }] = await Promise.all([
      admin.from("organizations").select("name").eq("id", organizationId).maybeSingle(),
      admin.from("profiles").select("full_name").eq("id", context.userId).maybeSingle(),
    ]);

    let providerNotify: NotifyOutcome | null = null;
    if (isImospot && inserted?.id) {
      const { notifyKeyRequest } = await import("@/lib/portals/imospot-key-request.server");
      try {
        providerNotify = await notifyKeyRequest(inserted.id, context.userId);
      } catch (e) {
        console.error(`[${definition.id}] auto notify failed`, (e as Error).message);
      }
    } else if (isNotice && inserted?.id) {
      const { notifyActivationNotice } = await import("@/lib/portals/activation-notice.server");
      try {
        providerNotify = await notifyActivationNotice(inserted.id, context.userId);
      } catch (e) {
        console.error(`[${definition.id}] activation notice failed`, (e as Error).message);
      }
    }

    // Notificare pentru toți superadminii, în clopoțelul existent.
    const { data: supers } = await admin
      .from("user_roles")
      .select("user_id")
      .eq("role", "superadmin");
    const uniqueSupers = Array.from(new Set((supers ?? []).map((r) => r.user_id)));
    if (uniqueSupers.length > 0) {
      await admin.from("notifications").insert(
        uniqueSupers.map((userId) => ({
          organization_id: null,
          user_id: userId,
          type: isImospot ? "portal_activation_auto" : "portal_activation_request",
          title: isImospot
            ? `${definition.display_name} activat automat`
            : `Cerere activare ${definition.display_name}`,
          body: isImospot
            ? `${definition.display_name} activat automat pentru ${org?.name ?? "o agenție"}; cererea a fost trimisă.`
            : `${org?.name ?? "O agenție"} a cerut activarea portalului ${definition.display_name} (${profile?.full_name ?? "administrator agenție"}).`,
          link: "/superadmin/portals",
          created_by: context.userId,
        })) as never,
      );
    }

    await admin.from("audit_logs").insert({
      organization_id: organizationId,
      actor_id: context.userId,
      action: isImospot ? "portal.activation_request_auto_approved" : "portal.activation_requested",
      entity: "portal_activation_requests",
      entity_id: inserted?.id ?? null,
      new_values: {
        portal: definition.id,
        status: isImospot ? "approved" : "pending",
        note: data.note ?? null,
      },
      created_by: context.userId,
    } as never);

    // Email în căsuța platformei, doar pentru cererea nouă; nu aruncă și nu schimbă rezultatul cererii.
    if (inserted?.id) {
      const { notifyPortalActivationRequest } = await import("@/lib/portal-activation-email.server");
      await notifyPortalActivationRequest({ requestId: inserted.id, portalName: definition.display_name, providerNotify });
    }

    return { ok: true as const, alreadyPending: false as const, providerNotify };
}

/** Trimite o cerere de activare. Nu activează nimic: doar notifică Superadminul. */
export const requestPortalActivation = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((input: unknown) =>
    z
      .object({ portalId: z.string().min(1).max(40), note: z.string().max(500).optional() })
      .parse(input),
  )
  .handler(async ({ data, context }) => requestPortalActivationForSession(context as unknown as AuthContext, data));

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

/** Lista cererilor pentru Superadmin. */
export const listPortalActivationRequests = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((input: unknown) =>
    z
      .object({ status: z.enum(["pending", "approved", "rejected", "all"]).default("pending") })
      .parse(input ?? {}),
  )
  .handler(async ({ data, context }): Promise<PortalActivationRequestRow[]> => {
    await requireSuperadmin(context as unknown as AuthContext);
    const admin = await loadAdmin();

    let query = admin
      .from("portal_activation_requests")
      .select(
        "id, organization_id, portal, status, requested_at, requested_by, resolved_at, rejection_reason, note, provider_notify_required, provider_notified_at, provider_notify_error",
      )
      .order("requested_at", { ascending: false })
      .limit(200);
    if (data.status !== "all") query = query.eq("status", data.status);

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
  });

/** Marchează o cerere ca aprobată sau respinsă (Superadmin). */
export const resolvePortalActivationRequest = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        requestId: z.string().uuid(),
        status: z.enum(["approved", "rejected"]),
        reason: z.string().max(500).optional(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    await requireSuperadmin(context as unknown as AuthContext);
    const admin = await loadAdmin();

    const { data: request } = await admin
      .from("portal_activation_requests")
      .select("id, organization_id, portal, status")
      .eq("id", data.requestId)
      .maybeSingle();
    if (!request) throw new Error("Cererea nu a fost găsită.");
    if (request.status !== "pending") throw new Error("Cererea a fost deja rezolvată.");

    const { error } = await admin
      .from("portal_activation_requests")
      .update({
        status: data.status,
        resolved_by: context.userId,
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
      actor_id: context.userId,
      action:
        data.status === "approved"
          ? "portal.activation_request_approved"
          : "portal.activation_request_rejected",
      entity: "portal_activation_requests",
      entity_id: request.id,
      old_values: { status: "pending" },
      new_values: { status: data.status, reason: data.reason ?? null, portal: request.portal },
      created_by: context.userId,
    } as never);

    let providerNotify: NotifyOutcome | null = null;
    if (data.status === "approved" && isKeyRequestPortal(request.portal)) {
      const { notifyKeyRequest } = await import("@/lib/portals/imospot-key-request.server");
      providerNotify = await notifyKeyRequest(request.id, context.userId);
    }
    return { ok: true as const, providerNotify };
  });

export class PortalAccessError extends Error {
  readonly status = 403;
}

/**
 * Activare self-service din grila agenției: doar adminul agenției, pentru agenția lui,
 * doar portalurile `self_service`/`oauth` din registru. Refolosește activarea din Superadmin
 * (`applyPortalActivationForOrg`) și, la La Cheie, înregistrarea agenției.
 */
export async function selfActivatePortalForSession(
  context: AuthContext,
  input: { portalId: string; organizationId?: string },
): Promise<{ ok: boolean; alreadyActive: boolean; error: string | null }> {
  let organizationId: string;
  try {
    organizationId = await requireOrgAdminOrg(context);
  } catch {
    throw new PortalAccessError("Acces refuzat: doar administratorul agenției poate activa portaluri.");
  }
  if (input.organizationId && input.organizationId !== organizationId) {
    throw new PortalAccessError("Acces refuzat: poți activa portaluri doar pentru agenția ta.");
  }
  const definition = getPortalDefinition(input.portalId);
  if (!definition || isPortalCovered(input.portalId)) throw new Error("Portal necunoscut.");
  const mode = portalActivationMode(definition.id);
  if (mode !== "self_service" && mode !== "oauth") {
    throw new PortalAccessError("Acest portal se activează doar cu aprobarea echipei Habitoo.");
  }

  const admin = await loadAdmin();
  const { data: row } = await admin
    .from("portal_connections")
    .select("id, activated, last_sync_error")
    .eq("organization_id", organizationId)
    .eq("portal", definition.id)
    .maybeSingle();
  if (row?.activated === true && !row.last_sync_error) {
    return { ok: true, alreadyActive: true, error: null };
  }

  if (definition.id === "lacheie") {
    const { runLaCheieAgencyActivation } = await import("@/lib/portals/lacheie.functions");
    try {
      await runLaCheieAgencyActivation(context as never, organizationId);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Activarea La Cheie a eșuat.";
      // Pasul extern a eșuat: portalul apare „Eroare”, fără trimiteri reale.
      await admin
        .from("portal_connections")
        .update({
          activated: true,
          last_sync_status: "error",
          last_sync_error: message.slice(0, 500),
          updated_by: context.userId,
        } as never)
        .eq("organization_id", organizationId)
        .eq("portal", definition.id);
      await writeSelfActivationAudit(organizationId, context.userId, definition.id, false);
      return { ok: false, alreadyActive: false, error: message };
    }
  }

  const { applyPortalActivationForOrg } = await import("@/lib/portals.functions");
  await applyPortalActivationForOrg({
    organizationId,
    portalId: definition.id,
    activated: true,
    actorId: context.userId,
    source: "self_service",
  });
  await writeSelfActivationAudit(organizationId, context.userId, definition.id, true);
  // Email în căsuța platformei, doar după o activare reușită; nu aruncă.
  const { notifyPortalSelfActivation } = await import("@/lib/portal-activation-email.server");
  await notifyPortalSelfActivation({ organizationId, portalId: definition.id, portalName: definition.display_name, actorId: context.userId });
  return { ok: true, alreadyActive: false, error: null };
}

async function writeSelfActivationAudit(
  organizationId: string,
  actorId: string,
  portal: string,
  success: boolean,
) {
  const admin = await loadAdmin();
  await admin.from("audit_logs").insert({
    organization_id: organizationId,
    actor_id: actorId,
    action: "portal.self_activated",
    entity: "portal_connections",
    new_values: { portal, success, source: "self_service", at: new Date().toISOString() },
    created_by: actorId,
  } as never);
}

export const selfActivatePortal = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((input: unknown) =>
    z
      .object({ portalId: z.string().min(1).max(40), organizationId: z.string().uuid().optional() })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    try {
      return await selfActivatePortalForSession(context as unknown as AuthContext, data);
    } catch (error) {
      if (error instanceof PortalAccessError) {
        const { setResponseStatus } = await import("@tanstack/react-start/server");
        setResponseStatus(403);
      }
      throw error;
    }
  });

/** Retrimiterea cererii de cheie către Imospot (Superadmin, cu confirmare în UI). */
export const resendImospotKeyRequest = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((input: unknown) => z.object({ requestId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }): Promise<NotifyOutcome> => {
    await requireSuperadmin(context as unknown as AuthContext);
    const { resendProviderRequest } = await import("@/lib/portals/activation-notice.server");
    return resendProviderRequest(data.requestId, context.userId);
  });

const keyPortalInput = z.object({ portal: z.enum(["imospot", "vdi", "vrexa"]).default("imospot") });

export const getImospotSettings = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((input: unknown) => keyPortalInput.parse(input ?? {}))
  .handler(async ({ data, context }): Promise<ImospotSettings> => {
    await requireSuperadmin(context as unknown as AuthContext);
    const { loadKeyRequestSettings } = await import("@/lib/portals/imospot-key-request.server");
    return loadKeyRequestSettings(data.portal);
  });

export const saveImospotSettings = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((input: unknown) => {
    const { portal } = keyPortalInput.parse(input ?? {});
    return { portal, settings: imospotSettingsSchema.parse(input) };
  })
  .handler(async ({ data, context }) => {
    await requireSuperadmin(context as unknown as AuthContext);
    const admin = await loadAdmin();
    const key = KEY_REQUEST_PORTALS[data.portal].settingsKey;
    const { error } = await admin.from("platform_settings").upsert({
      key,
      value: data.settings,
      updated_at: new Date().toISOString(),
      updated_by: context.userId,
    });
    if (error) throw new Error(error.message);
    await admin.from("audit_logs").insert({
      organization_id: null,
      actor_id: context.userId,
      action: "platform.settings_updated",
      entity: "platform_settings",
      new_values: { key, ...data.settings },
    } as never);
    return { ok: true as const };
  });

const noticePortalInput = z.object({ portal: z.enum(["propertybook-ro"]).default("propertybook-ro") });

/** Setările cererii de activare trimise portalului (destinatarul poate fi gol). */
export const getActivationNoticeSettings = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((input: unknown) => noticePortalInput.parse(input ?? {}))
  .handler(async ({ data, context }): Promise<ActivationNoticeSettings> => {
    await requireSuperadmin(context as unknown as AuthContext);
    const { loadActivationNoticeSettings } = await import("@/lib/portals/activation-notice.server");
    return loadActivationNoticeSettings(data.portal);
  });

export const saveActivationNoticeSettings = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((input: unknown) => {
    const { portal } = noticePortalInput.parse(input ?? {});
    return { portal, settings: activationNoticeSettingsSchema.parse(input) };
  })
  .handler(async ({ data, context }) => {
    await requireSuperadmin(context as unknown as AuthContext);
    const admin = await loadAdmin();
    const key = ACTIVATION_NOTICE_PORTALS[data.portal].settingsKey;
    const { error } = await admin.from("platform_settings").upsert({
      key,
      value: data.settings,
      updated_at: new Date().toISOString(),
      updated_by: context.userId,
    });
    if (error) throw new Error(error.message);
    await admin.from("audit_logs").insert({
      organization_id: null,
      actor_id: context.userId,
      action: "platform.settings_updated",
      entity: "platform_settings",
      new_values: { key, ...data.settings },
    } as never);
    return { ok: true as const };
  });
