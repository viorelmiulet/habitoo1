import { splitSentences } from "./sentences";
import type { BlogFaq, BlogPost } from "@/lib/blog";
import { FEATURE_PAGES } from "./feature-pages";

export const BLOG_SITE = "https://www.habitoo.ro";
export const BLOG_ORG_ID = `${BLOG_SITE}/#organization`;
export const BLOG_AUTHOR = { "@type": "Organization", name: "Echipa Habitoo", url: `${BLOG_SITE}/despre`, parentOrganization: { "@id": BLOG_ORG_ID } } as const;
export const BLOG_AUTHOR_NAME = "Echipa Habitoo";

type Toc = { id: string; text: string }[];
const strip = (html: string) => html.replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, " ").trim();
const slug = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "sectiune";

/** Adds stable ids to every H2; the table of contents exists only for at least 3 H2. */
export function withHeadingAnchors(html: string): { html: string; toc: Toc } {
  const used = new Map<string, number>(); const all: Toc = [];
  const out = html.replace(/<h2(\s[^>]*)?>([\s\S]*?)<\/h2>/g, (_m, _attrs, inner: string) => {
    const text = strip(inner); const base = slug(text); const n = used.get(base) ?? 0; used.set(base, n + 1);
    const id = n ? `${base}-${n + 1}` : base; all.push({ id, text });
    return `<h2 id="${id}">${inner}</h2>`;
  });
  return { html: out, toc: all.length >= 3 ? all : [] };
}

/** Drops a closing „Pe scurt” section (the last H2, up to a following rule or the end): the box above the article already shows the summary. */
export function withoutClosingSummary(html: string): string {
  const last = [...html.matchAll(/<h2(?:\s[^>]*)?>([\s\S]*?)<\/h2>/g)].at(-1);
  if (!last || last.index === undefined || strip(last[1] ?? "").toLowerCase() !== "pe scurt") return html;
  const rest = html.slice(last.index + last[0].length); const rule = rest.search(/<hr\b/);
  return html.slice(0, last.index).trimEnd() + (rule < 0 ? "" : `\n${rest.slice(rule)}`);
}

/** „Cuprins – N secțiuni”, with „de” for 20 and above. */
export function tocHeading(count: number): string {
  const tail = count % 100;
  return `Cuprins – ${count} ${count === 1 ? "secțiune" : `${tail === 0 || tail >= 20 ? "de " : ""}secțiuni`}`;
}

export function normalizeSummaryPoints(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => { const text = typeof item === "string" ? item.trim() : ""; return text ? [text] : []; });
}

export function blogAnswer(excerpt: string | null | undefined, html: string): string {
  const source = excerpt?.trim() || strip(html.match(/<p>([\s\S]*?)<\/p>/)?.[1] ?? "");
  const sentences = splitSentences(source);
  return sentences.slice(0, 3).join(" ").replace(/\s+/g, " ").trim();
}

export function wordCount(html: string): number { return strip(html).split(" ").filter(Boolean).length; }

export function normalizeFaq(value: unknown): BlogFaq[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    const q = typeof item?.q === "string" ? item.q.trim() : ""; const a = typeof item?.a === "string" ? item.a.trim() : "";
    return q && a ? [{ q, a }] : [];
  });
}

const STOP = new Set(["pentru", "care", "este", "sunt", "unei", "unui", "acest", "aceasta", "cum", "ce", "din", "sau", "mai", "fara", "prin", "lor", "tale", "tau"]);
const words = (text: string) => new Set(text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 3 && !STOP.has(w)));

/**
 * Related posts, the same on every load. `all` is the full published list in a stable order
 * (the current post may be in it or not). Posts are placed on a ring grouped by category;
 * a post recommends its category neighbours first (starting after itself, cyclically), then
 * the posts that follow it on the ring. The post right after it on the ring is always among
 * the picks (it takes the last slot only when the own category alone would fill them all),
 * so every published post is recommended by at least one other.
 */
