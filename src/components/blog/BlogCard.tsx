import { Link } from "@tanstack/react-router";
import type { BlogPost } from "@/lib/blog";
import { BlogCover } from "./BlogCover";

const roDate = (value: string | null) => value ? new Intl.DateTimeFormat("ro-RO", { day: "numeric", month: "long", year: "numeric" }).format(new Date(value)) : "În curând";

export function BlogCard({ post }: { post: BlogPost }) {
  return <div className="lift h-full rounded-[20px]"><article className="ds-card ds-feature-card group h-full overflow-hidden">
    <Link to="/blog/$slug" params={{ slug: post.slug }} aria-label={`Citește ${post.title}`} className="ds-cover-frame block"><span className="cover-zoom"><BlogCover src={post.cover_image_url} alt={`Copertă pentru ${post.title}`} /></span></Link>
    <div className="p-5 sm:p-6">
      <span className="ds-eyebrow">{post.category}</span>
      <p className="mt-4 text-xs text-muted-foreground">{roDate(post.published_at)} · {post.reading_minutes} min de citit</p>
      <h2 className="mt-2 font-display text-xl font-semibold leading-tight text-navy"><Link to="/blog/$slug" params={{ slug: post.slug }} className="hover:text-[color:var(--ds-cyan)]">{post.title}</Link></h2>
      <p className="mt-3 line-clamp-2 text-sm leading-relaxed text-muted-foreground">{post.excerpt}</p>
    </div>
  </article></div>;
}
