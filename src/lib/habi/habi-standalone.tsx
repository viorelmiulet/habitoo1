/**
 * Habi standard (Clasic, auriu, fața închisă) ca SVG de sine stătător, pentru locurile fără foaia de stil a site-ului:
 * imaginile de distribuire făcute de `scripts/share-images` și cele desenate pe canvas în SuperAdmin → Blog.
 * Este același desen ca pe site (`Habi`), nemișcat; aici se pun doar regulile pe care altfel le dă `.habi-svg`.
 */
import { renderToStaticMarkup } from "react-dom/server";
import { Habi } from "@/components/habi/Habi";
import { HABI_STANDARD } from "@/lib/habi/habi-look";

export function habiStandaloneSvg(): string {
  return renderToStaticMarkup(<Habi look={HABI_STANDARD} full still />)
    .replace("<svg ", '<svg xmlns="http://www.w3.org/2000/svg" width="260" height="320" ')
    // Fără variabila `--hm` a paginii, amestecul de culori este chiar nuanța deschisă.
    .replace(/color-mix\(in srgb, (#[0-9a-f]+) var\(--hm, 100%\), #[0-9a-f]+\)/gi, "$1")
    .replace(/(<svg[^>]*>)/, "$1<style>.happy,.think{display:none}</style>");
}

export const habiStandaloneDataUrl = () => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(habiStandaloneSvg())}`;
