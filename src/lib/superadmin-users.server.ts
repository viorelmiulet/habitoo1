// Nucleele paginii SuperAdmin → Utilizatori, chemate de funcțiile site-ului și de aplicația de telefon. Cel care cheamă
// a verificat deja rolul de superadmin în baza de date.
import type { PlatformUserPatch, PlatformUsersOverview } from "@/lib/superadmin-users.functions";
import { applyProfileUpdateEmailFirst, emailChanged } from "@/lib/superadmin-user-profile";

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


/** Editarea unui profil: date de contact, rol și agenție. Totul jurnalizat în audit_logs. */
export async function updatePlatformUserCore(actorId: string, data: PlatformUserPatch): Promise<{ ok: true }> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

  const { data: before, error: beforeError } = await supabaseAdmin
    .from("profiles")
    .select("id,full_name,email,phone,job_title,organization_id")
    .eq("id", data.userId)
    .maybeSingle();
  if (beforeError) throw new Error(beforeError.message);
  if (!before) throw new Error("Utilizatorul nu există.");

  const { data: rolesBefore } = await supabaseAdmin
    .from("user_roles")
    .select("role")
    .eq("user_id", data.userId);
  const roleList = (rolesBefore ?? []).map((r) => r.role as string);
  const isSuperadmin = roleList.includes("superadmin");

  // 1–2. Întâi emailul de login; profilul se actualizează doar dacă acesta a reușit.
  await applyProfileUpdateEmailFirst({
    emailChanged: emailChanged(data.email, before.email),
    updateAuthEmail: async () => {
      const { error } = await supabaseAdmin.auth.admin.updateUserById(data.userId, {
        email: data.email as string,
        email_confirm: true,
      });
      return { error };
    },
    updateProfile: async () => {
      const { error } = await supabaseAdmin
        .from("profiles")
        .update({
          full_name: data.full_name,
          email: data.email,
          phone: data.phone,
          job_title: data.job_title,
        })
        .eq("id", data.userId);
      return { error };
    },
  });

  // 3. Agenția (funcție dedicată, cu audit propriu).
  if (data.organizationId !== before.organization_id) {
    if (isSuperadmin)
      throw new Error("Agenția unui superadmin nu se schimbă din această pagină.");
    const { error: moveError } = await supabaseAdmin.rpc("admin_change_user_organization", {
      _user_id: data.userId,
      _new_org: data.organizationId as string,
    });
    if (moveError) throw new Error(moveError.message);
    // HomeDirect: agentul a ieșit din agenția veche (idempotent, best effort).
    if (before.organization_id) {
      const { removeHomedirectAgent } = await import("@/lib/portals/homedirect/load.server");
      await removeHomedirectAgent(before.organization_id, data.userId).catch(() => undefined);
    }
  }

  // 4. Rolul în agenție (superadminii nu sunt atinși).
  if (data.role && !isSuperadmin && !roleList.includes(data.role)) {
    const { error: delError } = await supabaseAdmin
      .from("user_roles")
      .delete()
      .eq("user_id", data.userId)
      .in("role", ["agent", "agency_admin"]);
    if (delError) throw new Error(delError.message);
    const { error: insError } = await supabaseAdmin.from("user_roles").insert({
      user_id: data.userId,
      organization_id: data.organizationId,
      role: data.role,
    });
    if (insError) throw new Error(insError.message);
  }

  await supabaseAdmin.from("audit_logs").insert({
    organization_id: data.organizationId,
    actor_id: actorId,
    action: "user.profile_updated",
    entity: "profiles",
    entity_id: data.userId,
    old_values: { ...before, roles: roleList },
    new_values: {
      full_name: data.full_name,
      email: data.email,
      phone: data.phone,
      job_title: data.job_title,
      organization_id: data.organizationId,
      role: data.role,
    },
    created_by: actorId,
  });

  return { ok: true };
}

/** Ascunde / reafișează profilul public al unui agent, cu rândul din jurnalul de audit. */
export async function setPlatformUserPublicProfileHiddenCore(actorId: string, data: { userId: string; hidden: boolean }): Promise<{ ok: true }> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: before } = await supabaseAdmin
    .from("profiles")
    .select("public_profile_hidden,organization_id")
    .eq("id", data.userId)
    .maybeSingle();
  if (!before) throw new Error("Utilizatorul nu a fost găsit.");
  const { error } = await supabaseAdmin
    .from("profiles")
    .update({ public_profile_hidden: data.hidden })
    .eq("id", data.userId);
  if (error) throw new Error(error.message);
  await supabaseAdmin.from("audit_logs").insert({
    organization_id: before.organization_id ?? null,
    actor_id: actorId,
    action: data.hidden ? "user.public_profile_hidden" : "user.public_profile_shown",
    entity: "profiles",
    entity_id: data.userId,
    old_values: { public_profile_hidden: before.public_profile_hidden },
    new_values: { public_profile_hidden: data.hidden },
    created_by: actorId,
  });
  return { ok: true };
}

/** Realocare: mută tot ce e asignat sursei către destinație (în altă agenție, prin jobul de mutare). */
export async function reassignUserDataCore(actorId: string, data: { fromUserId: string; toUserId: string }): Promise<Record<string, number>> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const [{ data: from }, { data: to }] = await Promise.all([
    supabaseAdmin.from("profiles").select("organization_id").eq("id", data.fromUserId).maybeSingle(),
    supabaseAdmin.from("profiles").select("organization_id").eq("id", data.toUserId).maybeSingle(),
  ]);
  // Altă agenție: aceeași logică ca la ștergere (retrageri, poze mutate), în fundal,
  // fără ștergerea utilizatorului sursă.
  if (from && to && from.organization_id !== to.organization_id) {
    const { startAccountDeletion, supabaseDeletionStore } = await import("@/lib/account-deletion.server");
    await startAccountDeletion(supabaseDeletionStore(supabaseAdmin), {
      actorId, kind: "user", targetId: data.fromUserId, mode: "reassign",
      reassignToUserId: data.toUserId, deleteTarget: false,
    });
    return {};
  }
  const { data: result, error } = await supabaseAdmin.rpc("superadmin_reassign_user_data", {
    _from: data.fromUserId,
    _to: data.toUserId,
    _actor: actorId,
  });
  if (error) throw new Error(error.message);
  return (result ?? {}) as Record<string, number>;
}
