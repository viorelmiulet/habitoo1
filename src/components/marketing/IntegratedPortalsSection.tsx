import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { Pause, Play } from "lucide-react";
import { hasPortalLogo, portalLogoSrc } from "@/components/app/PortalLogo";
import { Container, Eyebrow, Section } from "@/components/marketing/Section";
import { homepagePortals, integrationSlugFor, portalsLabel, publicPortalCount } from "@/lib/portals/integration-pages";
import type { PortalDefinition } from "@/lib/portals/registry";
import { cn } from "@/lib/utils";

const integratedPortals = homepagePortals();
const CARD = "ds-card lift flex w-40 shrink-0 flex-col items-start gap-2.5 p-3 sm:w-44";

/** Plăcuța cu logo și numele portalului; copia decorativă a benzii nu repetă textul alternativ. */
function PortalPlate({ portal, label, decorative = false }: { portal: PortalDefinition; label: string; decorative?: boolean }) {
  const alt = decorative ? "" : `Logo ${portal.display_name}`;
  return (
    <>
      <span className="ds-logo-plate w-full" data-logo-plate>
        {portal.logo_url ? (
          <img src={portal.logo_url} alt={alt} width={120} height={36} loading="lazy" decoding="async" />
        ) : hasPortalLogo(portal.id) ? (
          <img src={portalLogoSrc(portal.id)} alt={alt} width={120} height={36} loading="lazy" decoding="async" className="max-w-[140px]" />
        ) : (
          <span className="font-mono text-xs font-medium text-[#1A2440]">{portal.logo}</span>
        )}
      </span>
      <span className="min-w-0 max-w-full truncate font-mono text-xs ds-text-2">{label}</span>
    </>
  );
}

export function IntegratedPortalsSection({ dynamic = [] }: { dynamic?: PortalDefinition[] }) {
  const [paused, setPaused] = useState(false);
  const portals = [...integratedPortals, ...dynamic.map((portal) => ({ portal, label: portal.display_name }))];
  const half = Math.ceil(portals.length / 2);
  const bands = [portals.slice(0, half), portals.slice(half)];

  return (
    <Section id="portaluri" className="pt-12 sm:pt-16">
      <Container>
        <div className="ds-panel p-6 sm:p-10 lg:p-12">
          <div className="grid gap-8 lg:grid-cols-2 lg:items-end">
            <div>
              <Eyebrow>Integrări</Eyebrow>
              <h2 className="mt-4 flex flex-wrap items-end gap-x-4 gap-y-1 text-3xl text-balance sm:text-4xl">
                <span className="text-6xl leading-none font-bold sm:text-8xl">{publicPortalCount(dynamic)}</span>
                <span className="sr-only"> </span>
                <span className="pb-1">CRM-ul imobiliar cu cele mai multe integrări: {portalsLabel(publicPortalCount(dynamic))} dintr-un singur loc</span>
              </h2>
            </div>
            <p className="text-base leading-relaxed text-muted-foreground sm:text-lg">
              Introduci proprietatea o dată și ajunge pe toate portalurile alese, cu actualizare și retragere automată. Cererile clienților de pe portalurile care le trimit intră direct în CRM.
            </p>
          </div>
          <div className="mt-8 flex justify-end">
            <button type="button" onClick={() => setPaused((value) => !value)} className="motion-toggle ds-btn ds-btn-ghost text-sm">
              {paused ? <Play className="size-4" aria-hidden /> : <Pause className="size-4" aria-hidden />}
              {paused ? "Pornește" : "Pauză"}
            </button>
          </div>
          <div className="portal-bands mt-3" data-paused={paused}>
            {bands.map((band, index) => (
              <div key={index} className={cn("marquee", index === 1 && "marquee--reverse")}>
                <ul className="marquee__track">
                  {band.map(({ portal, label }) => {
                    const slug = integrationSlugFor(portal.id);
                    return (
                      <li key={portal.id} className="flex">
                        {slug ? (
                          <Link to="/integrari/$slug" params={{ slug }} className={cn(CARD, "hover:border-[color:var(--ds-line-strong)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring")}>
                            <PortalPlate portal={portal} label={label} />
                          </Link>
                        ) : (
                          <div className={CARD}><PortalPlate portal={portal} label={label} /></div>
                        )}
                      </li>
                    );
                  })}
                </ul>
                <div className="marquee__track" aria-hidden="true">
                  {band.map(({ portal, label }) => (
                    <div key={portal.id} className={CARD}><PortalPlate portal={portal} label={label} decorative /></div>
                  ))}
                </div>
              </div>
            ))}
          </div>
          <div className="mt-6 flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
            <p className="text-xs ds-text-3">Numele și logo-urile portalurilor aparțin deținătorilor lor.</p>
            <Link to="/integrari" className="ds-btn ds-btn-ghost">Vezi toate integrările</Link>
          </div>
        </div>
      </Container>
    </Section>
  );
}
