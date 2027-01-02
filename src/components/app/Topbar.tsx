import { Link } from "@tanstack/react-router";
import type { RefObject } from "react";
import { Menu } from "lucide-react";
import { GlobalSearch } from "@/components/app/GlobalSearch";
import { QuickAdd } from "@/components/app/QuickAdd";
import { NotificationsMenu } from "@/components/app/NotificationsMenu";
import { AccountMenu } from "@/components/app/AccountMenu";
import { WorkspaceSwitch } from "@/components/app/WorkspaceSwitch";
import { type ShellVariant } from "@/components/app/AppSidebar";
import topbarMarkDark from "@/assets/habitoo-mark-light.png.asset.json";
import type { CurrentUser } from "@/hooks/use-session";

/** Clopoțelul din model (același desen ca în bara de sus a modelului aprobat). */
function FrameBell({ className, ...rest }: { className?: string; "data-bell"?: boolean }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className={className} {...rest}>
      <path d="M6 9a6 6 0 0 1 12 0v5l2 3H4l2-3zM10 20h4" />
    </svg>
  );
}

/** Bara de sus din model, numai cu ce are el: căutarea, „+ Adaugă”, clopoțelul cu necitite și cercul auriu al contului (unde stau și Ghid și Suport). */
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

      {/* Baza de 28 px este spațiul interior al câmpului din model: așa iese aceeași lățime ca acolo. */}
      <div data-tour-key="q" className="hidden min-w-0 max-w-[520px] flex-1 md:block" style={{ flexBasis: 28 }}>
        <GlobalSearch />
      </div>

      <span className="min-w-0 flex-1" />

      <div data-tour-key="q" className="md:hidden">
        <GlobalSearch compact />
      </div>

      {/* Sub 768 px adăugarea rapidă e plusul din bara de jos (MobileNav). */}
      {isPlatform ? null : (
        <div data-tour-key="add" className="hidden md:flex">
          <QuickAdd />
        </div>
      )}

      {/* DU1: contul cu ambele roluri vede mereu în ce spațiu este și butonul de trecere. */}
      <WorkspaceSwitch user={user} />

      <div data-tour-key="bell" className="flex">
        <NotificationsMenu userId={user.userId} triggerClassName="hb-rnd" badgeClassName="hb-rnd-count" bell={FrameBell} />
      </div>

      <AccountMenu user={user} isDemo={isDemo} roleLabel={roleLabel} organizationName={organizationName} variant={variant} onSignOut={onSignOut} />
    </header>
  );
}