export function relatedPosts<T extends Pick<BlogPost, "id" | "title" | "category">>(post: T, all: T[], limit = 3): T[] {
  const list = all.some((c) => c.id === post.id) ? all : [post, ...all];
  const groups = new Map<string, T[]>();
  for (const item of list) groups.set(item.category, [...(groups.get(item.category) ?? []), item]);
  const after = (items: T[]) => { const index = items.findIndex((c) => c.id === post.id); return [...items.slice(index + 1), ...items.slice(0, index)]; };
  const following = after([...groups.values()].flat());
  const picks = [...after(groups.get(post.category) ?? []), ...following.filter((c) => c.category !== post.category)].slice(0, Math.max(0, limit));
  const successor = following[0];
  if (successor && picks.length && !picks.includes(successor)) picks[picks.length - 1] = successor;
  return picks;
}

/** „Toate articolele”: every post once, grouped by category in order of first appearance. */
export function blogIndexGroups<T extends Pick<BlogPost, "slug" | "title" | "category">>(posts: T[]): { category: string; posts: T[] }[] {
  const groups = new Map<string, T[]>();
  for (const post of posts) groups.set(post.category, [...(groups.get(post.category) ?? []), post]);
  return [...groups].map(([category, items]) => ({ category, posts: items }));
}

const dayRo = (value: string) => new Intl.DateTimeFormat("ro-RO", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Bucharest" }).format(new Date(value));
/** „de Echipa Habitoo · Publicat X · Actualizat Y”; Actualizat only when the day differs. */
export function blogByline(publishedAt: string | null, updatedAt: string | null): string {
  const parts = [`de ${BLOG_AUTHOR_NAME}`];
  const pub = publishedAt ? dayRo(publishedAt) : null;
  if (pub) parts.push(`Publicat ${pub}`);
  const upd = updatedAt ? dayRo(updatedAt) : null;
  if (upd && upd !== pub) parts.push(`Actualizat ${upd}`);
  return parts.join(" · ");
}

/** A feature only when its name clearly appears in the title or category. */
export function relatedFeature(post: Pick<BlogPost, "title" | "category">): { slug: string; name: string } | null {
  const hay = ` ${[...words(`${post.title} ${post.category}`)].join(" ")} `;
  for (const page of FEATURE_PAGES) {
    const key = [...words(page.name)];
    if (key.length && key.every((w) => hay.includes(` ${w}`))) return { slug: page.slug, name: page.name };
  }
  return null;
}

export function blogPostingJsonLd(post: Pick<BlogPost, "slug" | "title" | "published_at" | "updated_at">, opts: { description: string; image?: string | null; words: number }) {
  const url = `${BLOG_SITE}/blog/${post.slug}`;
  return { "@type": "BlogPosting", "@id": `${url}#article`, headline: post.title, description: opts.description, ...(opts.image ? { image: opts.image } : {}), datePublished: post.published_at, dateModified: post.updated_at, author: BLOG_AUTHOR, publisher: { "@type": "Organization", "@id": BLOG_ORG_ID, name: "Habitoo", logo: { "@type": "ImageObject", url: `${BLOG_SITE}/assets/habitoo-logo.png` } }, mainEntityOfPage: { "@type": "WebPage", "@id": url }, inLanguage: "ro-RO", wordCount: opts.words };
}

export type BlogCrumb = { name: string; path: string };
/** Acasă › Blog › categorie › titlu: one list for the visible breadcrumb and its JSON-LD. The category has no page of its own, so it leads to the blog list, where categories are filtered. */
export function blogBreadcrumbItems(post: Pick<BlogPost, "slug" | "title"> & { category?: string | null }): BlogCrumb[] {
  const category = post.category?.trim();
  return [{ name: "Acasă", path: "/" }, { name: "Blog", path: "/blog" }, ...(category ? [{ name: category, path: "/blog" }] : []), { name: post.title, path: `/blog/${post.slug}` }];
}

export function blogBreadcrumbJsonLd(post: Pick<BlogPost, "slug" | "title"> & { category?: string | null }) {
  const url = `${BLOG_SITE}/blog/${post.slug}`;
  return { "@type": "BreadcrumbList", "@id": `${url}#breadcrumb`, itemListElement: blogBreadcrumbItems(post).map((crumb, index) => ({ "@type": "ListItem", position: index + 1, name: crumb.name, item: `${BLOG_SITE}${crumb.path}` })) };
}

export function blogFaqJsonLd(slugValue: string, faq: BlogFaq[]) {
  if (!faq.length) return null;
  return { "@type": "FAQPage", "@id": `${BLOG_SITE}/blog/${slugValue}#faq`, mainEntity: faq.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })) };
}
