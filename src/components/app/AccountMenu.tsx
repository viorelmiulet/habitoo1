import { Link } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { Compass, FlaskConical, HelpCircle, LifeBuoy, LogOut, Settings, ShieldCheck, UserRound } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ThemeMenuItems } from "@/components/app/ThemeSwitch";
import { useOnboardingTour } from "@/components/app/OnboardingTour";
import { useHabiTour } from "@/components/app/habi-tour/tour-context";
import { tourCopy } from "@/lib/habi-tour/tour";
import { MyHabi, useHabiCopy, useHabiNamed } from "@/components/habi/habi-look-context";
import { SupportWidget } from "@/components/app/SupportWidget";
import { UserAvatar } from "@/components/app/UserAvatar";
import type { ShellVariant } from "@/components/app/AppSidebar";
import type { CurrentUser } from "@/hooks/use-session";
import { planLabel } from "@/lib/plans";
import { CRM_HOME_TO, PLATFORM_HOME_TO, PROFILE_TO } from "@/components/app/sidebar-navigation";
import { canSwitchWorkspace, spaceOf, WorkspaceMenuItem } from "@/components/app/WorkspaceSwitch";
import { WORKSPACE_NAME } from "@/lib/workspace";

/**
 * Meniul contului, deschis din cercul auriu al barei de sus: aceleași intrări ca până acum,
 * plus agenția curentă cu planul ei, trecerea între CRM și panoul platformei, „Ghid” și „Suport”
 * (mutate aici din bara de sus, care are numai ce are modelul).
 */
export function AccountMenu({
  user,
  roleLabel,
  organizationName,
  variant,
  isDemo = false,
  onSignOut,
}: {
  user: CurrentUser;
  roleLabel: string;
  organizationName: string;
  variant: ShellVariant;
  isDemo?: boolean;
  onSignOut?: () => void;
}) {
  const habiCopy = useHabiCopy();
  const named = useHabiNamed();
  const displayName = user.profile?.full_name || user.email || "Utilizator";
  const isPlatform = variant === "platform";
  const tour = useOnboardingTour();
  const habiTour = useHabiTour();
  const wantTour = useRef(false);
  const wantGuide = useRef(false);
  const [supportOpen, setSupportOpen] = useState(false);
  // DU1: contul cu ambele roluri trece între spații de aici; celelalte conturi păstrează legătura de până acum.
  const dual = canSwitchWorkspace(user);
  const space = spaceOf(user);

  return (
    <>
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" className="hb-rnd hb-av" aria-label="Meniu utilizator" data-tour="guide-menu">
          <UserAvatar name={displayName} path={user.profile?.avatar_url} className="size-full bg-transparent text-[15px] font-extrabold text-inherit" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        sideOffset={8}
        className="w-64"
        // Turul pornește după ce meniul s-a închis și focusul a revenit pe cercul contului: de acolo îl ia și acolo îl întoarce.
        onCloseAutoFocus={() => {
          if (wantGuide.current) {
            wantGuide.current = false;
            setTimeout(tour.start, 0);
            return;
          }
          if (!wantTour.current) return;
          wantTour.current = false;
          setTimeout(habiTour.open, 0);
        }}
      >
        <DropdownMenuLabel className="space-y-0.5">
          <p className="truncate text-sm">{displayName}</p>
          <p className="truncate text-xs font-normal text-muted-foreground">{user.email}</p>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuLabel data-testid="agency-selector" className="space-y-0.5">
          <p className="truncate text-sm">{organizationName}</p>
          <p className="truncate text-xs font-normal text-muted-foreground">
            {isPlatform ? `${roleLabel} · Platformă` : `${roleLabel} · Plan ${planLabel(user.organization?.plan)}`}
          </p>
          {dual ? (
            <p data-testid="workspace-current" className="flex items-center gap-1 text-xs font-semibold text-foreground">
              <ShieldCheck className="size-3.5" aria-hidden /> Spațiu: {WORKSPACE_NAME[space]}
            </p>
          ) : null}
          {isDemo ? (
            <p data-testid="demo-badge" className="flex items-center gap-1 text-xs font-bold text-warning-text" title="Agenție de test – datele sunt fictive">
              <FlaskConical className="size-3.5" aria-hidden /> Demo / QA
            </p>
          ) : null}
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link to={PROFILE_TO}>
            <UserRound /> Profil și agenție
          </Link>
        </DropdownMenuItem>
        {user.isAdmin ? (
          <DropdownMenuItem asChild>
            <Link to="/app/settings">
              <Settings /> Utilizatori și roluri
            </Link>
          </DropdownMenuItem>
        ) : null}
        {dual ? (
          <WorkspaceMenuItem user={user} />
        ) : user.isSuperadmin ? (
          <DropdownMenuItem asChild>
            <Link to={isPlatform ? CRM_HOME_TO : PLATFORM_HOME_TO}>
              <ShieldCheck /> {isPlatform ? "Înapoi la CRM" : "Panou platformă"}
            </Link>
          </DropdownMenuItem>
        ) : null}
        <ThemeMenuItems />
        <DropdownMenuSeparator />
        {habiTour.available ? (
          <DropdownMenuItem onSelect={() => { wantTour.current = true; }} data-tour="habi-tour-open">
            <span className="grid size-4 place-items-center" aria-hidden><MyHabi full={false} still /></span> {named(tourCopy.menu)}
          </DropdownMenuItem>
        ) : null}
        {tour.available ? (
          <>
            {/* Ghidul paginii pornește după ce meniul s-a închis, ca focusul să rămână în replica lui Habi. */}
            <DropdownMenuItem disabled={!tour.hasCurrent} onSelect={() => { wantGuide.current = true; }} data-tour="guide-restart">
              <Compass /> Arată-mi pagina
            </DropdownMenuItem>
            {tour.autoStart === null ? null : (
              <DropdownMenuCheckboxItem checked={tour.autoStart} onCheckedChange={(checked) => tour.setAutoStart(checked === true)} onSelect={(event) => event.preventDefault()} data-tour="guide-auto">
                {habiCopy.guidesSwitch}
              </DropdownMenuCheckboxItem>
            )}
          </>
        ) : null}
        {isPlatform ? null : (
          <DropdownMenuItem onSelect={() => setSupportOpen(true)} data-tour="support-button">
            <LifeBuoy /> Suport
          </DropdownMenuItem>
        )}
        <DropdownMenuItem asChild>
          <a href="https://docs.lovable.dev" target="_blank" rel="noreferrer">
            <HelpCircle /> Ajutor
          </a>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={onSignOut}>
          <LogOut /> Deconectare
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
    {isPlatform ? null : (
      <>
        {/* Ghidul „Suport” deschide fereastra fără să treacă prin meniu. */}
        <button type="button" tabIndex={-1} aria-hidden className="sr-only" data-tour="support-open" onClick={() => setSupportOpen(true)} />
        <SupportWidget open={supportOpen} onOpenChange={setSupportOpen} />
      </>
    )}
    </>
  );
}
