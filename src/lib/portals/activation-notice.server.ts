/** Legătura cu baza de date și cu emailul pentru cererea de activare trimisă portalului. */
import {
  ACTIVATION_NOTICE_PORTALS,
  isActivationNoticePortal,
  notifyActivationNoticeForRequest,
  resolveActivationNoticeSettings,
  type ActivationNoticePortalId,
} from "./activation-notice";
import type { NotifyOutcome } from "./imospot-key-request";

async function admin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

export async function loadActivationNoticeSettings(portal: ActivationNoticePortalId) {
  const db = await admin();
  const { data } = await db
    .from("platform_settings")
    .select("value")
    .eq("key", ACTIVATION_NOTICE_PORTALS[portal].settingsKey)
    .maybeSingle();
  return resolveActivationNoticeSettings(portal, data?.value);
}

export async function notifyActivationNotice(
  requestId: string,
  actorId: string | null,
  opts: { force?: boolean } = {},
): Promise<NotifyOutcome> {
  const { liveNotifyDeps } = await import("./imospot-key-request.server");
  return notifyActivationNoticeForRequest(
    { ...liveNotifyDeps(actorId, "portal.provider_activation_requested"), loadSettings: loadActivationNoticeSettings },
    requestId,
    opts,
  );
}

/** Retrimiterea din SuperAdmin: fiecare cerere merge pe fluxul portalului ei. */
export async function resendProviderRequest(requestId: string, actorId: string | null): Promise<NotifyOutcome> {
  const db = await admin();
  const { data } = await db.from("portal_activation_requests").select("portal").eq("id", requestId).maybeSingle();
  if (isActivationNoticePortal(data?.portal)) return notifyActivationNotice(requestId, actorId, { force: true });
  const { notifyKeyRequest } = await import("./imospot-key-request.server");
  return notifyKeyRequest(requestId, actorId, { force: true });
}
