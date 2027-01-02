// Regulile și textul ștergerii unui anunț, aceleași pe site și în aplicația de telefon.
export const DELETE_PROPERTY_TEXT =
  "Anunțul va fi retras de pe toate portalurile și nu va mai fi vizibil în agenție. Doar administratorul platformei îl poate restabili.";

/** Cine vede „Șterge anunțul”: superadmin, admin de agenție sau agentul responsabil. */
export function canDeleteProperty(
  user: { isSuperadmin?: boolean; isAdmin?: boolean; userId?: string } | null | undefined,
  property: { assigned_to: string | null } | null | undefined,
): boolean {
  if (!user || !property) return false;
  return Boolean(user.isSuperadmin || user.isAdmin || (user.userId && property.assigned_to === user.userId));
}
