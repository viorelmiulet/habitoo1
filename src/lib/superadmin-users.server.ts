// Nucleele paginii SuperAdmin → Utilizatori, chemate de funcțiile site-ului și de aplicația de telefon. Cel care cheamă
// a verificat deja rolul de superadmin în baza de date.
import type { PlatformUsersOverview } from "@/lib/superadmin-users.functions";

export const SELF_DEACTIVATION_REFUSED = "Nu îți poți dezactiva propriul cont de superadmin.";

export async function listPlatformUsersCore(): Promise<PlatformUsersOverview> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

  const [{ data: profiles, error }, { data: roles }, { data: orgs }] = await Promise.all([
    supabaseAdmin
      .from("profiles")
      .select(
        "id,full_name,email,phone,job_title,avatar_url,is_active,public_profile_hidden,created_at,organization_id",
      )
      .order("created_at", { ascending: false }),
    supabaseAdmin.from("user_roles").select("user_id,role"),
    supabaseAdmin.from("organizations").select("id,name,logo_path").order("name"),
  ]);
  if (error) throw new Error(error.message);

  // Ultima autentificare: doar citire din Auth, fără alte date de securitate.
  const lastSignIn = new Map<string, string | null>();
  for (let page = 1; page <= 20; page++) {
    const { data: authPage, error: authError } = await supabaseAdmin.auth.admin.listUsers({ page, perPage: 1000 });
    if (authError) break;
    for (const u of authPage.users) lastSignIn.set(u.id, u.last_sign_in_at ?? null);
    if (authPage.users.length < 1000) break;
  }

  const orgList = (orgs ?? []).map((o) => ({ id: o.id, name: o.name, logo_path: o.logo_path }));
  const orgById = new Map(orgList.map((o) => [o.id, o.name]));

  return {
    organizations: orgList,
    users: (profiles ?? []).map((p) => ({
      id: p.id,
      full_name: p.full_name,
      email: p.email,
      phone: p.phone,
      job_title: p.job_title,
      avatar_url: p.avatar_url,
      is_active: p.is_active,
      public_profile_hidden: Boolean(p.public_profile_hidden),
      created_at: p.created_at,
      organization_id: p.organization_id,
      organization_name: p.organization_id ? (orgById.get(p.organization_id) ?? null) : null,
      roles: (roles ?? []).filter((r) => r.user_id === p.id).map((r) => r.role as string),
      last_sign_in_at: lastSignIn.get(p.id) ?? null,
    })),
  };
}

/** Activare / dezactivare cont, cu rândul din jurnalul de audit. */
export async function setPlatformUserActiveCore(actorId: string, data: { userId: string; isActive: boolean }): Promise<{ ok: true }> {
  if (data.userId === actorId && !data.isActive) {
    throw new Error(SELF_DEACTIVATION_REFUSED);
  }
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

  const { data: before } = await supabaseAdmin
    .from("profiles")
    .select("is_active,organization_id")
    .eq("id", data.userId)
    .maybeSingle();

  const { error } = await supabaseAdmin
    .from("profiles")
    .update({ is_active: data.isActive })
    .eq("id", data.userId);
  if (error) throw new Error(error.message);

  await supabaseAdmin.from("audit_logs").insert({
    organization_id: before?.organization_id ?? null,
    actor_id: actorId,
    action: data.isActive ? "user.activated" : "user.deactivated",
    entity: "profiles",
    entity_id: data.userId,
    old_values: { is_active: before?.is_active ?? null },
    new_values: { is_active: data.isActive },
    created_by: actorId,
  });

  return { ok: true };
}
