import { Link } from "@tanstack/react-router";
import type { RefObject } from "react";
import { Compass, FlaskConical, Menu, ShieldCheck } from "lucide-react";
import { GlobalSearch } from "@/components/app/GlobalSearch";
import { QuickAdd } from "@/components/app/QuickAdd";
import { NotificationsMenu } from "@/components/app/NotificationsMenu";
import { SupportWidget } from "@/components/app/SupportWidget";
import { AccountMenu } from "@/components/app/AccountMenu";
import { type ShellVariant } from "@/components/app/AppSidebar";
import topbarMarkDark from "@/assets/habitoo-mark-light.png.asset.json";
import { useOnboardingTour } from "@/components/app/OnboardingTour";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import type { CurrentUser } from "@/hooks/use-session";

/** Clopoțelul din model (același desen ca în bara de sus a modelului aprobat). */
function FrameBell({ className, ...rest }: { className?: string; "data-bell"?: boolean }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className={className} {...rest}>
      <path d="M6 9a6 6 0 0 1 12 0v5l2 3H4l2-3zM10 20h4" />
    </svg>
  );
}

/** Bara de sus din model: căutarea, „+ Adaugă”, clopoțelul cu necitite și cercul auriu al contului. */
export function Topbar({
  user,
  onOpenMenu,
  menuTriggerRef,
  isDemo = false,
  variant = "agency",
  roleLabel,
  organizationName,
  onSignOut,
}: {
  user: CurrentUser;
  onOpenMenu: () => void;
  menuTriggerRef?: RefObject<HTMLButtonElement | null>;
  isDemo?: boolean;
  variant?: ShellVariant;
  roleLabel: string;
  organizationName: string;
  onSignOut?: () => void;
}) {
  const tour = useOnboardingTour();
  const isPlatform = variant === "platform";

  return (
    <header className="hb-top">
      <div className="md:hidden">
        <button ref={menuTriggerRef} type="button" className="hb-rnd" onClick={onOpenMenu} aria-label="Deschide meniul de navigare">
          <Menu />
        </button>
      </div>

      <Link to={isPlatform ? "/superadmin" : "/app"} className="flex size-[46px] shrink-0 items-center justify-center max-[479px]:hidden md:hidden" aria-label="Habitoo CRM — acasă">
        {/* Tema deschisă păstrează /favicon.png; pe fundal închis sigla bleumarin ar dispărea. */}
        <img src="/favicon.png" alt="Habitoo CRM" className="block size-8 object-contain dark:hidden" loading="eager" decoding="async" />
        <img src={topbarMarkDark.url} alt="Habitoo CRM" className="hidden size-8 object-contain dark:block" loading="eager" decoding="async" />
      </Link>

      <div className="hidden min-w-0 max-w-[520px] flex-1 md:block">
        <GlobalSearch />
      </div>

      <span className="min-w-0 flex-1" />

      <div className="md:hidden">
        <GlobalSearch compact />
      </div>

      {isDemo ? (
        <span
          data-testid="demo-badge"
          className="hidden items-center gap-1 rounded-full border border-warning/40 bg-warning/15 px-2.5 py-1 text-[11px] font-medium tracking-wide text-warning-foreground uppercase xl:inline-flex"
          title="Agenție de test – datele sunt fictive"
        >
          <FlaskConical className="size-3.5" /> Demo / QA
        </span>
      ) : null}

      {isPlatform ? (
        <span className="hidden items-center gap-1 rounded-full border border-gold/40 bg-gold/10 px-2.5 py-1 text-[11px] font-medium tracking-wide text-gold-dark uppercase xl:inline-flex">
          <ShieldCheck className="size-3.5" /> Platformă
        </span>
      ) : (
        /* Sub 768 px adăugarea rapidă e plusul din bara de jos (MobileNav). */
        <div className="hidden md:flex">
          <QuickAdd />
        </div>
      )}

      {tour.available ? (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button type="button" className="hb-rnd" data-tour="guide-menu" aria-label="Ghid">
              <Compass />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem disabled={!tour.hasCurrent} onSelect={tour.start}>Repornește ghidul paginii</DropdownMenuItem>
            <DropdownMenuItem onSelect={tour.openLibrary}>Toate ghidurile și setările</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      ) : null}

      {isPlatform ? null : <SupportWidget triggerClassName="hb-rnd" />}

      <NotificationsMenu userId={user.userId} triggerClassName="hb-rnd" badgeClassName="hb-rnd-count" bell={FrameBell} />

      <AccountMenu user={user} roleLabel={roleLabel} organizationName={organizationName} variant={variant} onSignOut={onSignOut} />
    </header>
  );
}
