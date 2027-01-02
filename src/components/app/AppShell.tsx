import { useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useNavigate, useRouterState } from "@tanstack/react-router";
import { FlaskConical } from "lucide-react";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AppSidebar, type NavGroup, type ShellVariant } from "@/components/app/AppSidebar";
import { Topbar } from "@/components/app/Topbar";
import { MobileNav } from "@/components/app/MobileNav";
import { useQuery } from "@tanstack/react-query";
import { useWhatsappUnreadState } from "@/hooks/use-whatsapp-unread";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getMenuCounts } from "@/lib/menu-counts.functions";
import { activeNavigationItem, activeTab, shellBadges } from "@/components/app/sidebar-navigation";
import { ImpersonationBanner } from "@/components/app/ImpersonationBanner";
import { ActiveAccessBanner } from "@/components/app/AccountAccessCard";
import { SubscriptionBanner } from "@/components/app/SubscriptionBanner";
import { TrialBanner } from "@/components/app/TrialBanner";
import { OnboardingTourProvider } from "@/components/app/OnboardingTour";
import { HabiTourProvider } from "@/components/app/habi-tour/HabiTour";
import { useHabiTourActive } from "@/components/app/habi-tour/tour-store";
import { DynamicFeedRegistry } from "./DynamicFeedRegistry";

import { useApplyTheme } from "@/hooks/use-theme";
import { useSidebarCollapsed } from "@/hooks/use-sidebar-state";
import { WorkspaceSwitch } from "@/components/app/WorkspaceSwitch";
import { roleLabels } from "@/lib/labels";

import type { CurrentUser } from "@/hooks/use-session";
import { clearAuthenticatedSession } from "@/lib/sign-out";

/** Între 768 și 1020 px meniul este restrâns automat, ca în modelul aprobat. */
const NARROW_QUERY = "(min-width: 768px) and (max-width: 1020px)";
function subscribeNarrow(onChange: () => void) {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return () => undefined;
  const mql = window.matchMedia(NARROW_QUERY);
  mql.addEventListener("change", onChange);
  return () => mql.removeEventListener("change", onChange);
}
function useNarrowMenu() {
  return useSyncExternalStore(
    subscribeNarrow,
    () => typeof window.matchMedia === "function" && window.matchMedia(NARROW_QUERY).matches,
    () => false,
  );
}

import { PageGlyphProvider, PageTabsProvider } from "@/components/app/page-glyph";
export { PageGlyphProvider, usePageGlyph } from "@/components/app/page-glyph";

/**
 * Shell-ul zonei autentificate: sidebar colapsabil (desktop), drawer + bară
 * inferioară (mobil), topbar compact, banner DEMO. `variant="platform"`
 * oferă o identitate vizuală distinctă pentru Superadmin.
 */
