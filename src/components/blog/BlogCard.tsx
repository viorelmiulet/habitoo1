import { Link } from "@tanstack/react-router";
import { PageCover } from "@/components/marketing/Cover";
import type { BlogPost } from "@/lib/blog";
import { blogCover } from "@/lib/marketing/blog-covers";
import { cn } from "@/lib/utils";

const roDate = (value: string | null) => value ? new Intl.DateTimeFormat("ro-RO", { day: "numeric", month: "long", year: "numeric" }).format(new Date(value)) : "În curând";

/** Coperta desenată a unui articol: cea aleasă pentru el sau, în lipsa ei, una făcută din categorie și titlu. */
export function BlogArt({ post, className }: { post: Pick<BlogPost, "slug" | "title" | "category">; className?: string }) {
  return <PageCover cover={blogCover(post)} className={className} />;
}

/**
 * Un articol în lista blogului, ca `.thumb` din `docs/model-site.html`: coperta, titlul și timpul de citire,
 * toate într-un singur link. Cel mai nou (`big`) ocupă tot rândul și arată și rezumatul.
 */
export function BlogCard({ post, big = false }: { post: BlogPost; big?: boolean }) {
  return (
    <article className={cn("sp-thumb", big && "sp-big")}>
      <Link to="/blog/$slug" params={{ slug: post.slug }} className="sp-thumb__link">
        <BlogArt post={post} />
        <span>
          <small className="sp-thumb__cat">{post.category}</small>
          <h2>{post.title}</h2>
          {big ? <p>{post.excerpt}</p> : null}
          <small>{roDate(post.published_at)} · {post.reading_minutes} min de citit</small>
        </span>
      </Link>
    </article>
  );
}
