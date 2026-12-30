import { Link } from "@tanstack/react-router";
import { useState } from "react";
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
import { usePublicMenuScrollLock } from "./use-public-menu-scroll-lock";
import { VersionTag } from "@/components/VersionTag";
import { HABITOO_VERSION_LABEL } from "@/lib/release";

export const navyButton = "ds-btn ds-btn-primary btn-lift";

/**
 * Antetul site-ului public, ca în `docs/model-site.html`: bară simplă lipită sus, sigla reală, paginile,
 * comutatorul de temă, „Autentificare” și butonul auriu. Sub lățimea la care nu mai încap toate
 * (1280 px, regula `.sp-nav` din `src/styles.css`), paginile și cele două acțiuni trec în butonul „Meniu”.
 */
export function PublicHeader() {
  const [open, setOpen] = useState(false);
  usePublicMenuScrollLock(open);

  return (
    <header className="sp-head">
      <div className="sp-w sp-head__in">
        <Link to="/" className="sp-logo" aria-label={`${HABITOO_VERSION_LABEL} — pagina principală`}>
          <PublicLogo width={85} height={40} priority className="block h-10 w-auto max-w-none object-contain" />
          <VersionTag />
        </Link>

        <nav aria-label="Navigare principală" className="sp-nav">
          {publicNav.map((item) => (
            <Link key={item.to} to={item.to} className="sp-navlink">
              {item.label}
            </Link>
          ))}
        </nav>
        <span aria-hidden className="sp-head__gap" />

        <PublicThemeSwitch />
        <CrmLink to="/login" className="sp-navlink sp-head__login">Autentificare</CrmLink>
        <CrmLink to="/register" className="sp-gb sp-head__cta">Creează agenția</CrmLink>

        <Sheet open={open} onOpenChange={setOpen}>
          <SheetTrigger asChild>
            <button type="button" className="sp-gh sp-head__menu" aria-label="Deschide meniul">
              Meniu
            </button>
          </SheetTrigger>
          <SheetContent side="right" className="mk-root public-mobile-menu w-[88vw] max-w-sm border-border">
            <SheetHeader className="public-mobile-menu__header text-left">
              <SheetTitle className="sr-only">Meniu</SheetTitle>
              <SheetDescription className="sr-only">Navigare Habitoo CRM</SheetDescription>
              <Link to="/" onClick={() => setOpen(false)} className="flex w-fit items-center" aria-label={`${HABITOO_VERSION_LABEL} — pagina principală`}>
                <PublicLogo width={85} height={40} className="h-9 w-auto" />
                <VersionTag />
              </Link>
            </SheetHeader>
            <div className="public-mobile-menu__scroll">
              <nav aria-label="Navigare mobilă" className="public-mobile-menu__links flex flex-col gap-1">
                {publicNav.map((item) => (
                  <Link key={item.to} to={item.to} onClick={() => setOpen(false)} className="sp-navlink min-h-12 px-4 text-base">
                    {item.label}
                  </Link>
                ))}
              </nav>
              <div className="mt-4 border-t border-border pt-4">
                <PublicThemeSwitch withLabel />
              </div>
            </div>
            <div className="public-mobile-menu__actions grid gap-3">
              <CrmLink to="/register" onClick={() => setOpen(false)} className="sp-gb">Creează agenția</CrmLink>
              <CrmLink to="/login" onClick={() => setOpen(false)} className="sp-gh">Autentificare</CrmLink>
            </div>
          </SheetContent>
        </Sheet>
      </div>
    </header>
  );
}
