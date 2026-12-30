import { useEffect } from "react";
import { APP_FONT_HREF, needsAppFont } from "@/lib/app-font";

function addAppFont() {
  if (document.querySelector(`link[href="${APP_FONT_HREF}"]`)) return;
  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = APP_FONT_HREF;
  link.dataset["appFontOnDemand"] = "true";
  document.head.appendChild(link);
}

/**
 * Pe paginile de prezentare foaia Manrope nu este în HTML. Ferestrele deschise peste pagină
 * (preferințe cookie-uri, indicii, galeria foto, mesajele de confirmare) folosesc însă fontul
 * aplicației, așa că foaia se adaugă, fără să blocheze afișarea, la prima interacțiune a
 * vizitatorului; imediat, dacă pagina s-a afișat fără tema publică (de exemplu un 404 al rutei).
 */
export function useAppFontOnDemand(pathname: string) {
  useEffect(() => {
    if (needsAppFont(pathname)) return;
    // SP1: pe site-ul public Manrope vine din proiect (`@font-face` din `src/styles.css`), și pentru ferestrele
    // deschise peste pagină; foaia de pe alt server se mai adaugă doar dacă pagina s-a afișat fără tema publică.
    if (!document.querySelector(".mk-root")) addAppFont();
  }, [pathname]);
}
