import { Link } from "@tanstack/react-router";
import { HelpCircle, LogOut, Settings, ShieldCheck, UserRound } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ThemeMenuItems } from "@/components/app/ThemeSwitch";
import { UserAvatar } from "@/components/app/UserAvatar";
import type { ShellVariant } from "@/components/app/AppSidebar";
import type { CurrentUser } from "@/hooks/use-session";
import { planLabel } from "@/lib/plans";
import { CRM_HOME_TO, PLATFORM_HOME_TO, PROFILE_TO } from "@/components/app/sidebar-navigation";

/**
 * Meniul contului, deschis din cercul auriu al barei de sus: aceleași intrări ca până acum,
 * plus agenția curentă cu planul ei și trecerea între CRM și panoul platformei.
 */
export function AccountMenu({
  user,
  roleLabel,
  organizationName,
  variant,
  onSignOut,
}: {
  user: CurrentUser;
  roleLabel: string;
  organizationName: string;
  variant: ShellVariant;
  onSignOut?: () => void;
}) {
  const displayName = user.profile?.full_name || user.email || "Utilizator";
  const isPlatform = variant === "platform";

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" className="hb-rnd hb-av" aria-label="Meniu utilizator">
          <UserAvatar name={displayName} path={user.profile?.avatar_url} className="size-full bg-transparent text-[15px] font-extrabold text-inherit" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" sideOffset={8} className="w-64">
        <DropdownMenuLabel className="space-y-0.5">
          <p className="truncate text-sm">{displayName}</p>
          <p className="truncate text-xs font-normal text-muted-foreground">{user.email}</p>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuLabel data-testid="agency-selector" className="space-y-0.5">
          <p className="truncate text-sm">{organizationName}</p>
          <p className="truncate text-xs font-normal text-muted-foreground">
            {isPlatform ? roleLabel : `${roleLabel} · Plan ${planLabel(user.organization?.plan)}`}
          </p>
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
        {user.isSuperadmin ? (
          <DropdownMenuItem asChild>
            <Link to={isPlatform ? CRM_HOME_TO : PLATFORM_HOME_TO}>
              <ShieldCheck /> {isPlatform ? "Înapoi la CRM" : "Panou platformă"}
            </Link>
          </DropdownMenuItem>
        ) : null}
        <ThemeMenuItems />
        <DropdownMenuSeparator />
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
  );
}
