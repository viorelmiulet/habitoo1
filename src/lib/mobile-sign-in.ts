// Cine poate intra în aplicația de telefon după autentificarea cu Google. Pur: primește rândurile citite de
// operație și întoarce hotărârea. Intrarea cu parolă nu trece pe aici.
import { orgBlockReason, orgBlockedMessage, type OrgBlockReason } from "@/lib/org-access";

export const SIGN_IN_NO_AGENCY =
  "Acest cont Google nu are o agenție în Habitoo. Creează agenția pe www.habitoo.ro sau cere o invitație administratorului.";
/** Aceeași propoziție pe care o primește un cont dezactivat după intrarea cu parolă (`getMobileProfile`). */
export const SIGN_IN_INACTIVE = "Contul este dezactivat.";

export type SignInDecision = { allowed: boolean; message: string | null };

/** Ce întoarce `public.org_access_block_info()`: motivul opririi, data expirării și dacă cel care întreabă este administrator. */
export type SignInBlock = { reason: OrgBlockReason | null; expiresAt: string | null; isAdmin: boolean };

const REASONS: OrgBlockReason[] = ["suspended", "archived", "cancelled", "pending_approval", "expired", "trial_expired"];
/** Răspunsul funcției din baza de date, citit fără încredere în forma lui. */
export function parseSignInBlock(raw: unknown): SignInBlock | null {
  if (!raw || typeof raw !== "object") return null;
  const value = raw as { reason?: unknown; expires_at?: unknown; is_admin?: unknown };
  const reason = REASONS.find((r) => r === value.reason) ?? null;
  return { reason, expiresAt: typeof value.expires_at === "string" ? value.expires_at : null, isAdmin: value.is_admin === true };
}

export function signInDecision(input: {
  profile: { organization_id: string | null; is_active: boolean | null } | null;
  superadmin: boolean;
  org: { status?: string | null; archived_at?: string | null; suspended_reason?: string | null; subscription_expires_at?: string | null } | null;
  /** Starea agenției văzută de baza de date; o agenție oprită nu își mai vede rândul, deci `org` poate lipsi. */
  block?: SignInBlock | null;
}): SignInDecision {
  const { profile, superadmin, org, block } = input;
  if (!profile) return { allowed: false, message: SIGN_IN_NO_AGENCY };
  if (!profile.is_active) return { allowed: false, message: SIGN_IN_INACTIVE };
  // Superadministratorii nu aparțin unei agenții și nu sunt opriți de starea ei, ca pe site.
  if (superadmin) return { allowed: true, message: null };
  if (!profile.organization_id) return { allowed: false, message: SIGN_IN_NO_AGENCY };
  const reason = block?.reason ?? orgBlockReason(org);
  if (!reason) return { allowed: true, message: null };
  return { allowed: false, message: orgBlockedMessage(reason, { expiresAt: block?.expiresAt ?? org?.subscription_expires_at ?? null, isAdmin: block?.isAdmin ?? true }) };
}
