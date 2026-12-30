/**
 * TX2 — numără textele repetate din articolele de blog publicate. Doar citește.
 *   lovable supabase query "select slug, content, faq from public.blog_posts where status = 'published'" --json | bun scripts/blog-repeats.ts
 * Nota juridică standard (`LEGAL_NOTE`) nu se numără.
 * Iese cu cod 1 când găsește repetări.
 */
import { LEGAL_NOTE } from "../src/lib/marketing/blog-articles-2026-11";
import { repeatedBlogTexts, type BlogRepeatInput } from "../src/lib/marketing/blog-repeats";

const input = JSON.parse(await Bun.stdin.text()) as { rows?: BlogRepeatInput[] } | BlogRepeatInput[];
const posts = Array.isArray(input) ? input : (input.rows ?? []);
// Nota juridică standard de la finalul articolelor cu subiect juridic rămâne aceeași.
const repeats = repeatedBlogTexts(posts, [LEGAL_NOTE]);
const withNote = repeatedBlogTexts(posts).length - repeats.length;
if (withNote) console.log(`nota juridică standard, comună: ${withNote} text(e), nenumărate`);
console.log(`articole publicate: ${posts.length}; texte repetate: ${repeats.length}; apariții în plus: ${repeats.reduce((sum, r) => sum + r.count - 1, 0)}`);
for (const repeat of repeats) console.log(`  ${repeat.count}× în ${repeat.slugs.length} articol(e): ${repeat.text.slice(0, 110)}${repeat.text.length > 110 ? "…" : ""}`);
process.exit(repeats.length ? 1 : 0);
