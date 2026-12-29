// Citirea paginii SuperAdmin → Stare agenții, chemată de funcția site-ului și de aplicația de telefon. Cel care cheamă
// a verificat deja rolul de superadmin în baza de date.
import type { AgencyHistoryEntry, AgencyOverview, AuditValues } from "@/lib/superadmin-agency-overview.functions";

export async function agencyOverviewCore(): Promise<AgencyOverview> {
  const { supabaseAdmin: admin } = await import("@/integrations/supabase/client.server");

  const [orgs, profiles, audit] = await Promise.all([
    admin
      .from("organizations")
      .select(
        "id,name,city,logo_path,status,plan,subscription_term,subscription_expires_at,subscription_grace_until,is_trial,archived_at,created_at",
      )
      .eq("is_demo",false).order("name", { ascending: true }),
    admin.from("profiles").select("id,organization_id,is_active"),
    // Istoricul agențiilor: toate acțiunile „organization.*” plus crearea.
    admin
      .from("audit_logs")
      .select("id,action,created_at,actor_id,organization_id,old_values,new_values")
      .or("action.like.organization.%,action.eq.agency.created")
      .order("created_at", { ascending: false })
      .limit(500),
  ]);

  const failures = (
    [
      ["agenții", orgs],
      ["utilizatori", profiles],
      ["jurnal audit", audit],
    ] as [string, { error: { message: string } | null }][]
  )
    .filter(([, r]) => r.error)
    .map(([label, r]) => `${label}: ${r.error?.message}`);
  if (failures.length > 0) {
    console.error("[agency-overview] query failures", failures);
    throw new Error(`Interogările au eșuat — ${failures.join(" | ")}`);
  }

  const seatsByOrg = new Map<string, number>();
  for (const p of profiles.data ?? []) {
    if (!p.is_active || !p.organization_id) continue;
    seatsByOrg.set(p.organization_id, (seatsByOrg.get(p.organization_id) ?? 0) + 1);
  }

  const actorIds = [
    ...new Set((audit.data ?? []).map((a) => a.actor_id).filter(Boolean)),
  ] as string[];
  const actorName = new Map<string, string>();
  if (actorIds.length > 0) {
    const { data: actors } = await admin
      .from("profiles")
      .select("id,full_name")
      .in("id", actorIds);
    for (const p of actors ?? []) actorName.set(p.id, p.full_name);
  }

  const historyByAgency: Record<string, AgencyHistoryEntry[]> = {};
  for (const a of audit.data ?? []) {
    if (!a.organization_id) continue;
    const list = historyByAgency[a.organization_id] ?? [];
    list.push({
      id: a.id,
      action: a.action,
      createdAt: a.created_at,
      actorName: a.actor_id ? (actorName.get(a.actor_id) ?? null) : null,
      oldValues: (a.old_values as AuditValues) ?? null,
      newValues: (a.new_values as AuditValues) ?? null,
    });
    historyByAgency[a.organization_id] = list;
  }

  return {
    agencies: (orgs.data ?? []).map((o) => ({
      id: o.id,
      name: o.name,
      city: o.city,
      logoPath: o.logo_path,
      status: o.status,
      plan: o.plan,
      subscriptionTerm: o.subscription_term,
      subscriptionExpiresAt: o.subscription_expires_at,
      subscriptionGraceUntil: o.subscription_grace_until,
      isTrial: o.is_trial ?? false,
      archivedAt: o.archived_at,
      createdAt: o.created_at,
      seatsUsed: seatsByOrg.get(o.id) ?? 0,
    })),
    historyByAgency,
  };
}
