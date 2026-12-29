// Nucleele paginii „Agenți”: aceleași verificări și aceleași scrieri pentru site și pentru aplicația de telefon.
// Fiecare nucleu re-verifică rolul de administrator de agenție pe server (prin RPC-ul acoperit de RLS) înainte de a
// folosi clientul service-role, iar limita planului este aplicată aici, nu doar în interfață.
import { planAgentLimit, planLabel, normalizePlan, planSeatLimitMessage, planSeatsUsed } from "@/lib/plans";
import { getCrmUrl } from "@/lib/host";
import { saidRefusal } from "@/lib/said-refusal";
import type { TeamMember, TeamOverview } from "@/lib/agency-team";

export const TEAM_ADMIN_ONLY = "Acces refuzat: doar administratorul agenției poate gestiona agenții.";

export type TeamContext = {
  supabase: {
    rpc: (
      fn: "is_org_admin",
    ) => PromiseLike<{ data: boolean | null; error: { message: string } | null }>;
    from: (table: string) => {
      select: (cols: string) => {
        eq: (
          col: string,
          value: string,
        ) => {
          maybeSingle: () => PromiseLike<{
            data: { organization_id: string | null } | null;
            error: unknown;
          }>;
        };
      };
    };
  };
  userId: string;
};

export async function requireOrgAdmin(context: TeamContext) {
  const { data: isAdmin, error } = await context.supabase.rpc("is_org_admin");
  if (error || isAdmin !== true) {
    throw saidRefusal(TEAM_ADMIN_ONLY, 403);
  }
  const { data: profile } = await context.supabase
    .from("profiles")
    .select("organization_id")
    .eq("id", context.userId)
    .maybeSingle();
  const organizationId = profile?.organization_id ?? null;
  if (!organizationId) throw saidRefusal("Agenția nu este configurată pentru acest cont.", 403);
  return { organizationId, actorId: context.userId };
}

export async function loadAdmin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

type Admin = Awaited<ReturnType<typeof loadAdmin>>;

export async function buildOverview(admin: Admin, organizationId: string): Promise<TeamOverview> {
  const [org, profiles, roles] = await Promise.all([
    admin.from("organizations").select("id,name,plan").eq("id", organizationId).maybeSingle(),
    admin
      .from("profiles")
      .select("id,full_name,email,phone,job_title,avatar_url,is_active,created_at")
      .eq("organization_id", organizationId)
      .order("created_at", { ascending: true }),
    admin.from("user_roles").select("user_id,role").eq("organization_id", organizationId),
  ]);
  if (org.error) throw org.error;
  if (!org.data) throw new Error("Agenția nu a fost găsită.");
  if (profiles.error) throw profiles.error;

  const roleRows = roles.data ?? [];
  const members: TeamMember[] = await Promise.all(
    (profiles.data ?? []).map(async (p) => {
      const { data: authUser } = await admin.auth.admin.getUserById(p.id);
      const user = authUser?.user;
      return {
        id: p.id,
        full_name: p.full_name,
        email: p.email,
        phone: p.phone,
        job_title: p.job_title,
        avatar_url: p.avatar_url,
        is_active: p.is_active,
        created_at: p.created_at,
        roles: roleRows.filter((r) => r.user_id === p.id).map((r) => r.role as string),
        invited: !user?.last_sign_in_at,
      };
    }),
  );

  const plan = normalizePlan(org.data.plan);
  const seatLimit = planAgentLimit(plan);
  // Toate conturile active ocupă un loc, cu administratorii incluși (aceeași regulă ca în baza de date).
  const seatsUsed = planSeatsUsed(members);
  // Planul Unlimited nu are limită: nicio comparație numerică nu se aplică.
  const canInvite = seatLimit === null || seatsUsed < seatLimit;

  return {
    organizationId,
    organizationName: org.data.name,
    plan,
    planLabel: planLabel(plan),
    seatLimit,
    seatsUsed,
    canInvite,
    upgradeHint: canInvite ? null : planSeatLimitMessage(plan, seatsUsed),
    members,
  };
}


/** Refuzul bazei de date la limita de conturi a planului, cu propoziția ei (planul și planul propus). */
function seatRefusal(error: { message?: string; hint?: string | null }) {
  return error.hint === "seat_limit" && error.message ? saidRefusal(error.message) : null;
}

