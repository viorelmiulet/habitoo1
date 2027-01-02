import { deletePlatformUserInput } from "@/lib/user-deletion";
// Administrarea completă a conturilor din platformă, exclusiv pentru superadmin.
// Rolul este verificat pe server (RPC acoperit de RLS) și încă o dată în funcțiile SQL
// `superadmin_reassign_user_data` / `superadmin_delete_user`, care rulează tranzacțional.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { assertNoActiveImpersonation } from "@/lib/impersonation.functions";
import { AVATAR_UPLOAD_MAX_BYTES, platformUserPatchSchema } from "@/lib/superadmin-user-profile";

type AuthContext = {
  supabase: {
    rpc: (
      fn: "is_superadmin",
    ) => PromiseLike<{ data: boolean | null; error: { message: string } | null }>;
  };
  userId: string;
};

async function assertSuperadmin(context: AuthContext) {
  const { data, error } = await context.supabase.rpc("is_superadmin");
  if (error || data !== true) {
    throw new Error("Acces refuzat: acțiunea este permisă exclusiv superadminului.");
  }
  return context.userId;
}

export type PlatformUser = {
  id: string;
  full_name: string;
  email: string | null;
  phone: string | null;
  job_title: string | null;
  avatar_url: string | null;
  is_active: boolean;
  /** Profil public ascuns de SuperAdmin (fără pagină, listă, sitemap sau IndexNow). */
  public_profile_hidden: boolean;
  created_at: string;
  organization_id: string | null;
  organization_name: string | null;
  roles: string[];
  last_sign_in_at: string | null;
};

/** Ce se poate schimba la un cont din „Editează contul”. */
export type PlatformUserPatch = z.infer<typeof profilePatch>;

export type PlatformUsersOverview = {
  users: PlatformUser[];
  organizations: { id: string; name: string; logo_path: string | null }[];
};

export const listPlatformUsers = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<PlatformUsersOverview> => {
    await assertSuperadmin(context as AuthContext);
    const { listPlatformUsersCore } = await import("@/lib/superadmin-users.server");
    return listPlatformUsersCore();
  });

/** Datele asignate unui utilizator (folosite pentru avertismentul de realocare). */
export const getUserWorkload = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: unknown) => z.object({ userId: z.string().uuid() }).parse(data))
  .handler(async ({ data, context }): Promise<Record<string, number>> => {
    const actorId = await assertSuperadmin(context as AuthContext);
    await assertNoActiveImpersonation(actorId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: result, error } = await supabaseAdmin.rpc("superadmin_user_workload", {
      _user: data.userId,
      _actor: actorId,
    });
    if (error) throw new Error(error.message);
    return (result ?? {}) as Record<string, number>;
  });

const profilePatch = platformUserPatchSchema;

/** Editarea unui profil: date de contact, rol și agenție. Totul jurnalizat în audit_logs. */
export const updatePlatformUser = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: unknown) => profilePatch.parse(data))
  .handler(async ({ data, context }): Promise<{ ok: true }> => {
    const actorId = await assertSuperadmin(context as AuthContext);
    await assertNoActiveImpersonation(actorId);
    const { updatePlatformUserCore } = await import("@/lib/superadmin-users.server");
    return updatePlatformUserCore(actorId, data);
  });

/** Activare / dezactivare cont. */
export const setPlatformUserActive = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: unknown) =>
    z.object({ userId: z.string().uuid(), isActive: z.boolean() }).parse(data),
  )
  .handler(async ({ data, context }): Promise<{ ok: true }> => {
    const actorId = await assertSuperadmin(context as AuthContext);
    await assertNoActiveImpersonation(actorId);
    const { setPlatformUserActiveCore } = await import("@/lib/superadmin-users.server");
    return setPlatformUserActiveCore(actorId, data);
  });

/** Ascunde / reafișează profilul public al unui agent. Doar superadmin, cu audit. */
export const setPlatformUserPublicProfileHidden = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: unknown) =>
    z.object({ userId: z.string().uuid(), hidden: z.boolean() }).parse(data),
  )
  .handler(async ({ data, context }): Promise<{ ok: true }> => {
    const actorId = await assertSuperadmin(context as AuthContext);
    await assertNoActiveImpersonation(actorId);
    const { setPlatformUserPublicProfileHiddenCore } = await import("@/lib/superadmin-users.server");
    return setPlatformUserPublicProfileHiddenCore(actorId, data);
  });

