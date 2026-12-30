import { Link, type LinkProps } from "@tanstack/react-router";
import { Menu } from "lucide-react";
import { HbIcon, type HbGlyph } from "@/components/icons/HbIcon";
import type { ShellVariant } from "@/components/app/AppSidebar";
import { QuickAdd } from "@/components/app/QuickAdd";

type Item = { label: string; to: LinkProps["to"]; icon: HbGlyph; exact?: boolean };

const agencyLeft: Item[] = [
  { label: "Acasă", to: "/app", icon: "hom", exact: true },
  { label: "Proprietăți", to: "/app/properties", icon: "pro" },
];
const agencyRight: Item[] = [{ label: "Lead-uri", to: "/app/leads", icon: "lea" }];

const platformItems: Item[] = [
  { label: "Acasă", to: "/superadmin", icon: "hom", exact: true },
  { label: "Agenții", to: "/superadmin/agencies", icon: "age" },
  { label: "Utilizatori", to: "/superadmin/users", icon: "usr" },
  { label: "Audit", to: "/superadmin/audit", icon: "sca" },
];

const itemClass =
  "hb-h group flex h-16 min-w-12 flex-col items-center justify-center gap-1 text-[11px] font-semibold text-muted-foreground transition-colors hover:text-foreground";

function NavItem({ item }: { item: Item }) {
  return (
    <li>
      <Link
        to={item.to}
        activeOptions={{ exact: item.exact }}
        className={itemClass}
        activeProps={{ className: "!text-foreground font-extrabold", "aria-current": "page" }}
      >
        <HbIcon glyph={item.icon} size="s" />
        <span className="max-w-full truncate leading-none">{item.label}</span>
      </Link>
    </li>
  );
}

/** Bară de navigare fixă pe mobil (sub 768px) cu cele mai folosite secțiuni. */
export function MobileNav({
  variant = "agency",
  onOpenMenu,
}: {
  variant?: ShellVariant;
  onOpenMenu: () => void;
}) {
  const isPlatform = variant === "platform";
  return (
    <nav
      aria-label="Navigare rapidă"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-surface pb-[env(safe-area-inset-bottom)] md:hidden"
    >
      <ul className="grid grid-cols-5">
        {isPlatform ? (
          platformItems.map((item) => <NavItem key={String(item.to)} item={item} />)
        ) : (
          <>
            {agencyLeft.map((item) => (
              <NavItem key={String(item.to)} item={item} />
            ))}
            <li className="flex h-16 items-start justify-center" data-mobile-quick-add>
              <span data-tour-key="add" className="inline-flex"><QuickAdd variant="mobile-nav" /></span>
            </li>
            {agencyRight.map((item) => (
              <NavItem key={String(item.to)} item={item} />
            ))}
          </>
        )}
        <li>
          <button
            type="button"
            onClick={onOpenMenu}
            className={`${itemClass} w-full`}
            aria-label="Deschide meniul complet"
          >
            <span className="grid size-8 place-items-center"><Menu className="size-[22px]" /></span>
            <span className="leading-none">Meniu</span>
          </button>
        </li>
      </ul>
    </nav>
  );
}
