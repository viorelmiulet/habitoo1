/**
 * Blocarea reală a accesului pentru agențiile suspendate, anulate sau arhivate,
 * aceeași pentru server functions (`requireActiveOrgAuth`) și operațiile aplicației de telefon.
 */
import {
  AGENCY_DATA_INCOMPLETE_CODE,
  AGENCY_FIELD_LABELS,
  missingAgencyPublicFields,
  mustCompleteAgencyData,
} from "@/lib/agency-public-data";
import { orgBlockReason, orgBlockedError } from "@/lib/org-access";

export async function assertOrgActive(userId: string): Promise<void> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

  const { data: profile } = await supabaseAdmin
    .from("profiles")
    .select("organization_id")
    .eq("id", userId)
    .maybeSingle();

  // Superadminii nu aparțin unei agenții — nu pot fi blocați de această regulă.
  if (!profile?.organization_id) return;

  const { data: roleRows } = await supabaseAdmin
    .from("user_roles")
    .select("role")
    .eq("user_id", userId);
  // Contul care are și agenție este oprit ca orice administrator de agenție cât lucrează în spațiul agenției (DU1).
  const { activeRoles } = await import("@/lib/workspace.server");
  const kept = new Set(await activeRoles(userId, (roleRows ?? []).map((r) => r.role as string)));
  const roles = (roleRows ?? []).filter((r) => kept.has(r.role as string));
  if ((roles ?? []).some((r) => r.role === "superadmin")) return;

  const { data: org } = await supabaseAdmin
    .from("organizations")
    .select("status,archived_at,suspended_reason,subscription_expires_at,email,phone,material_address,city,postal_code,created_by_superadmin")
    .eq("id", profile.organization_id)
    .maybeSingle();

  const reason = orgBlockReason(org);
  if (reason) {
    throw orgBlockedError(reason, {
      expiresAt: org?.subscription_expires_at ?? null,
      isAdmin: (roles ?? []).some((r) => r.role === "agency_admin"),
    });
  }

  // Datele publice obligatorii: adminul agenției le completează înainte să poată lucra.
  if (
    mustCompleteAgencyData({
      roles: (roles ?? []).map((r) => r.role as string),
      impersonating: false,
      org,
    })
  ) {
    throw new Error(
      `${AGENCY_DATA_INCOMPLETE_CODE}: Completează datele agenției (${missingAgencyPublicFields(org)
        .map((f) => AGENCY_FIELD_LABELS[f])
        .join(", ")}) înainte să continui.`,
    );
  }
}