export function AppShell({
  user,
  groups,
  variant = "agency",
  children,
}: {
  user: CurrentUser;
  groups: NavGroup[];
  variant?: ShellVariant;
  children: React.ReactNode;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuTriggerRef = useRef<HTMLButtonElement>(null);
  const { collapsed, toggle } = useSidebarCollapsed();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  useApplyTheme();

  const isPlatform = variant === "platform";
  const orgName = isPlatform
    ? "Habitoo CRM"
    : (user.organization?.name ?? (user.isSuperadmin ? "Administrare platformă" : "Agenția mea"));
  const isDemo = !isPlatform && user.organization?.is_demo === true;
  const roleLabel = roleLabels[user.role];

  const narrow = useNarrowMenu();
  // Cât rulează turul cu Habi, meniul mobil nu prinde focusul și nu se închide singur: replica turului stă lângă el.
  const touring = useHabiTourActive();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const hash = useRouterState({ select: (state) => state.location.hash });
  const currentItem = activeNavigationItem(pathname, hash, groups);
  const onMenuPage = Boolean(currentItem) && (pathname === String(currentItem?.to) || activeTab(pathname, currentItem).shown);
  const pageGlyph = onMenuPage && currentItem ? currentItem.icon : null;
  const pageTabs = useMemo(() => ({ pathname, item: currentItem }), [pathname, currentItem]);

  // O singură cerere ușoară pentru toate insignele meniului; la eroare nu apare nicio insignă.
  const loadCounts = useServerFn(getMenuCounts);
  const scope = isPlatform ? "platform" : "agency";
  const menuCounts = useQuery({
    queryKey: ["menu-counts", scope, user.userId],
    enabled: isPlatform ? user.isSuperadmin : Boolean(user.organization),
    queryFn: () => loadCounts({ data: { scope } }),
    refetchInterval: 60_000,
    retry: false,
  });
  const { count: whatsappUnread } = useWhatsappUnreadState(user.userId, !isPlatform);
  const badges = shellBadges({ whatsapp: whatsappUnread, counts: menuCounts.isError ? undefined : menuCounts.data });

  const signOut = async () => {
    await clearAuthenticatedSession(queryClient);
    await navigate({ to: "/login", replace: true });
  };

  const sidebarProps = { groups, variant, user, badges };

  return (
    <TooltipProvider delayDuration={150}>
      <OnboardingTourProvider user={user} openMenu={() => setMenuOpen(true)} closeMenu={() => setMenuOpen(false)}>
      <HabiTourProvider user={user} groups={groups} enabled={!isPlatform} openMenu={() => setMenuOpen(true)} closeMenu={() => setMenuOpen(false)}>
        <div data-app-shell data-menu={collapsed ? "mini" : "full"} className="min-h-screen bg-background">
          <a
            href="#continut"
            className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-primary focus:px-3 focus:py-2 focus:text-sm focus:text-primary-foreground"
          >
            Sari la conținut
          </a>

          <aside className="hb-aside">
            <AppSidebar {...sidebarProps} collapsed={collapsed} narrow={narrow} onToggleCollapse={toggle} />
          </aside>

          <Sheet open={menuOpen} onOpenChange={setMenuOpen} modal={!touring}>
            <SheetContent
              side="left"
              onInteractOutside={(event) => { if (touring || document.querySelector('[data-guide="first-steps"]')) event.preventDefault(); }}
              onOpenAutoFocus={(event) => { if (touring) event.preventDefault(); }}
              className="w-[min(85vw,300px)] p-0"
              aria-describedby={undefined}
              overlayClassName="bg-navy/70"
              onCloseAutoFocus={(event) => {
                event.preventDefault();
                menuTriggerRef.current?.focus();
              }}
            >
              <SheetTitle className="sr-only">Meniu de navigare</SheetTitle>
              <AppSidebar {...sidebarProps} onNavigate={() => setMenuOpen(false)} />
            </SheetContent>
          </Sheet>

          <div className="hb-main">
            <Topbar
              user={user}
              onOpenMenu={() => setMenuOpen(true)}
              menuTriggerRef={menuTriggerRef}
              isDemo={isDemo}
              variant={variant}
              roleLabel={roleLabel}
              organizationName={orgName}
              onSignOut={signOut}
            />
            <WorkspaceSwitch user={user} bar />
            <ImpersonationBanner user={user} />
            <SubscriptionBanner user={user} />
            <TrialBanner user={user} />
            <ActiveAccessBanner enabled={!user.impersonation} />

            {isDemo ? (
              <div
                role="status"
                className="flex items-center justify-center gap-2 border-b border-warning/40 bg-warning/15 px-4 py-1.5 text-center text-xs font-medium text-warning-foreground"
              >
                <FlaskConical className="size-3.5 shrink-0" />
                <span>
                  Lucrezi în agenția <strong>DEMO / QA</strong> – toate datele sunt fictive și pot
                  fi resetate oricând de un superadmin.
                </span>
              </div>
            ) : null}
            <main id="continut" tabIndex={-1} className="hb-view space-y-6">
              <PageTabsProvider value={pageTabs}>
                <PageGlyphProvider value={pageGlyph}>
                  <DynamicFeedRegistry>{children}</DynamicFeedRegistry>
                </PageGlyphProvider>
              </PageTabsProvider>
            </main>
          </div>

          <MobileNav variant={variant} onOpenMenu={() => setMenuOpen(true)} />
        </div>
      </HabiTourProvider>
      </OnboardingTourProvider>
    </TooltipProvider>
  );
}
