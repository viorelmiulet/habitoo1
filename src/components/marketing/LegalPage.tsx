import type { ReactNode } from "react";
import { PublicPage } from "./PageParts";

export type LegalSection = { title: string; body: ReactNode; id?: string };

export function LegalPage({
  eyebrow,
  title,
  intro,
  lastUpdated,
  sections,
}: {
  eyebrow: string;
  title: string;
  intro: string;
  lastUpdated?: string;
  sections: LegalSection[];
}) {
  return (
    <PublicPage>
      <div className="sp-w sp-legal__head">
        <p className="sp-kicker">{eyebrow}</p>
        <h1>{title}</h1>
        <p>{intro}</p>
        {lastUpdated ? <small>Ultima actualizare: {lastUpdated}</small> : null}
      </div>
      <section className="sp-sec-top0">
        <div className="sp-w sp-legal">
          <nav aria-label="Cuprins">
            <div>
              <p className="sp-legal__k">Cuprins</p>
              <ol>
                {sections.map((s, i) => (
                  <li key={s.title}><a href={`#${s.id ?? `sectiune-${i + 1}`}`}>{i + 1}. {s.title}</a></li>
                ))}
              </ol>
            </div>
          </nav>
          <article>
            {sections.map((s, i) => (
              <section key={s.title} id={s.id ?? `sectiune-${i + 1}`}>
                <h2>{i + 1}. {s.title}</h2>
                <div className="sp-legal__body">{s.body}</div>
              </section>
            ))}
          </article>
        </div>
      </section>
    </PublicPage>
  );
}
