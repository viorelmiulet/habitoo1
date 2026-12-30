/**
 * Din ce se face imaginea de distribuire a fiecărei pagini: lista imaginilor și descrierea copertei, ca text stabil.
 * Folosit numai de `scripts/share-images` și de teste; paginile nu îl importă.
 */
import { HOME_COVER } from "@/components/marketing/home/home-content";
import { portalCover } from "@/components/marketing/IntegrationPageView";
import { PUBLIC_COVER_PATHS, publicCoverFile } from "@/components/marketing/public-head";
import { DYNAMIC_INTEGRATION_PAGES, INTEGRATION_PAGES } from "@/lib/portals/integration-pages";
import { BLOG_COVERS, blogStaticShareImage } from "./blog-covers";
import { PAGE_COVERS, type PageCover } from "./page-covers";
import { SITE_SHOT_VERSION } from "./site-shots";

/** Imaginea blogului ia coperta articolului cel mai nou; `shoot.py` notează care a fost. */
export const SHARE_BLOG_PATH = "/blog";
/** Pagini fără copertă pe ecran: imaginea lor are doar titlul. */
export const SHARE_NO_COVER = "fără copertă";
export const SHARE_ADMIN_PORTAL = "portal adăugat din administrare";

const withShot = (cover: PageCover | { shot?: unknown }) => `${JSON.stringify(cover)}${"shot" in cover && cover.shot ? `|capturi ${SITE_SHOT_VERSION}` : ""}`;

/** Coperta unei pagini, ca text: se schimbă odată cu desenul, cardurile sau capturile ei. */
export function shareCoverSignature(path: string): string {
  if (path === "/") return withShot(HOME_COVER);
  if (path.startsWith("/blog/")) {
    const cover = BLOG_COVERS[path.slice("/blog/".length)];
    return cover ? JSON.stringify(cover) : SHARE_NO_COVER;
  }
  const cover = PAGE_COVERS[path];
  if (cover) return withShot(cover);
  if (path.startsWith("/integrari/")) {
    const slug = path.slice("/integrari/".length);
    const page = [...INTEGRATION_PAGES, ...DYNAMIC_INTEGRATION_PAGES].find((item) => item.slug === slug);
    // Portalurile adăugate din SuperAdmin nu sunt în cod: coperta lor ține de numele din titlu.
    return page ? JSON.stringify(portalCover(page)) : SHARE_ADMIN_PORTAL;
  }
  return SHARE_NO_COVER;
}

export type ShareItem = { path: string; file: string; cover: string };

/** Toate imaginile de făcut: fiecare pagină publică cu imagine proprie și fiecare articol cu copertă aleasă. */
export function shareItems(): ShareItem[] {
  const pages = [...PUBLIC_COVER_PATHS].map((path) => ({ path, file: `page-og/${publicCoverFile(path)}`, cover: shareCoverSignature(path) }));
  const posts = Object.keys(BLOG_COVERS).map((slug) => ({ path: `/blog/${slug}`, file: (blogStaticShareImage(slug) ?? "").replace("/assets/", ""), cover: shareCoverSignature(`/blog/${slug}`) }));
  return [...pages, ...posts];
}
