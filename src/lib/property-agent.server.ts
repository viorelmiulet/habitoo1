// Mutarea anunțurilor către alt agent: aceeași legare pentru funcțiile site-ului și pentru aplicația de telefon.
import { portalDisplayName } from "@/lib/portals/registry";
import type { ReassignPorts } from "@/lib/property-reassign.server";

export type ReassignContext = { supabase: any; userId: string };

export async function buildReassignPorts(context: ReassignContext): Promise<ReassignPorts> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const admin = supabaseAdmin as any;
  return {
    callerId: context.userId,
    isSuperadmin: async () => {
      const { data } = await context.supabase.rpc("is_superadmin");
      return data === true;
    },
    adminOrgIds: async () => {
      const { data } = await context.supabase
        .from("user_roles")
        .select("organization_id")
        .eq("user_id", context.userId)
        .eq("role", "agency_admin");
      return ((data ?? []) as { organization_id: string | null }[])
        .map((r) => r.organization_id)
        .filter((v): v is string => Boolean(v));
    },
    loadProperties: async (ids) => {
      const { data, error } = await admin
        .from("properties")
        .select("id, organization_id, assigned_to, reference, deleted_at")
        .in("id", ids);
      if (error) throw new Error(error.message);
      return data ?? [];
    },
    loadTarget: async (userId, organizationId) => {
      const [profile, roles, jobs] = await Promise.all([
        admin
          .from("profiles")
          .select("id, organization_id, full_name, email, phone, is_active")
          .eq("id", userId)
          .maybeSingle(),
        admin
          .from("user_roles")
          .select("role")
          .eq("user_id", userId)
          .eq("organization_id", organizationId),
        admin
          .from("account_deletion_jobs")
          .select("id")
          .eq("target_id", userId)
          .in("status", ["queued", "running"]),
      ]);
      if (!profile.data) return null;
      return {
        ...profile.data,
        roles: ((roles.data ?? []) as { role: string }[]).map((r) => r.role),
        hasActiveDeletionJob: (jobs.data ?? []).length > 0,
      };
    },
    updateAssigned: async (propertyId, userId) => {
      const { error } = await context.supabase
        .from("properties")
        .update({ assigned_to: userId })
        .eq("id", propertyId);
      return { error: error ? error.message : null };
    },
    audit: async (row) => {
      try {
        await admin.from("audit_logs").insert({
          organization_id: row.organizationId,
          actor_id: context.userId,
          action: row.action,
          entity: "properties",
          entity_id: row.entityId,
          new_values: row.values,
          created_by: context.userId,
        });
      } catch {
        /* auditul nu blochează mutarea */
      }
    },
    portalName: (key) => portalDisplayName(key as never),
    enqueueContactUpdates: async (organizationId, propertyIds, superadmin) => {
      const { enqueueContactUpdates } = await import("@/lib/portals/contact-update.server");
      await enqueueContactUpdates(admin, { organizationId, propertyIds, actorId: context.userId, superadmin });
    },
  };
}

/** Mută anunțurile cu regulile site-ului: rol, locuri, jurnal și actualizarea contactului pe portaluri. */
export async function reassignPropertiesForUser(context: ReassignContext, data: { propertyIds: string[]; toUserId: string }) {
  const { reassignPropertiesCore } = await import("@/lib/property-reassign.server");
  return reassignPropertiesCore(await buildReassignPorts(context), data);
}
