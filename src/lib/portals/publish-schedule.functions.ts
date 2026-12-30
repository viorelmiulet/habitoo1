/** Publicare programată per portal: creare, listare, anulare (drepturi ca la publicarea manuală). */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireActiveOrgAuth } from "@/lib/org-access";
import { activatedPortalIds, type AuthContext, assertPortalPropertyAccess, resolvePublishingOrg } from "@/lib/portals.functions";
import type { PortalScheduleView } from "./publish-schedule";

async function loadAdmin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

const base = { organizationId: z.string().uuid().optional(), propertyId: z.string().uuid() };

export const listPropertyPortalSchedules = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((input: unknown) => z.object(base).parse(input))
  .handler(async ({ data, context }): Promise<PortalScheduleView[]> => {
    const { organizationId } = await resolvePublishingOrg(context as unknown as AuthContext, data.organizationId);
    const admin = await loadAdmin();
    const { data: rows } = await admin
      .from("portal_publish_schedules")
      .select("id, portal_key, scheduled_at, status, reason")
      .eq("organization_id", organizationId)
      .eq("property_id", data.propertyId)
      .eq("status", "scheduled")
      .order("scheduled_at");
    return (rows ?? []).map((r) => ({
      id: r.id,
      portalId: r.portal_key,
      scheduledAt: r.scheduled_at,
      status: r.status as PortalScheduleView["status"],
      reason: r.reason,
    }));
  });

export const schedulePortalPublish = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((input: unknown) =>
    z
      .object({ ...base, portalId: z.string().min(1).max(40), scheduledAt: z.string().datetime(), promoted: z.boolean().optional() })
      .parse(input),
  )
  .handler(async ({ data, context }): Promise<{ ok: true; id: string }> => {
    const { organizationId, superadmin, agentOnly } = await resolvePublishingOrg(
      context as unknown as AuthContext,
      data.organizationId,
    );
    await assertPortalPropertyAccess({ organizationId, propertyId: data.propertyId, agentOnly, userId: context.userId });
    const admin = await loadAdmin();
    const { schedulePortalPublishCore } = await import("./publish-schedule.server");
    return schedulePortalPublishCore(admin, {
      organizationId,
      propertyId: data.propertyId,
      portalId: data.portalId,
      scheduledAt: data.scheduledAt,
      promoted: data.promoted,
      actorId: context.userId,
      superadmin,
      activated: activatedPortalIds,
    });
  });

export const cancelPortalSchedule = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((input: unknown) => z.object({ ...base, portalId: z.string().min(1).max(40) }).parse(input))
  .handler(async ({ data, context }): Promise<{ ok: true; cancelled: number }> => {
    const { organizationId, agentOnly } = await resolvePublishingOrg(context as unknown as AuthContext, data.organizationId);
    await assertPortalPropertyAccess({ organizationId, propertyId: data.propertyId, agentOnly, userId: context.userId });
    const admin = await loadAdmin();
    const { cancelActiveSchedules } = await import("./publish-schedule.server");
    const cancelled = await cancelActiveSchedules(admin, {
      organizationId,
      propertyId: data.propertyId,
      portalKeys: [data.portalId],
      actorId: context.userId,
      reason: "Anulată de utilizator.",
    });
    return { ok: true, cancelled };
  });
