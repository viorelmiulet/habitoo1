/**
 * Lista imaginilor de distribuire de făcut: fiecare pagină publică cu imagine proprie și fiecare articol cu copertă aleasă.
 * Rulare:  bun scripts/share-images/paths.ts | python3 scripts/share-images/shoot.py
 */
import { PUBLIC_COVER_PATHS, publicCoverFile } from "@/components/marketing/public-head";
import { BLOG_COVERS, blogStaticShareImage } from "@/lib/marketing/blog-covers";

const pages = [...PUBLIC_COVER_PATHS].map((path) => ({
  path,
  file: `page-og/${publicCoverFile(path)}`,
  // Paginile fără copertă pe ecran (cele legale) primesc doar titlul; /blog ia coperta articolului cel mai nou.
  plain: false,
}));
const posts = Object.keys(BLOG_COVERS).map((slug) => ({ path: `/blog/${slug}`, file: blogStaticShareImage(slug)!.replace("/assets/", ""), plain: false }));

console.log(JSON.stringify([...pages, ...posts]));
