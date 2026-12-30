import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { BlogArt, BlogCard } from "@/components/blog/BlogCard";
import { CrmLink } from "@/components/marketing/CrmLink";
import { PublicPage } from "@/components/marketing/PageParts";
import { ArticleToc, ReadingBar } from "@/components/blog/ArticleReading";
import { ArticleShare } from "@/components/blog/ArticleShare";
import { getPublishedBlogPost } from "@/lib/blog.functions";
import { SITE_NAME, SITE_URL } from "@/components/marketing/public-head";
import { shareImageMatches, shareImageStamp } from "@/lib/marketing/share-images";
import { WEBSITE_ID, publicGraphJsonLd } from "@/components/marketing/structured-data";
import { blogShareImageUrl } from "@/lib/blog-share-image";
import { blogStaticShareImage } from "@/lib/marketing/blog-covers";
import { blogByline, blogAnswer, blogBreadcrumbItems, blogBreadcrumbJsonLd, blogFaqJsonLd, blogPostingJsonLd, relatedFeature, withHeadingAnchors, withoutClosingSummary, wordCount } from "@/lib/marketing/blog-aeo";

const roDate = (value: string | null) => value ? new Intl.DateTimeFormat("ro-RO", { day: "numeric", month: "long", year: "numeric" }).format(new Date(value)) : "În curând";

export const Route = createFileRoute("/blog/$slug")({
  loader: async ({ params }) => { const data = await getPublishedBlogPost({ data: { slug: params.slug } }); if (!data) throw notFound(); return data; },
  head: ({ loaderData }) => {
    if (!loaderData) return { meta: [{ title: "Articol indisponibil — Habitoo" }, { name: "robots", content: "noindex, nofollow" }] };
    const { post } = loaderData; const title = post.seo_title || `${post.title} — Habitoo`; const description = post.seo_description || post.excerpt; const url = `${SITE_URL}/blog/${post.slug}`;
    const meta: Record<string,string>[] = [{ title }, { name: "description", content: description }, { name: "robots", content: "index, follow, max-image-preview:large" }, { property: "og:title", content: title }, { property: "og:description", content: description }, { property: "og:type", content: "article" }, { property: "og:url", content: url }, { property: "og:site_name", content: SITE_NAME }, { name: "twitter:card", content: "summary_large_image" }];
    if (post.published_at) meta.push({ property: "article:published_time", content: post.published_at });
    // Imaginea gata făcută se folosește numai cât titlul din ea este titlul articolului; altfel, cea desenată la salvarea din administrare.
    const ready = blogStaticShareImage(post.slug); const key = ready?.replace("/assets/", "") ?? ""; const fixed = ready && shareImageMatches(key, post.title) ? ready : null;
    const image = fixed ? `${SITE_URL}${fixed}?v=${shareImageStamp(key)}` : blogShareImageUrl(SITE_URL, post.id, post.updated_at); const faqLd = blogFaqJsonLd(post.slug, post.faq ?? []);
    meta.push({ property: "og:image", content: image }, { property: "og:image:width", content: "1200" }, { property: "og:image:height", content: "630" }, { property: "og:image:type", content: fixed ? "image/jpeg" : "image/png" }, { name: "twitter:image", content: image });
    return { meta, links: [{ rel: "canonical", href: url }, { rel: "alternate", type: "application/rss+xml", href: `${SITE_URL}/blog/rss.xml`, title: "Blog Habitoo" }], scripts: [{ type: "application/ld+json", children: JSON.stringify(publicGraphJsonLd([{ ...blogPostingJsonLd(post, { description, image, words: wordCount(post.contentHtml ?? "") }), isPartOf: { "@id": WEBSITE_ID } }, blogBreadcrumbJsonLd(post), ...(faqLd ? [faqLd] : [])]))}] };
  },
  notFoundComponent: BlogNotFound,
  component: BlogArticlePage,
});
function BlogNotFound() {
  return (
    <PublicPage>
      <main className="sp-w sp-miss">
        <h1>Articolul nu este disponibil</h1>
        <p>Poate este încă în lucru sau adresa nu mai este valabilă.</p>
        <div className="sp-act"><Link to="/blog" className="sp-gh">Înapoi la blog</Link></div>
      </main>
    </PublicPage>
  );
}
function BlogArticlePage() {
  const { post, similar } = Route.useLoaderData();
  const { html, toc } = withHeadingAnchors(withoutClosingSummary(post.contentHtml ?? ""));
  const points = post.summary_points ?? [];
  const answer = blogAnswer(post.excerpt, post.contentHtml ?? "");
  const feature = relatedFeature(post);
  const faq = post.faq ?? [];
  const crumbs = blogBreadcrumbItems(post);
  return (
    <PublicPage footerDescription="Sfaturi practice pentru agenții imobiliare, pregătite de echipa Habitoo.">
      <article className={toc.length ? "sp-art sp-art--toc" : "sp-art"}><ReadingBar/>
        <header className="sp-w sp-art__head">
          <nav aria-label="Fir de navigare"><ol className="sp-bc sp-bc--list">{crumbs.map((crumb, index) => index === crumbs.length - 1
            ? <li key={index} aria-current="page">{crumb.name}</li>
            : <li key={index}><Link to={crumb.path === "/" ? "/" : "/blog"}>{crumb.name}</Link><span aria-hidden>/</span></li>)}</ol></nav>
          <h1>{post.title}</h1>
          <div className="sp-art__by"><p>{blogByline(post.published_at, post.updated_at)} · {post.reading_minutes} min de citit</p><ArticleShare url={`${SITE_URL}/blog/${post.slug}`} title={post.title}/></div>
        </header>
        <div className={toc.length ? "blog-reading-layout sp-w sp-art__body" : "sp-w sp-art__body"}>
          <div className="blog-reading-intro"><BlogArt post={post} className="sp-art__cv"/>
            {points.length || answer ? <section aria-label="Pe scurt" className="sp-art__sum"><p className="sp-art__k">Pe scurt</p>{points.length
              ? <ul>{points.map((point) => <li key={point}>{point}</li>)}</ul>
              : <p>{answer}</p>}</section> : null}
          </div>
          <ArticleToc toc={toc}/>
          <div className="blog-reading-main"><div className="blog-prose" dangerouslySetInnerHTML={{ __html: html }}/>
            {faq.length ? <section className="sp-art__faq"><h2>Întrebări frecvente</h2><div className="sp-faq">{faq.map((item) => <details key={item.q}><summary>{item.q}</summary><p className="faq-answer">{item.a}</p></details>)}</div></section> : null}
            {feature ? <p className="sp-art__more">Află mai multe despre funcționalitatea <Link to="/functionalitati/$slug" params={{ slug: feature.slug }}>{feature.name}</Link> din Habitoo.</p> : null}
            <aside className="sp-art__cta"><h2>Gata să-ți organizezi agenția?</h2><p>Păstrează proprietățile, clienții și activitățile într-un singur loc.</p><CrmLink to="/register" className="sp-gb">Creează agenția</CrmLink></aside>
          </div>
        </div>
      </article>
      {similar.length ? <section className="sp-rel"><div className="sp-w"><h2>Articole înrudite</h2><div className="sp-bl">{similar.map((item) => <BlogCard key={item.id} post={item}/>)}</div></div></section> : null}
    </PublicPage>
  );
}
