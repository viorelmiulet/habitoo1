import { Link } from "@tanstack/react-router";
import { ArrowRight, Menu } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { publicNav } from "./public-nav";
import { PublicLogo } from "./PublicLogo";
import { PublicThemeSwitch } from "./PublicThemeSwitch";
import { CrmLink } from "./CrmLink";
import { cn } from "@/lib/utils";
import { useHeaderPill } from "./use-header-pill";
import { usePublicMenuScrollLock } from "./use-public-menu-scroll-lock";

export const navyButton = "ds-btn ds-btn-primary btn-lift";

export function PublicHeader() {
  const [open, setOpen] = useState(false);
  usePublicMenuScrollLock(open);
  const pill = useHeaderPill();

  return (
    <header className={cn("mk-header sticky top-0 z-40", pill && "mk-header--pill")}>
      <span aria-hidden className="mk-header__bar" />
      <span aria-hidden className="mk-header__pill" />
      <div className="mk-header__content mx-auto grid h-16 w-full max-w-7xl grid-cols-[minmax(0,1fr)_auto] items-center gap-4 px-4 sm:px-6 lg:h-[72px] lg:grid-cols-[auto_1fr_auto] lg:gap-2 lg:px-6">
        <Link
          to="/"
          className="flex h-full w-fit items-center"
          aria-label="Habitoo CRM — pagina principală"
        >
          <PublicLogo width={85} height={40} priority className="block h-9 w-auto max-w-none object-contain lg:h-10" />
          <span className="ml-3 hidden rounded-md border border-[color:var(--ds-line-strong)] px-1.5 py-0.5 font-mono text-[10px] tracking-wider ds-ai sm:inline">Habi – asistentul AI</span>
        </Link>

        <nav aria-label="Navigare principală" className="hidden items-center justify-center lg:flex">
          {publicNav.map((item) => (
            <Link
              key={item.to}
              to={item.to}
              className="whitespace-nowrap rounded-lg px-1.5 py-2 text-[15px] font-medium text-navy-foreground transition-colors hover:bg-surface/10 hover:text-surface"
              activeProps={{ className: "bg-surface/10 text-surface" }}
            >
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="hidden items-center justify-end gap-1 lg:flex">
          <PublicThemeSwitch />
          <Button asChild variant="ghost" className="h-10 rounded-full px-3 text-[15px] text-surface hover:bg-surface/10 hover:text-surface">
            <CrmLink to="/login">Autentificare</CrmLink>
          </Button>
          <Button asChild className="ds-btn ds-btn-primary btn-lift h-11 px-3">
            <CrmLink to="/register">
              Creează agenția <ArrowRight />
            </CrmLink>
          </Button>
        </div>

        <div className="flex items-center justify-end gap-2 lg:hidden">
          <Button asChild variant="ghost" size="sm" className="hidden h-10 rounded-full text-surface hover:bg-surface/10 hover:text-surface sm:inline-flex">
            <CrmLink to="/login">Autentificare</CrmLink>
          </Button>
          <PublicThemeSwitch />
          <Sheet open={open} onOpenChange={setOpen}>
            <SheetTrigger asChild>
              <Button variant="outline" size="icon" className="size-11 rounded-full border-[color:var(--ds-line-strong)] bg-transparent text-navy-foreground hover:bg-surface/10 hover:text-surface" aria-label="Deschide meniul">
                <Menu />
              </Button>
            </SheetTrigger>
            <SheetContent side="right" className="mk-root public-mobile-menu w-[88vw] max-w-sm border-border">
              <SheetHeader className="public-mobile-menu__header text-left">
                <SheetTitle className="sr-only">Meniu</SheetTitle>
                <SheetDescription className="sr-only">Navigare Habitoo CRM</SheetDescription>
                <Link
                  to="/"
                  onClick={() => setOpen(false)}
                  className="block w-36"
                  aria-label="Habitoo CRM — pagina principală"
                >
                  <PublicLogo width={85} height={40} className="h-9 w-auto" />
                </Link>
              </SheetHeader>
              <div className="public-mobile-menu__scroll">
              <nav aria-label="Navigare mobilă" className="public-mobile-menu__links flex flex-col gap-2">
                {publicNav.map((item) => (
                  <Link
                    key={item.to}
                    to={item.to}
                    onClick={() => setOpen(false)}
                    className="flex min-h-12 items-center rounded-2xl px-4 text-base font-semibold text-foreground hover:bg-muted"
                    activeProps={{ className: "bg-muted" }}
                  >
                    {item.label}
                  </Link>
                ))}
              </nav>
              <div className="mt-4 border-t border-border pt-4">
                <PublicThemeSwitch withLabel />
              </div>
              </div>
              <div className="public-mobile-menu__actions grid gap-3">
                <Button asChild className="ds-btn ds-btn-primary btn-lift h-12">
                  <CrmLink to="/register" onClick={() => setOpen(false)}>
                    Creează agenția <ArrowRight />
                  </CrmLink>
                </Button>
                <Button asChild variant="outline" className="h-12 rounded-full">
                  <CrmLink to="/login" onClick={() => setOpen(false)}>
                    Autentificare
                  </CrmLink>
                </Button>
              </div>
            </SheetContent>
          </Sheet>
        </div>
      </div>
    </header>
  );
}
