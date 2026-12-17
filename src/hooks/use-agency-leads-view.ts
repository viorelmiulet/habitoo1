import { useCallback, useSyncExternalStore } from "react";
import { useCurrentUser } from "@/hooks/use-session";
import { readAgencyLeadsView, subscribeAgencyLeadsView, writeAgencyLeadsView } from "@/lib/agency-leads-view";

export type AgencyLeadsView = {
  /** Doar adminul agenției și superadminul pot porni vizualizarea agenției. */
  canToggle: boolean;
  /** Oprit implicit la fiecare sesiune nouă de autentificare. */
  showAgency: boolean;
  setShowAgency: (value: boolean) => void;
  /** Utilizatorul căruia i se aplică „doar ale mele” când vizualizarea agenției e oprită; altfel null. */
  ownUserId: string | null;
};

/** LV1 — aceeași stare pentru pagina Lead-uri și widgeturile de lead-uri de pe Acasă. */
export function useAgencyLeadsView(): AgencyLeadsView {
  const { data: user } = useCurrentUser();
  const userId = user?.userId ?? null;
  const canToggle = Boolean(userId && user?.isAdmin);
  const stored = useSyncExternalStore(subscribeAgencyLeadsView, () => readAgencyLeadsView(userId), () => false);
  const showAgency = canToggle && stored;
  const setShowAgency = useCallback((value: boolean) => {
    if (userId && canToggle) writeAgencyLeadsView(userId, value);
  }, [userId, canToggle]);
  return { canToggle, showAgency, setShowAgency, ownUserId: canToggle && !showAgency ? userId : null };
}
