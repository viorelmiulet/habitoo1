/**
 * Ecranul principal al aplicației: sus conținutul din modelul aprobat (AgencyHome), dedesubt
 * rezumatul zilei și extrasele pe rol.
 * - `agent` → „ziua mea” (ce trebuie făcut acum)
 * - `agency_admin` → „unde pierdem” (blocajele agenției)
 * Superadminul fără agenție intră direct în panoul platformei.
 */
import { createFileRoute, Navigate } from "@tanstack/react-router";
import { DetailSkeleton } from "@/components/app/LoadingState";
import { useCurrentUser } from "@/hooks/use-session";
import { AgentDashboard } from "@/components/app/dashboard/AgentDashboard";
import { ManagerDashboard } from "@/components/app/dashboard/ManagerDashboard";
import { HomeDashboard } from "@/components/app/dashboard/HomeDashboard";
import { appHead } from "@/components/app/app-head";
import { dashboardHomeFor } from "@/lib/superadmin-status";
import { DailyBriefCard } from "@/components/app/dashboard/DailyBriefCard";
import { LivePublishCard } from "@/components/app/dashboard/LivePublishCard";
import { AgencyHome } from "@/components/app/home/AgencyHome";
import { agencyNavFor, withMarketDataNav } from "@/components/app/AppSidebar";
import { filterAiNavigation } from "@/components/app/sidebar-navigation";
import { useAiFeatures } from "@/hooks/use-ai-features";
import { TourInviteRow } from "@/components/app/habi-tour/TourInviteRow";

export const Route = createFileRoute("/_authenticated/app/")({
  head: () => {
    const head = appHead("Azi și agenda ta — Habitoo CRM");
    const description = "Rezumatul zilnic Habitoo CRM: activități, lead-uri, potriviri și proprietăți care au nevoie de atenție.";
    return { ...head, meta: [...head.meta, { name: "description", content: description }, { property: "og:title", content: "Azi și agenda ta — Habitoo CRM" }, { property: "og:description", content: description }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] };
  },
  component: DashboardPage,
});

function DashboardPage() {
  const { data: user, isLoading } = useCurrentUser();
  const { features } = useAiFeatures();

  if (isLoading || !user) return <DetailSkeleton />;

  // Superadminul care nu impersonează nicio agenție nu are ce căuta pe dashboardul
  // agenției: intră direct în panoul platformei, fără ecran intermediar.
  if (dashboardHomeFor(user) === "/superadmin") return <Navigate to="/superadmin" replace />;

  const firstName = (user.profile?.full_name || user.email || "").trim().split(/\s+/)[0] || "coleg";
  // Aceleași intrări ca în meniu: „Toate funcțiile” arată doar ce are voie rolul și abonamentul.
  const groups = withMarketDataNav(filterAiNavigation(agencyNavFor(user.isAdmin), features), user.isSuperadmin);

  return (
    <div data-own-motion className="space-y-4">
      {/* Publicarea în desfășurare apare sus doar cât există una activă. */}
      <LivePublishCard userId={user.userId} />
      {/* Cine a oprit ghidurile automate vede doar invitația la tur, pe care o poate închide definitiv. */}
      <TourInviteRow />
      <AgencyHome userId={user.userId} organizationId={user.organization?.id} firstName={firstName} agencyName={user.organization?.name ?? null} isAdmin={user.isAdmin} groups={groups} />
      <div className="hb-lower space-y-4">
        {user.organization?.id ? <DailyBriefCard userId={user.userId} organizationId={user.organization.id} /> : null}
        <HomeDashboard organizationId={user.organization?.id} />
        <div data-tour="dashboard-work" className="space-y-4">
          {user.role === "agent" ? <AgentDashboard /> : <ManagerDashboard />}
        </div>
      </div>
    </div>
  );
}