/** Realocare independentă: mută tot ce e asignat sursei către destinație. */
export const reassignUserData = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: unknown) =>
    z.object({ fromUserId: z.string().uuid(), toUserId: z.string().uuid() }).parse(data),
  )
  .handler(async ({ data, context }): Promise<Record<string, number>> => {
    const actorId = await assertSuperadmin(context as AuthContext);
    await assertNoActiveImpersonation(actorId);
    const { reassignUserDataCore } = await import("@/lib/superadmin-users.server");
    return reassignUserDataCore(actorId, data);
  });

export type DeleteUserResult = {
  userId: string;
  fullName: string | null;
  moved: Record<string, number>;
  authDeleted: boolean;
  authError: string | null;
};

/** Ștergere definitivă: realocare obligatorie a datelor, apoi profil, roluri și cont de autentificare. */
export const deletePlatformUser = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: unknown) =>
deletePlatformUserInput.parse(data),
  )
  .handler(async ({ data, context }): Promise<DeleteUserResult> => {
    const actorId = await assertSuperadmin(context as AuthContext);
    await assertNoActiveImpersonation(actorId);
    if (data.userId === actorId) throw new Error("Nu îți poți șterge propriul cont.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: profile, error: profileError } = await supabaseAdmin
      .from("profiles")
      .select("id,full_name")
      .eq("id", data.userId)
      .maybeSingle();
    if (profileError) throw new Error(profileError.message);
    if (!profile) throw new Error("Utilizatorul nu există sau a fost deja șters.");

    const { data: result, error } = await supabaseAdmin.rpc("superadmin_delete_user", {
      _user: data.userId,
      _reassign_to: data.reassignToUserId as string,
      _actor: actorId,
    });
    if (error) throw new Error(error.message);

    const payload = (result ?? {}) as { full_name?: string; moved?: Record<string, number> };

    const { error: authError } = await supabaseAdmin.auth.admin.deleteUser(data.userId);

    return {
      userId: data.userId,
      fullName: payload.full_name ?? profile.full_name,
      moved: payload.moved ?? {},
      authDeleted: !authError,
      authError: authError?.message ?? null,
    };
  });

/** Poza de profil a oricărui utilizator: încărcare (JPEG deja comprimat la 512px) sau ștergere. */
export const setPlatformUserAvatar = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: unknown) =>
    z
      .object({
        userId: z.string().uuid(),
        // null = ștergere
        jpegBase64: z.string().max(7_000_000).nullable(),
      })
      .parse(data),
  )
  .handler(async ({ data, context }): Promise<{ avatarUrl: string | null }> => {
    const actorId = await assertSuperadmin(context as AuthContext);
    await assertNoActiveImpersonation(actorId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: before, error: beforeError } = await supabaseAdmin
      .from("profiles")
      .select("id,avatar_url,organization_id")
      .eq("id", data.userId)
      .maybeSingle();
    if (beforeError) throw new Error(beforeError.message);
    if (!before) throw new Error("Utilizatorul nu există.");

    let path: string | null = null;
    if (data.jpegBase64 !== null) {
      const bytes = Buffer.from(data.jpegBase64, "base64");
      if (bytes.byteLength === 0) throw new Error("Imaginea este goală.");
      if (bytes.byteLength > AVATAR_UPLOAD_MAX_BYTES) throw new Error("Imaginea depășește 5 MB.");
      path = `${before.organization_id ?? "platform"}/${data.userId}/avatar-${Date.now()}.jpg`;
      const { error: upError } = await supabaseAdmin.storage
        .from("avatars")
        .upload(path, bytes, { contentType: "image/jpeg", upsert: false });
      if (upError) throw new Error("Fotografia nu a putut fi încărcată.");
    }

    const { error: updError } = await supabaseAdmin
      .from("profiles")
      .update({ avatar_url: path })
      .eq("id", data.userId);
    if (updError) {
      if (path) await supabaseAdmin.storage.from("avatars").remove([path]);
      throw new Error(updError.message);
    }
    if (before.avatar_url && before.avatar_url !== path) {
      await supabaseAdmin.storage.from("avatars").remove([before.avatar_url]);
    }

    await supabaseAdmin.from("audit_logs").insert({
      organization_id: before.organization_id,
      actor_id: actorId,
      action: path ? "user.avatar_updated" : "user.avatar_removed",
      entity: "profiles",
      entity_id: data.userId,
      old_values: { avatar_url: before.avatar_url },
      new_values: { avatar_url: path },
      created_by: actorId,
    });

    return { avatarUrl: path };
  });
