/**
 * Ce are de făcut `shoot.py`: modelul imaginii, Habi standard ca SVG și lista imaginilor, fiecare cu descrierea copertei ei.
 * Rulare:  bun scripts/share-images/paths.ts | python3 scripts/share-images/shoot.py
 */
import { habiStandaloneSvg } from "@/lib/habi/habi-standalone";
import { SHARE_BLOG_PATH, shareCoverSignature, shareItems } from "@/lib/marketing/share-image-inputs";
import { BLOG_COVERS } from "@/lib/marketing/blog-covers";
import { SHARE_MODEL, shareImageMark } from "@/lib/marketing/share-images";

console.log(JSON.stringify({
  model: SHARE_MODEL,
  mark: shareImageMark(""),
  habi: habiStandaloneSvg(),
  blog: SHARE_BLOG_PATH,
  blogCovers: Object.fromEntries(Object.keys(BLOG_COVERS).map((slug) => [`/blog/${slug}`, shareCoverSignature(`/blog/${slug}`)])),
  items: shareItems(),
}));
