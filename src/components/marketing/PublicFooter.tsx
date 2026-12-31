import { Link } from "@tanstack/react-router";
import darkLogo from "@/assets/brand/habitoo-logo-dark-480.webp.asset.json";
import { openCookiePreferences } from "@/lib/cookie-consent";
import { SocialIcon } from "./SocialIcon";
import { GOOGLE_PROFILE_URL, SOCIAL_CHANNELS, socialChannelLabel, LEGAL_NAME, COMPANY_TAX_ID, COMPANY_REGISTER_ID } from "./public-identity";
import { useEffect, useState } from "react";
import { footerColumns } from "./public-nav";
import { FEATURE_ENTRIES, featureHref } from "@/lib/marketing/feature-pages";
import { getHasPublicPartners } from "@/lib/public-partners.functions";

/** Subsolul site-ului public: banda bleumarin din `docs/model-site.html`, în ambele teme, cu toate linkurile. */
export function PublicFooter({ description = "CRM imobiliar pentru agențiile din România: proprietăți, clienți, cereri, lead-uri, matching automat, activități și rapoarte, într-o singură platformă." }: { description?: string }) {
  const year = new Date().getFullYear();
  // „Agenții partenere” apare doar când pagina e indexabilă (are cel puțin o agenție).
  const [hasPartners, setHasPartners] = useState(false);
  useEffect(() => {
    getHasPublicPartners().then(setHasPartners, () => setHasPartners(false));
  }, []);
  return (
    <footer className="sp-foot">
      <div className="sp-w">
        <div className="sp-foot__top">
          <div>
            <Link to="/" className="block w-40" aria-label="Habitoo CRM — pagina principală">
              <img src={darkLogo.url} alt="Habitoo CRM" width={160} height={75} loading="lazy" decoding="async" className="block h-auto w-40" />
            </Link>
            <p className="mt-5 max-w-sm">{description}</p>
            <p className="mt-4 max-w-md text-sm">
              Habitoo CRM este operat de {LEGAL_NAME} · CUI {COMPANY_TAX_ID} · {COMPANY_REGISTER_ID}
            </p>
            <a href={GOOGLE_PROFILE_URL} target="_blank" rel="noopener noreferrer" className="mt-3 inline-flex min-h-11 items-center underline">
              Lasă-ne o recenzie pe Google
            </a>
          </div>
          <div className="sp-foot__cols">
            <div>
              <h3>Funcționalități</h3>
              <ul>
                {FEATURE_ENTRIES.slice(0, 8).map((e) => (
                  <li key={e.key}>
                    <a href={featureHref(e)}>{e.name}</a>
                  </li>
                ))}
              </ul>
            </div>
            {footerColumns.map((col) => (
              <div key={col.title}>
                <h3>{col.title}</h3>
                <ul>
                  {col.links.filter((l) => l.to !== "/agentii" || hasPartners).map((l) => (
                    <li key={l.to}>
                      <Link to={l.to}>{l.label}</Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
        <div className="sp-foot__end">
          <p>© {year} Habitoo CRM. Toate drepturile rezervate.</p>
          <div>
            <button type="button" onClick={openCookiePreferences} className="min-h-11 underline">
              Preferințe cookie-uri
            </button>
            <p>Platformă multi-agenție, cu date izolate pentru fiecare agenție.</p>
            {/* Canalele Habitoo, în ordinea listei comune (Google ultimul); fiecare are zona de atingere de 44 px. */}
            <span className="flex items-center">
              {SOCIAL_CHANNELS.map((channel) => (
                <a key={channel.key} href={channel.url} target="_blank" rel="noopener noreferrer" aria-label={socialChannelLabel(channel)} className="grid size-11 place-items-center">
                  <SocialIcon channel={channel.key} className="size-4" />
                </a>
              ))}
            </span>
          </div>
        </div>
      </div>
    </footer>
  );
}
