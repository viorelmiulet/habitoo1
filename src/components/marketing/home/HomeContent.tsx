import { Link } from "@tanstack/react-router";
import type { CSSProperties } from "react";
import { HbIcon } from "@/components/icons/HbIcon";
import { HB_GLYPHS } from "@/components/icons/hb-glyphs";
import { CookieConsent } from "@/components/marketing/CookieConsent";
import { PublicCover, CoverRow } from "@/components/marketing/Cover";
import { CrmLink } from "@/components/marketing/CrmLink";
import { HomeHeader } from "@/components/marketing/HomeHeader";
import { HomePricingSection } from "@/components/marketing/HomePricingSection";
import { PublicFooter } from "@/components/marketing/PublicFooter";
import { useApplyPublicTheme } from "@/hooks/use-theme";
import { portalsLabel, publicPortalEntries } from "@/lib/portals/integration-pages";
import type { PortalDefinition } from "@/lib/portals/registry";
import { HomeMobileApp } from "./HomeMobileApp";
import { homeFaq, HOME_FUNCTIONS, HOME_STEPS } from "./home-content";

const CTA = "Începe gratuit 90 de zile";
/** Linia de sus a pașilor ia culoarea desenului „Proprietăți”, ca în model. */
const STEPS_COLOR = { "--c1": HB_GLYPHS.pro[0] } as CSSProperties;

/** Pagina principală, în ordinea din modelul aprobat `docs/model-site.html` (vederea `home`). */
export function HomeContent({ dynamic }: { dynamic: PortalDefinition[] }) {
  const portals = publicPortalEntries(dynamic);
  useApplyPublicTheme();
  return (
    <div className="mk-root min-h-screen">
      <a href="#continut" className="sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:not-sr-only focus:rounded-lg focus:bg-background focus:px-4 focus:py-2">
        Sari la conținut
      </a>
      <HomeHeader />
      <main id="continut" className="sp-page">
        <div className="sp-w sp-hero">
          <div>
            <h1>CRM-ul imobiliar cu AI. Tu decizi, AI-ul execută.</h1>
            <p>
              Introduci proprietatea o singură dată. Habi completează fișa, corectează textul și pregătește anunțul pentru {portalsLabel(portals.length)}. Tu aprobi.
            </p>
            <div className="sp-act">
              <CrmLink to="/register" className="sp-gb">{CTA}</CrmLink>
              <Link to="/functionalitati" className="sp-gh">Vezi funcționalitățile</Link>
            </div>
            <small>Fără card bancar.</small>
          </div>
          <PublicCover
            glyph="hom"
            label="Exemplu de ecran Habitoo: lead-uri noi, vizionări de azi, contracte de semnat și o fișă de apartament completată de Habi, de aprobat."
            first={
              <>
                <CoverRow glyph="lea" value="4">Lead-uri noi</CoverRow>
                <CoverRow glyph="cal" value="2">Vizionări azi</CoverRow>
                <CoverRow glyph="con" value="1">De semnat</CoverRow>
              </>
            }
            second={
              <>
                <b>Apartament 2 camere</b>
                <span>Descriere completată de Habi, de aprobat</span>
              </>
            }
          />
        </div>

        <section id="functionalitati">
          <div className="sp-w">
            <div className="sp-sh">
              <h2>Tot ce folosește agenția, într-un singur loc</h2>
            </div>
            <ul className="sp-fg">
              {HOME_FUNCTIONS.map((item) => (
                <li key={item.glyph}>
                  <a href={item.to} className="hb-h">
                    <HbIcon glyph={item.glyph} size="m" />
                    <span>
                      {item.title}
                      <small>{item.text}</small>
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section id="portaluri" className="sp-band">
          <div className="sp-w">
            <div className="sp-sh">
              <h2>O fișă, {portalsLabel(portals.length)}</h2>
              <p>Alegi unde apare anunțul. Când proprietatea se vinde, se retrage automat de pe portalurile care permit asta.</p>
            </div>
            <ul className="sp-po">
              {portals.map((portal) => (
                <li key={portal.id}>
                  {portal.slug ? <a href={`/integrari/${portal.slug}`}>{portal.name}</a> : <span>{portal.name}</span>}
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section id="cum-functioneaza">
          <div className="sp-w">
            <div className="sp-sh">
              <h2>De la anunț la semnare</h2>
            </div>
            <ol className="sp-st" style={STEPS_COLOR}>
              {HOME_STEPS.map(([title, text]) => (
                <li key={title}>
                  <h3>{title}</h3>
                  <p>{text}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <HomePricingSection />

        <HomeMobileApp />

        <section id="intrebari-frecvente">
          <div className="sp-w sp-tw">
            <h2>Ce ne întreabă de obicei agențiile</h2>
            <div className="sp-faq">
              {homeFaq(dynamic).map((item) => (
                <details key={item.q}>
                  <summary>{item.q}</summary>
                  <p>{item.a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        <section className="sp-band">
          <div className="sp-w sp-end">
            <div className="sp-sh">
              <h2>Gata să-ți organizezi agenția?</h2>
              <p>Începe cu echipa ta, cu Habi – asistentul AI inclus, și păstrează fiecare oportunitate aproape.</p>
            </div>
            <div className="sp-act">
              <CrmLink to="/register" className="sp-gb">{CTA}</CrmLink>
              <CrmLink to="/login" className="sp-gh">Autentificare</CrmLink>
            </div>
          </div>
        </section>
      </main>
      <PublicFooter />
      <CookieConsent />
    </div>
  );
}
