import { Link } from "@tanstack/react-router";
import { publicPortalLogoSrc } from "@/components/app/PortalLogo";
import { publicPortalEntries } from "@/lib/portals/integration-pages";
import type { PortalDefinition } from "@/lib/portals/registry";
import { cn } from "@/lib/utils";

type Entry = { id: string; name: string; slug: string | null; logo: string | undefined };

const CARD = "ds-card lift flex w-40 shrink-0 flex-col items-start gap-2.5 p-3 sm:w-44";

/** Portalurile publice ale primei pagini, în ordinea listei comune, fiecare cu logo-ul lui (fix, apoi cel din definiție). */
export function homePortalPlates(dynamic: PortalDefinition[] = []): Entry[] {
  const dynamicLogos = new Map(dynamic.map((portal) => [portal.id, portal.logo_url ?? undefined]));
  return publicPortalEntries(dynamic).map((entry) => ({ ...entry, logo: publicPortalLogoSrc(entry.id) ?? dynamicLogos.get(entry.id) }));
}

/** Plăcuța deschisă cu logo (sau cu numele, când portalul nu are logo) și numele dedesubt; copia decorativă nu repetă textul alternativ. */
function PortalPlate({ entry, decorative = false }: { entry: Entry; decorative?: boolean }) {
  return (
    <>
      <span className="ds-logo-plate w-full" data-logo-plate>
        {entry.logo ? (
          <img src={entry.logo} alt={decorative ? "" : `Logo ${entry.name}`} width={120} height={36} loading="lazy" decoding="async" className="max-w-full" />
        ) : (
          <span className="max-w-full truncate text-xs font-medium text-[#1A2440]" data-logo-missing>{entry.name}</span>
        )}
      </span>
      <span className="ds-text-2 max-w-full min-w-0 truncate text-xs">{entry.name}</span>
    </>
  );
}

/** Caruselul de portaluri de pe prima pagină (PO1): două benzi în sensuri opuse, oprite la hover și la focus, statice la „mișcare redusă”. */
export function HomePortalBands({ dynamic = [] }: { dynamic?: PortalDefinition[] }) {
  const portals = homePortalPlates(dynamic);
  const half = Math.ceil(portals.length / 2);
  const bands = [portals.slice(0, half), portals.slice(half)];
  return (
    <div className="portal-bands">
      {bands.map((band, index) => (
        <div key={index} className={cn("marquee", index === 1 && "marquee--reverse")}>
          <ul className="marquee__track">
            {band.map((entry) => (
              <li key={entry.id} className="flex">
                {entry.slug ? (
                  <Link to="/integrari/$slug" params={{ slug: entry.slug }} className={cn(CARD, "hover:border-[color:var(--ds-line-strong)] focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden")}>
                    <PortalPlate entry={entry} />
                  </Link>
                ) : (
                  <span className={CARD}><PortalPlate entry={entry} /></span>
                )}
              </li>
            ))}
          </ul>
          <div className="marquee__track" aria-hidden="true">
            {band.map((entry) => (
              <div key={entry.id} className={CARD}><PortalPlate entry={entry} decorative /></div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
