import { createFileRoute, Navigate, Outlet, useLocation } from "@tanstack/react-router";
import { PageTransition } from "@/components/motion";
import { AppShell } from "@/components/app/AppShell";
import { usePresenceHeartbeat } from "@/hooks/use-presence-heartbeat";
import { superadminNav } from "@/components/app/AppSidebar";
import { ShellLoading } from "@/components/app/LoadingState";
import { appHead } from "@/components/app/app-head";
import { useCurrentUser } from "@/hooks/use-session";
import { canAccessSuperadmin } from "@/lib/superadmin-status";
import { canSwitchWorkspace, WorkspaceOffer } from "@/components/app/WorkspaceSwitch";

export const Route = createFileRoute("/_authenticated/superadmin")({
  head: () => appHead("Habitoo CRM — administrare platformă"),
  component: SuperadminLayout,
});

function SuperadminLayout() {
  const { data: user, isLoading } = useCurrentUser();
  usePresenceHeartbeat(Boolean(user) && !user?.impersonation);
  const pathname = useLocation({ select: (location) => location.pathname });

  if (isLoading) return <ShellLoading label="Se încarcă panoul platformei…" />;
  if (!user) return <Navigate to="/login" />;
  // DU1: contul cu ambele roluri, aflat în agenția lui, primește propunerea de comutare, nu o trimitere în altă parte.
  if (!canAccessSuperadmin(user) && canSwitchWorkspace(user)) return <WorkspaceOffer user={user} target="platform" bare />;
  if (!canAccessSuperadmin(user)) return <Navigate to="/app" />;

  return (
    <AppShell user={user} groups={superadminNav} variant="platform">
      <PageTransition pageKey={pathname}><Outlet /></PageTransition>
    </AppShell>
  );
}
