import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { PageCover } from "@/components/marketing/Cover";
import { EndBand, PageHero, PublicPage } from "@/components/marketing/PageParts";
import { PAGE_COVERS } from "@/lib/marketing/page-covers";
import { pageJsonLd } from "@/components/marketing/structured-data";
import { SITE_URL } from "@/components/marketing/public-identity";
import { publicHead } from "@/components/marketing/public-head";
import {
  GLOSSARY, GLOSSARY_DESCRIPTION, GLOSSARY_INTRO, GLOSSARY_META_TITLE, GLOSSARY_NOTE, GLOSSARY_PATH, GLOSSARY_TITLE,
  glossaryAnchor, glossaryJsonLd, matchesGlossarySearch, type GlossaryLinkPath,
} from "@/lib/marketing/glossary";

export const Route = createFileRoute("/dictionar-imobiliar")({
  head: () =>
    publicHead({
      path: GLOSSARY_PATH,
      title: GLOSSARY_META_TITLE,
      description: GLOSSARY_DESCRIPTION,
      jsonLd: [
        ...pageJsonLd({ path: GLOSSARY_PATH, name: GLOSSARY_TITLE, description: GLOSSARY_DESCRIPTION }),
        glossaryJsonLd(SITE_URL),
      ],
    }),
  component: GlossaryPage,
});

/** Paginile de funcții și articolele sunt rute cu parametru; restul sunt rute fixe. */
function GlossaryLink({ to, label }: { to: GlossaryLinkPath; label: string }) {
  if (to.startsWith("/functionalitati/")) return <Link to="/functionalitati/$slug" params={{ slug: to.slice("/functionalitati/".length) }} className="sp-link">{label}</Link>;
  if (to.startsWith("/blog/")) return <Link to="/blog/$slug" params={{ slug: to.slice("/blog/".length) }} className="sp-link">{label}</Link>;
  return <Link to={to as Exclude<GlossaryLinkPath, `/functionalitati/${string}` | `/blog/${string}`>} className="sp-link">{label}</Link>;
}

function GlossaryPage() {
  const [query, setQuery] = useState("");
  const shown = GLOSSARY.filter((item) => matchesGlossarySearch(item, query)).length;
  return (
    <PublicPage footerDescription="CRM imobiliar pentru agențiile din România, într-o singură platformă.">
      <PageHero path={GLOSSARY_PATH} title={GLOSSARY_TITLE} text={GLOSSARY_INTRO} actions={null} cover={<PageCover cover={PAGE_COVERS[GLOSSARY_PATH]!} />} />
      <section className="sp-sec-top0">
        <div className="sp-w">
          <input className="sp-q" type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Caută un termen" aria-label="Caută un termen" />
          <p className="sr-only" role="status">{query ? `${shown} din ${GLOSSARY.length} termeni` : ""}</p>
          {/* Toți termenii rămân în pagină (și în HTML-ul de la server); căutarea doar îi ascunde pe cei nepotriviți. */}
          <div className="sp-dz" data-glossary-terms>
            {GLOSSARY.map((item) => (
              <article key={item.term} hidden={!matchesGlossarySearch(item, query)}>
                <h2 id={glossaryAnchor(item.term)}>{item.term}</h2>
                <p>{item.definition}</p>
                {item.link ? <p className="sp-dz__link"><GlossaryLink to={item.link.to} label={item.link.label} /></p> : null}
              </article>
            ))}
          </div>
          {shown === 0 ? <p className="sp-none">Niciun termen nu se potrivește.</p> : null}
          <p className="sp-dz__note" data-glossary-note>{GLOSSARY_NOTE}</p>
        </div>
      </section>
      <EndBand title="Testează Habitoo cu agenția ta." text="Creează agenția în câteva minute, invită echipa și publică primele anunțuri pe portaluri dintr-un singur loc." />
    </PublicPage>
  );
}
