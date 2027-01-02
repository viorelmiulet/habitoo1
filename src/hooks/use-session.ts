import type { OrgBlockReason } from "@/lib/org-access";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { clearImpersonationId, getImpersonationId } from "@/lib/impersonation-client";
import { clearAgencyLeadsView } from "@/lib/agency-leads-view";
import { getImpersonationSession } from "@/lib/impersonation.functions";
import { HABI_SILENT, habiChoiceFromRow, type HabiChoice } from "@/lib/habi/habi-look";
import { NO_WORKSPACE, readWorkspaceState, type WorkspaceState } from "@/lib/workspace";

export type AppRole = "superadmin" | "agency_admin" | "agent";

/** Sesiunea de acces temporar în care lucrează un superadmin. */
export type ImpersonationContext = {
  id: string;
  expiresAt: string;
  mode: "full" | "read_only";
  reason: string;
  realUserId: string;
  realEmail: string | null;
  realName: string | null;
};

export type CurrentUser = {
  userId: string;
  email: string | null;
  profile: Tables<"profiles"> | null;
  organization: Tables<"organizations"> | null;
  roles: AppRole[];
  role: AppRole;
  isSuperadmin: boolean;
  isAdmin: boolean;
  orgBlocked: OrgBlockReason | null;
  /** Cererea de înscriere a agenției; organizația se creează abia la aprobare. */
  registration: Tables<"agency_registration_requests"> | null;
  /** Prezent doar când un superadmin lucrează temporar în contul altcuiva. */
  impersonation: ImpersonationContext | null;
  /** Cum arată Habi pentru utilizatorul conectat; privat, nu se citește pentru altcineva. */
  habi: HabiChoice;
  /**
   * DU1: spațiul sesiunii, spus de baza de date. `dual` este adevărat numai pentru contul care are și agenție, și rolul
   * de platformă; în spațiul agenției, rolurile lui de mai sus sunt cele ale unui administrator de agenție.
   */
  workspace: WorkspaceState;
};


export const currentUserQueryKey = ["current-user"] as const;

/** Limita de timp pentru apelurile de sesiune: după somnul tabului pot rămâne blocate. */
export const SESSION_TIMEOUT_MS = 12_000;

export class SessionTimeoutError extends Error {
  constructor() {
    super("Sesiunea nu a răspuns");
    this.name = "SessionTimeoutError";
  }
}

export function withSessionTimeout<T>(promise: Promise<T>, ms = SESSION_TIMEOUT_MS): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new SessionTimeoutError()), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

export async function fetchCurrentUser(): Promise<CurrentUser | null> {
  const { data: userData } = await withSessionTimeout(supabase.auth.getUser());
  const user = userData.user;
  if (!user) return null;

  // Sesiune de acces temporar: aplicația se vede exact ca la utilizatorul vizat.
  // Serverul revalidează starea cererii, deci un id inventat local nu are efect.
  const impersonationId = getImpersonationId();
  if (impersonationId) {
    const session = await withSessionTimeout(
      getImpersonationSession({ data: { id: impersonationId } }).catch(() => null),
    );
    if (!session) {
      clearImpersonationId();
    } else {
      const roles = session.target.roles;
      return {
        userId: session.target.userId,
        email: session.target.email,
        profile: session.target.profile,
        organization: session.target.organization,
        roles,
        role: roles.includes("agency_admin") ? "agency_admin" : "agent",
        isSuperadmin: false,
        isAdmin: roles.includes("agency_admin"),
        orgBlocked: null,
        registration: null,
        impersonation: {
          id: session.id,
          expiresAt: session.expiresAt,
          mode: session.mode,
          reason: session.reason,
          realUserId: session.realUserId,
          realEmail: session.realEmail,
          realName: session.realName,
        },
        // Superadminul în contul altcuiva vede Habi standard și nu e întrebat nimic.
        habi: HABI_SILENT,
        workspace: NO_WORKSPACE,
      };
    }
  }



  const [{ data: profile }, { data: roleRows }, { data: blockedRaw }, { data: registration }, habiRow, workspaceRow] =
    await Promise.all([
      supabase.from("profiles").select("*").eq("id", user.id).maybeSingle(),
      supabase.from("user_roles").select("role").eq("user_id", user.id),
      supabase.rpc("org_access_blocked"),
      supabase
        .from("agency_registration_requests")
        .select("*")
        .eq("user_id", user.id)
        .maybeSingle(),
      // Citită odată cu utilizatorul, ca bula și meniul să nu arate întâi robotul standard.
      supabase.from("user_habi_looks").select("model, color, face, name, chosen_at").eq("user_id", user.id).maybeSingle(),
      // Spațiul sesiunii (DU1). Dacă nu se poate citi, nu există buton și contul rămâne în spațiul agenției.
      supabase.rpc("workspace_state").then((result) => result, () => ({ data: null, error: true })),
    ]);

  let organization: Tables<"organizations"> | null = null;
  if (profile?.organization_id) {
    const { data } = await supabase
      .from("organizations")
      .select("*")
      .eq("id", profile.organization_id)
      .maybeSingle();
    organization = data ?? null;
  }

  const roles = (roleRows ?? []).map((r) => r.role as AppRole);
  const role: AppRole = roles.includes("superadmin")
    ? "superadmin"
    : roles.includes("agency_admin")
      ? "agency_admin"
      : "agent";

  return {
    userId: user.id,
    email: user.email ?? null,
    profile: profile ?? null,
    organization,
    roles,
    role,
    isSuperadmin: roles.includes("superadmin"),
    isAdmin: roles.includes("superadmin") || roles.includes("agency_admin"),
    orgBlocked:
      blockedRaw === "suspended" ||
      blockedRaw === "archived" ||
      blockedRaw === "cancelled" ||
      blockedRaw === "expired" ||
      blockedRaw === "trial_expired" ||
      blockedRaw === "pending_approval"
        ? (blockedRaw as OrgBlockReason)
        : null,

    registration: registration ?? null,
    impersonation: null,
    habi: habiRow.error ? HABI_SILENT : habiChoiceFromRow(habiRow.data),
    workspace: workspaceRow.error ? NO_WORKSPACE : readWorkspaceState(workspaceRow.data),
  };

}

export function useCurrentUser() {
  const queryClient = useQueryClient();

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((event) => {
      // „Lead-urile agenției” nu trece în sesiunea următoare (LV1).
      if (event === "SIGNED_OUT") { clearAgencyLeadsView(); return; }
      if (event === "SIGNED_IN" || event === "USER_UPDATED") {
        void queryClient.invalidateQueries({ queryKey: currentUserQueryKey });
      }
    });
    return () => data.subscription.unsubscribe();
  }, [queryClient]);

  return useQuery({
    queryKey: currentUserQueryKey,
    queryFn: fetchCurrentUser,
    staleTime: 30_000,
    // O sesiune care nu răspunde nu se mai reîncearcă de 3 ori la rând:
    // ecranul de recuperare oferă imediat „Reîncearcă”.
    retry: (count, error) => !(error instanceof SessionTimeoutError) && count < 3,
  });
}
