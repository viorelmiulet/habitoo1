// Cine poate intra în aplicația de telefon după autentificarea cu Google. Pur: primește rândurile citite de
// operație și întoarce hotărârea. Intrarea cu parolă nu trece pe aici.
import { ORG_BLOCKED_MESSAGES, orgBlockReason } from "@/lib/org-access";

export const SIGN_IN_NO_AGENCY =
  "Acest cont Google nu are o agenție în Habitoo. Creează agenția pe www.habitoo.ro sau cere o invitație administratorului.";
/** Aceeași propoziție pe care o primește un cont dezactivat după intrarea cu parolă (`getMobileProfile`). */
export const SIGN_IN_INACTIVE = "Contul este dezactivat.";

export type SignInDecision = { allowed: boolean; message: string | null };

export function signInDecision(input: {
  profile: { organization_id: string | null; is_active: boolean | null } | null;
  superadmin: boolean;
  org: { status?: string | null; archived_at?: string | null; suspended_reason?: string | null } | null;
}): SignInDecision {
  const { profile, superadmin, org } = input;
  if (!profile) return { allowed: false, message: SIGN_IN_NO_AGENCY };
  if (!profile.is_active) return { allowed: false, message: SIGN_IN_INACTIVE };
  // Superadministratorii nu aparțin unei agenții și nu sunt opriți de starea ei, ca pe site.
  if (superadmin) return { allowed: true, message: null };
  if (!profile.organization_id) return { allowed: false, message: SIGN_IN_NO_AGENCY };
  const reason = orgBlockReason(org);
  return reason ? { allowed: false, message: ORG_BLOCKED_MESSAGES[reason] } : { allowed: true, message: null };
}
