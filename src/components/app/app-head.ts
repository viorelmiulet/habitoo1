import type { LinkHTMLAttributes } from "react";

const FONTS_HREF =
  "https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,600&display=swap";

/**
 * Head pentru rutele autentificate (CRM / Superadmin): titlu, noindex și
 * Fraunces, fontul materialelor. Manrope, fontul platformei, vine din proiect (`src/styles.css`).
 */
export function appHead(title: string) {
  const links: Array<LinkHTMLAttributes<HTMLLinkElement>> = [
    { rel: "preconnect", href: "https://fonts.googleapis.com" },
    { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
    { rel: "stylesheet", href: FONTS_HREF },
  ];
  return {
    meta: [{ title }, { name: "robots", content: "noindex, nofollow" }],
    links,
  };
}
