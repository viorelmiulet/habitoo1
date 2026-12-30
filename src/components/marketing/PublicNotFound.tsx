import { Link } from "@tanstack/react-router";
import { PublicPage } from "./PageParts";

const LINKS = [
  { to: "/", label: "Pagina principală" },
  { to: "/functionalitati", label: "Funcționalități" },
  { to: "/preturi", label: "Prețuri" },
  { to: "/blog", label: "Blog" },
] as const;

/** Pagina „nu a fost găsită” a site-ului public: cadrul comun, fără copertă, cu aceleași texte și linkuri. */
export default function PublicNotFound() {
  return (
    <PublicPage>
      <div className="sp-w sp-miss">
        <p className="sp-miss__code">404</p>
        <h1>Pagina nu a fost găsită</h1>
        <p>Pagina căutată nu există sau a fost mutată.</p>
        <nav aria-label="Linkuri utile" className="sp-act">
          {LINKS.map((l) => <Link key={l.to} to={l.to} className="sp-gh">{l.label}</Link>)}
        </nav>
      </div>
    </PublicPage>
  );
}
