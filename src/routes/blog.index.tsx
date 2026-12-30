import { PublicPage } from "@/components/marketing/PageParts";
import { BLOG_AUTHOR, blogIndexGroups } from "@/lib/marketing/blog-aeo";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { BlogCard } from "@/components/blog/BlogCard";
import { listPublishedBlogPosts } from "@/lib/blog.functions";
import { publicHead, SITE_URL } from "@/components/marketing/public-head";

import { ORG_ID, WEBSITE_ID } from "@/components/marketing/structured-data";

const TITLE = "Blog Habitoo — sfaturi practice pentru agenții imobiliare";
const DESCRIPTION = "Sfaturi practice pentru agenții imobiliare: organizare, vânzări, negociere, carieră și dezvoltarea agenției.";
const roDate = (value: string | null) => value ? new Intl.DateTimeFormat("ro-RO", { day: "numeric", month: "long", year: "numeric" }).format(new Date(value)) : "În curând";

export const Route = createFileRoute("/blog/")({
  loader: () => listPublishedBlogPosts(),
  head: ({ loaderData }) => publicHead({ path: "/blog", title: TITLE, description: DESCRIPTION, jsonLd: { "@context": "https://schema.org", "@type": "Blog", "@id": `${SITE_URL}/blog#blog`, isPartOf: { "@id": WEBSITE_ID }, name: "Blog Habitoo", description: DESCRIPTION, url: `${SITE_URL}/blog`, publisher: { "@id": ORG_ID }, blogPost: (loaderData ?? []).map((post) => ({ "@type": "BlogPosting", author: BLOG_AUTHOR, publisher: { "@id": ORG_ID }, headline: post.title, url: `${SITE_URL}/blog/${post.slug}`, datePublished: post.published_at, dateModified: post.updated_at })) } }),
  component: BlogPage,
});

function BlogPage() {
  const posts = Route.useLoaderData();
  const [category, setCategory] = useState("Toate");
  const [visible, setVisible] = useState(9);
  const categories = useMemo(() => ["Toate", ...new Set(posts.map((post) => post.category))], [posts]);
  const filtered = category === "Toate" ? posts : posts.filter((post) => post.category === category);
  const featured = filtered[0];
  const rest = filtered.slice(1, visible + 1);
  return (
    <PublicPage footerDescription="Sfaturi practice pentru agenții imobiliare, pregătite de echipa Habitoo.">
      <div className="sp-w sp-bltop">
        <h1>Blog Habitoo</h1>
        <p>Sfaturi practice pentru agenții imobiliare.</p>
      </div>
      <section className="sp-sec-top0">
        <div className="sp-w">
          {posts.length === 0 ? (
            <div className="sp-box">
              <h2>Pregătim primele articole. Revino curând.</h2>
              <p>Lucrăm la idei practice pentru munca de zi cu zi din agenție.</p>
            </div>
          ) : (
            <>
              <div className="sp-flt" role="group" aria-label="Filtrează după categorie">
                {categories.map((item) => (
                  <button key={item} type="button" aria-pressed={category === item} onClick={() => { setCategory(item); setVisible(9); }}>{item}</button>
                ))}
              </div>
              <div className="sp-bl">
                {featured ? <BlogCard post={featured} big /> : null}
                {rest.map((post) => <BlogCard key={post.id} post={post} />)}
              </div>
              {filtered.length > visible + 1 ? (
                <div className="sp-more"><button type="button" className="sp-gh" onClick={() => setVisible((count) => count + 9)}>Încarcă mai multe</button></div>
              ) : null}
            </>
          )}
        </div>
      </section>
      {/* Mereu în HTML-ul de pe server, indiferent de filtru și de câte carduri sunt încărcate. */}
      {posts.length ? (
        <section aria-labelledby="toate-articolele" className="sp-all">
          <div className="sp-w">
            <h2 id="toate-articolele">Toate articolele</h2>
            <div className="sp-all__grid">
              {blogIndexGroups(posts).map((group) => (
                <div key={group.category}>
                  <h3>{group.category}</h3>
                  <ul>
                    {group.posts.map((post) => <li key={post.id}><Link to="/blog/$slug" params={{ slug: post.slug }}>{post.title}</Link></li>)}
                  </ul>
                </div>
              ))}
            </div>
          </div>
        </section>
      ) : null}
    </PublicPage>
  );
}
