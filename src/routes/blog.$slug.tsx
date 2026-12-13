import { Reveal, Stagger } from "@/components/motion";
import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { BlogCard } from "@/components/blog/BlogCard";
import { ArticleToc, ReadingBar } from "@/components/blog/ArticleReading";
import { ArticleShare } from "@/components/blog/ArticleShare";
import { BlogCover } from "@/components/blog/BlogCover";
import { PublicLayout } from "@/components/marketing/PublicLayout";
import { Button } from "@/components/ui/button";
import { getPublishedBlogPost } from "@/lib/blog.functions";
import { SITE_NAME, SITE_URL } from "@/components/marketing/public-head";
import { WEBSITE_ID, publicGraphJsonLd } from "@/components/marketing/structured-data";
import { blogShareImageUrl } from "@/lib/blog-share-image";
import { blogByline, blogAnswer, blogBreadcrumbItems, blogBreadcrumbJsonLd, blogFaqJsonLd, blogPostingJsonLd, relatedFeature, withHeadingAnchors, withoutClosingSummary, wordCount } from "@/lib/marketing/blog-aeo";

const roDate = (value: string | null) => value ? new Intl.DateTimeFormat("ro-RO", { day: "numeric", month: "long", year: "numeric" }).format(new Date(value)) : "În curând";

