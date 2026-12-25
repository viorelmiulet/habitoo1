import { createFileRoute, Link } from "@tanstack/react-router";
import { CtaBand } from "@/components/marketing/CtaBand";
import { PublicLayout } from "@/components/marketing/PublicLayout";
import { Container, SectionHeading } from "@/components/marketing/Section";
import { pageJsonLd } from "@/components/marketing/structured-data";
import { SITE_URL } from "@/components/marketing/public-identity";
import { publicHead } from "@/components/marketing/public-head";
import {
  GLOSSARY, GLOSSARY_DESCRIPTION, GLOSSARY_INTRO, GLOSSARY_META_TITLE, GLOSSARY_NOTE, GLOSSARY_PATH, GLOSSARY_TITLE,
  glossaryAnchor, glossaryJsonLd, type GlossaryLinkPath,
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

const LINK_CLASS = "font-medium text-primary underline-offset-4 hover:underline";

/** Paginile de funcții și articolele sunt rute cu parametru; restul sunt rute fixe. */
function GlossaryLink({ to, label }: { to: GlossaryLinkPath; label: string }) {
  if (to.startsWith("/functionalitati/")) return <Link to="/functionalitati/$slug" params={{ slug: to.slice("/functionalitati/".length) }} className={LINK_CLASS}>{label}</Link>;
  if (to.startsWith("/blog/")) return <Link to="/blog/$slug" params={{ slug: to.slice("/blog/".length) }} className={LINK_CLASS}>{label}</Link>;
  return <Link to={to as Exclude<GlossaryLinkPath, `/functionalitati/${string}` | `/blog/${string}`>} className={LINK_CLASS}>{label}</Link>;
}

function GlossaryPage() {
  return (
    <PublicLayout footerDescription="CRM imobiliar pentru agențiile din România, într-o singură platformă.">
      <section className="mk-page-hero border-b">
        <Container className="py-16 sm:py-20 lg:py-24">
          <SectionHeading as="h1" title={GLOSSARY_TITLE} text={GLOSSARY_INTRO} />
        </Container>
      </section>

      <section className="py-12 sm:py-16">
        <Container className="max-w-3xl">
          <nav aria-label="Termenii din dicționar" data-glossary-index>
            <ul className="flex flex-wrap gap-2">
              {GLOSSARY.map((item) => (
                <li key={item.term}>
                  <a
                    href={`#${glossaryAnchor(item.term)}`}
                    className="inline-flex min-h-11 items-center rounded-full border border-border px-4 text-sm font-medium text-navy transition-colors hover:border-primary hover:text-primary"
                  >
                    {item.term}
                  </a>
                </li>
              ))}
            </ul>
          </nav>

          <div className="mt-12 divide-y divide-border border-t border-border" data-glossary-terms>
            {GLOSSARY.map((item) => (
              <article key={item.term} className="py-8">
                <h2 id={glossaryAnchor(item.term)} className="scroll-mt-28 text-xl font-semibold tracking-tight text-navy sm:text-2xl">
                  {item.term}
                </h2>
                <p className="mt-3 text-base leading-relaxed text-muted-foreground">{item.definition}</p>
                {item.link ? (
                  <p className="mt-3 text-sm">
                    <GlossaryLink to={item.link.to} label={item.link.label} />
                  </p>
                ) : null}
              </article>
            ))}
          </div>

          <p className="mt-8 text-sm text-muted-foreground" data-glossary-note>{GLOSSARY_NOTE}</p>
        </Container>
      </section>

      <CtaBand
        title="Testează Habitoo cu agenția ta."
        text="Creează agenția în câteva minute, invită echipa și publică primele anunțuri pe portaluri dintr-un singur loc."
      />
    </PublicLayout>
  );
}