async function writeAudit(
  admin: Admin,
  input: {
    organizationId: string;
    actorId: string;
    action: string;
    entityId: string;
    values: Record<string, string | number | boolean | null>;
  },
) {
  await admin.from("audit_logs").insert({
    organization_id: input.organizationId,
    actor_id: input.actorId,
    action: input.action,
    entity: "profiles",
    entity_id: input.entityId,
    new_values: input.values,
    created_by: input.actorId,
  });
}

/** Caută un utilizator Auth existent după email (contul poate exista fără profil). */
async function findAuthUserByEmail(admin: Admin, email: string) {
  for (let page = 1; page <= 20; page += 1) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    if (error) return null;
    const users = data?.users ?? [];
    const match = users.find((u) => (u.email ?? "").toLowerCase() === email);
    if (match) return match;
    if (users.length < 200) return null;
  }
  return null;
}

/**
 * Trimite emailul de setare a parolei (flux de resetare parolă).
 * Este singurul email primit de agentul invitat, în ambele situații: cont nou creat
 * de administrator sau cont Auth deja existent fără profil. Numele agenției călătorește
 * prin `redirect_to`, ca webhookul de email să poată personaliza mesajul.
 */
async function sendPasswordSetupEmail(email: string, agencyName?: string) {
  const { createClient } = await import("@supabase/supabase-js");
  const client = createClient(
    process.env["SUPABASE_URL"]!,
    process.env["SUPABASE_PUBLISHABLE_KEY"]!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
  const path = agencyName
    ? `/reset-password?agency=${encodeURIComponent(agencyName)}`
    : "/reset-password";
  const { error } = await client.auth.resetPasswordForEmail(email, {
    redirectTo: getCrmUrl(path),
  });
  if (error) throw new Error(`Emailul de setare a parolei nu a putut fi trimis: ${error.message}`);
}


export async function teamOverviewCore(context: TeamContext): Promise<TeamOverview> {
  const { organizationId } = await requireOrgAdmin(context);
  return buildOverview(await loadAdmin(), organizationId);
}

/** Invitația trimisă deja cu aceeași cheie de cerere de același administrator: persoana invitată atunci. */
async function invitedByRequest(admin: Admin, organizationId: string, actorId: string, requestId: string): Promise<string | null> {
  const { data } = await admin
    .from("audit_logs")
    .select("entity_id")
    .eq("action", "team.agent_invited")
    .eq("organization_id", organizationId)
    .eq("actor_id", actorId)
    .eq("new_values->>request_id", requestId)
    .limit(1);
  return (data?.[0]?.entity_id as string | null | undefined) ?? null;
}

/**
 * Invită un agent. `requestId` (doar telefonul îl trimite) face ca aceeași cerere repetată să nu trimită al doilea
 * email: se întoarce echipa, cu `repeated`.
 */
export async function inviteAgentCore(
  context: TeamContext,
  data: { email: string; full_name: string; phone: string },
  requestId?: string,
): Promise<{ overview: TeamOverview; repeated: boolean }> {
    const { organizationId, actorId } = await requireOrgAdmin(context);
    const admin = await loadAdmin();
    if (requestId && (await invitedByRequest(admin, organizationId, actorId, requestId))) {
      return { overview: await buildOverview(admin, organizationId), repeated: true };
    }
    // Limita planului se verifică server-side, imediat înainte de creare.
    const before = await buildOverview(admin, organizationId);
    if (!before.canInvite) {
      throw saidRefusal(before.upgradeHint ?? "Ai atins limita de conturi a planului.");
    }

    const email = data.email.toLowerCase();
    const existing = await admin
      .from("profiles")
      .select("id,organization_id")
      .eq("email", email)
      .maybeSingle();
    if (existing.data) {
      throw saidRefusal(
        existing.data.organization_id === organizationId
          ? "Această persoană face deja parte din agenția ta."
          : "Această adresă de email este deja folosită de un cont din altă agenție.",
      );
    }

    // Numele agenției ajunge în emailul de invitație prin parametrul din redirect_to:
    // webhookul de email nu primește metadatele utilizatorului.
    const org = await admin
      .from("organizations")
      .select("name")
      .eq("id", organizationId)
      .maybeSingle();
    const agencyName = (org.data?.name ?? "").trim() || undefined;

    // Flux unificat: contul este creat direct de administrator (fără parolă utilizabilă),
    // iar agentul primește UN SINGUR email — cel de setare/resetare a parolei. Nu folosim
    // invitația standard Supabase, ca formatul emailului să fie mereu același.
    let newUserId: string;
    const created = await admin.auth.admin.createUser({
      email,
      email_confirm: true,
      password: crypto.randomUUID() + crypto.randomUUID(),
      user_metadata: { full_name: data.full_name, invited_by_agency: agencyName ?? null },
    });

    if (created.data?.user) {
      newUserId = created.data.user.id;
    } else {
      // Contul poate exista deja în Auth fără profil (agenție ștearsă anterior sau
      // înregistrare neterminată): îl atașăm agenției fără să îl recreăm.
      const orphan = await findAuthUserByEmail(admin, email);
      if (!orphan) {
        throw new Error(created.error?.message ?? "Contul agentului nu a putut fi creat.");
      }
      newUserId = orphan.id;
      await admin.auth.admin.updateUserById(newUserId, {
        user_metadata: { full_name: data.full_name, invited_by_agency: agencyName ?? null },
      });
    }

    await sendPasswordSetupEmail(email, agencyName);

    // Profilul și rolul se scriu împreună, după verificarea limitei cu rândul agenției blocat:
    // două invitații pornite în același timp nu trec amândouă de limita planului.
    const attached = await admin.rpc("team_attach_agent", {
      _org: organizationId,
      _user: newUserId,
      _full_name: data.full_name,
      _email: email,
      _phone: data.phone,
    });
    if (attached.error) throw seatRefusal(attached.error) ?? attached.error;

    await writeAudit(admin, {
      organizationId,
      actorId,
      action: "team.agent_invited",
      entityId: newUserId,
      values: {
        email,
        full_name: data.full_name,
        phone: data.phone,
        plan: before.plan,
        seats_used: before.seatsUsed + 1,
        ...(requestId ? { request_id: requestId } : {}),
      },
    });

    return { overview: await buildOverview(admin, organizationId), repeated: false };
}

export async function setAgentActiveCore(context: TeamContext, data: { userId: string; isActive: boolean }): Promise<TeamOverview> {
    const { organizationId, actorId } = await requireOrgAdmin(context);
    const admin = await loadAdmin();

    const target = await admin
      .from("profiles")
      .select("id,organization_id")
      .eq("id", data.userId)
      .maybeSingle();
    if (!target.data || target.data.organization_id !== organizationId) {
      throw saidRefusal("Utilizatorul nu face parte din agenția ta.", 404);
    }
    if (data.userId === actorId) throw saidRefusal("Nu îți poți dezactiva propriul cont.");

    if (data.isActive) {
      const before = await buildOverview(admin, organizationId);
      if (!before.canInvite) {
        throw saidRefusal(before.upgradeHint ?? "Ai atins limita de conturi a planului.");
      }
    }

    // Reactivarea ocupă din nou un loc: limita se verifică în aceeași tranzacție cu activarea.
    const update = data.isActive
      ? await admin.rpc("team_activate_agent", { _org: organizationId, _user: data.userId })
      : await admin.from("profiles").update({ is_active: false }).eq("id", data.userId);
    if (update.error) throw seatRefusal(update.error) ?? update.error;

    await writeAudit(admin, {
      organizationId,
      actorId,
      action: data.isActive ? "team.agent_reactivated" : "team.agent_deactivated",
      entityId: data.userId,
      values: { is_active: data.isActive },
    });

    return buildOverview(admin, organizationId);
}

export async function removeAgentCore(context: TeamContext, data: { userId: string }): Promise<TeamOverview> {
    const { organizationId, actorId } = await requireOrgAdmin(context);
    if (data.userId === actorId) throw new Error("Nu îți poți elimina propriul cont.");
    const admin = await loadAdmin();

    const target = await admin
      .from("profiles")
      .select("id,organization_id,email,full_name")
      .eq("id", data.userId)
      .maybeSingle();
    if (!target.data || target.data.organization_id !== organizationId) {
      throw new Error("Utilizatorul nu face parte din agenția ta.");
    }

    const roles = await admin.from("user_roles").select("role").eq("user_id", data.userId);
    const roleList = (roles.data ?? []).map((r) => r.role as string);
    if (roleList.includes("superadmin") || roleList.includes("agency_admin")) {
      throw new Error("Administratorii agenției nu pot fi eliminați din această pagină.");
    }

    await admin.from("user_roles").delete().eq("user_id", data.userId);
    const del = await admin.from("profiles").delete().eq("id", data.userId);
    if (del.error) throw del.error;
    await admin.auth.admin.deleteUser(data.userId);

    await writeAudit(admin, {
      organizationId,
      actorId,
      action: "team.agent_removed",
      entityId: data.userId,
      values: { email: target.data.email, full_name: target.data.full_name },
    });

    return buildOverview(admin, organizationId);
}