export const Route = createFileRoute("/blog/$slug")({
  loader: async ({ params }) => { const data = await getPublishedBlogPost({ data: { slug: params.slug } }); if (!data) throw notFound(); return data; },
  head: ({ loaderData }) => {
    if (!loaderData) return { meta: [{ title: "Articol indisponibil — Habitoo" }, { name: "robots", content: "noindex, nofollow" }] };
    const { post } = loaderData; const title = post.seo_title || `${post.title} — Habitoo`; const description = post.seo_description || post.excerpt; const url = `${SITE_URL}/blog/${post.slug}`;
    const meta: Record<string,string>[] = [{ title }, { name: "description", content: description }, { name: "robots", content: "index, follow, max-image-preview:large" }, { property: "og:title", content: title }, { property: "og:description", content: description }, { property: "og:type", content: "article" }, { property: "og:url", content: url }, { property: "og:site_name", content: SITE_NAME }, { name: "twitter:card", content: "summary_large_image" }];
    if (post.published_at) meta.push({ property: "article:published_time", content: post.published_at });
    const image = blogShareImageUrl(SITE_URL, post.id, post.updated_at); const faqLd = blogFaqJsonLd(post.slug, post.faq ?? []);
    meta.push({ property: "og:image", content: image }, { property: "og:image:width", content: "1200" }, { property: "og:image:height", content: "630" }, { property: "og:image:type", content: "image/png" }, { name: "twitter:image", content: image });
    return { meta, links: [{ rel: "canonical", href: url }, { rel: "alternate", type: "application/rss+xml", href: `${SITE_URL}/blog/rss.xml`, title: "Blog Habitoo" }], scripts: [{ type: "application/ld+json", children: JSON.stringify(publicGraphJsonLd([{ ...blogPostingJsonLd(post, { description, image, words: wordCount(post.contentHtml ?? "") }), isPartOf: { "@id": WEBSITE_ID } }, blogBreadcrumbJsonLd(post), ...(faqLd ? [faqLd] : [])]))}] };
  },
  notFoundComponent: BlogNotFound,
  component: BlogArticlePage,
});
function BlogNotFound() { return <PublicLayout homeHeader><main className="mx-auto max-w-3xl px-4 py-24 text-center"><h1 className="font-display text-4xl font-semibold text-navy">Articolul nu este disponibil</h1><p className="mt-4 text-muted-foreground">Poate este încă în lucru sau adresa nu mai este valabilă.</p><Button asChild variant="outline" className="mt-8 rounded-full"><Link to="/blog"><ArrowLeft/> Înapoi la blog</Link></Button></main></PublicLayout>; }
function BlogArticlePage() {
  const { post, similar } = Route.useLoaderData();
  const { html, toc } = withHeadingAnchors(withoutClosingSummary(post.contentHtml ?? ""));
  const points = post.summary_points ?? [];
  const answer = blogAnswer(post.excerpt, post.contentHtml ?? "");
  const feature = relatedFeature(post);
  const faq = post.faq ?? [];
  const crumbs = blogBreadcrumbItems(post);
  return <PublicLayout homeHeader footerDescription="Sfaturi practice pentru agenții imobiliare, pregătite de echipa Habitoo."><article><ReadingBar/>
    <header className="mk-page-hero border-b"><div className="mx-auto max-w-[760px] px-4 py-14 sm:px-6 sm:py-20">
      <nav aria-label="Fir de navigare"><ol className="flex flex-wrap items-center gap-x-2 text-sm text-muted-foreground">{crumbs.map((crumb, index) => index === crumbs.length - 1
        ? <li key={index} aria-current="page" className="min-w-0 py-1 text-foreground">{crumb.name}</li>
        : <li key={index} className="flex items-center gap-x-2"><Link to={crumb.path === "/" ? "/" : "/blog"} className="inline-flex min-h-11 items-center font-semibold text-gold-dark hover:underline">{crumb.name}</Link><span aria-hidden>›</span></li>)}</ol></nav>
      <h1 className="mt-5 font-display text-4xl font-semibold leading-tight text-navy sm:text-5xl">{post.title}</h1>
      <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-3"><p className="min-w-0 text-base text-muted-foreground">{blogByline(post.published_at, post.updated_at)} · {post.reading_minutes} min de citit</p><ArticleShare url={`${SITE_URL}/blog/${post.slug}`} title={post.title}/></div>
    </div></header>
    <div className={toc.length ? "blog-reading-layout mx-auto max-w-[760px] px-4 py-10 sm:px-6 sm:py-14" : "mx-auto max-w-[760px] px-4 py-10 sm:px-6 sm:py-14"}>
      <div className="blog-reading-intro"><BlogCover src={post.cover_image_url} alt={`Copertă pentru ${post.title}`} eager className="rounded-2xl"/>
        {points.length || answer ? <section aria-label="Pe scurt" className="mt-10 rounded-2xl border border-border bg-muted/40 p-6"><p className="text-sm font-semibold uppercase tracking-wide text-gold-dark">Pe scurt</p>{points.length
          ? <ul className="mt-3 list-disc space-y-2 pl-5 text-base text-foreground marker:text-gold-dark">{points.map((point) => <li key={point}>{point}</li>)}</ul>
          : <p className="mt-2 text-base text-foreground">{answer}</p>}</section> : null}
      </div>
      <ArticleToc toc={toc}/>
      <div className="blog-reading-main"><div className="blog-prose mt-10" dangerouslySetInnerHTML={{ __html: html }}/>
        {faq.length ? <section className="mt-14"><h2 className="font-display text-2xl font-semibold text-navy">Întrebări frecvente</h2><div className="mt-5 space-y-5">{faq.map((item) => <div key={item.q}><h3 className="font-semibold text-foreground">{item.q}</h3><p className="mt-1 text-muted-foreground">{item.a}</p></div>)}</div></section> : null}
        {feature ? <p className="mt-10 text-base">Află mai multe despre funcționalitatea <Link to="/functionalitati/$slug" params={{ slug: feature.slug }} className="font-semibold text-gold-dark hover:underline">{feature.name}</Link> din Habitoo.</p> : null}
        <aside className="mt-14 rounded-2xl bg-navy p-7 text-navy-foreground sm:p-9"><h2 className="font-display text-2xl font-semibold">Gata să-ți organizezi agenția?</h2><p className="mt-2 text-sm text-navy-foreground/75">Păstrează proprietățile, clienții și activitățile într-un singur loc.</p><Button asChild className="btn-lift mt-6 rounded-full"><Link to="/register">Creează agenția <ArrowRight/></Link></Button></aside>
      </div>
    </div>
  </article>{similar.length ? <section className="border-t border-border bg-muted/40"><div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8"><h2 className="font-display text-3xl font-semibold text-navy">Articole înrudite</h2><Stagger cycle={3} className="mt-7 grid gap-6 md:grid-cols-2 xl:grid-cols-3">{similar.map((item) => <Reveal key={item.id} className="h-full"><BlogCard post={item}/></Reveal>)}</Stagger></div></section> : null}</PublicLayout>;
}
