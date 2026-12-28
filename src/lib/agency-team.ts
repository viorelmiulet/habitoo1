// Pagina „Agenți”: forma datelor și regulile fără server, folosite de site și de aplicația de telefon.
import type { PlanKey } from "@/lib/plans";
import { normalizeRoMobile } from "@/lib/user-profile";

export type TeamMember = {
  id: string;
  full_name: string;
  email: string | null;
  phone: string | null;
  job_title: string | null;
  avatar_url: string | null;
  is_active: boolean;
  created_at: string;
  roles: string[];
  invited: boolean;
};

export type TeamOverview = {
  organizationId: string;
  organizationName: string;
  plan: PlanKey;
  planLabel: string;
  /** `null` = fără limită de agenți (planul Unlimited). */
  seatLimit: number | null;

  seatsUsed: number;
  canInvite: boolean;
  upgradeHint: string | null;
  members: TeamMember[];
};

export type TeamFilter = "all" | "active" | "inactive" | "invited" | "nophone";

export const TEAM_FILTERS: { key: TeamFilter; label: string; match: (m: TeamMember) => boolean }[] = [
  { key: "all", label: "Toți", match: () => true },
  { key: "active", label: "Activi", match: (m) => m.is_active },
  { key: "inactive", label: "Inactivi", match: (m) => !m.is_active },
  { key: "invited", label: "Invitații", match: (m) => m.invited },
  { key: "nophone", label: "Fără telefon", match: (m) => normalizeRoMobile(m.phone) === null },
];

/** Ce poate face managerul asupra unui membru; aceleași reguli ca înainte. */
export function memberPermissions(member: TeamMember, currentUserId: string | undefined) {
  const isAgent = member.roles.includes("agent");
  const isSelf = member.id === currentUserId;
  return {
    canEdit: (isAgent && !member.roles.includes("agency_admin")) || isSelf,
    canToggle: isAgent && !isSelf,
    canRemove: isAgent && !isSelf,
    canMove: true,
  };
}
