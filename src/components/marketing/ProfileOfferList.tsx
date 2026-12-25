import { Link } from "@tanstack/react-router";
import type { ProfileOffers } from "@/lib/public-profiles.server";
import { paginationPages } from "@/lib/marketing/agency-seo";

const PAGE_LINK = "inline-flex min-h-11 min-w-11 items-center justify-center";
const fmt = (n: number, c: string) => `${new Intl.NumberFormat("ro-RO").format(n)} ${c}`;

/** Server-paginated list of eligible offers for an agency or agent profile. */
export function ProfileOfferList({ offers, pageHref }: { offers: ProfileOffers; pageHref: (page: number) => string }) {
  if (!offers.items.length) return <p className="text-muted-foreground">Nicio ofertă publicată momentan.</p>;
  return (
    <div className="space-y-6">
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {offers.items.map((o) => (
          <li key={o.slug} className="lift rounded-[22px] border border-border bg-card shadow-soft">
            <Link to="/oferta/$id" params={{ id: o.slug }} className="block">
              <div className="aspect-[4/3] w-full overflow-hidden rounded-t-[21px] bg-muted">
                {o.imageId ? <img src={`/api/public/sites/v1/media/${o.imageId}`} alt={o.title} loading="lazy" className="size-full object-cover" /> : null}
              </div>
              <div className="space-y-1 p-4">
                <p className="line-clamp-2 text-sm font-semibold text-navy">{o.title}</p>
                <p className="text-xs text-muted-foreground">
                  {[o.district, o.city].filter(Boolean).join(", ")}
                  {o.rooms ? ` · ${o.rooms} ${o.rooms === 1 ? "cameră" : "camere"}` : ""}
                  {o.surface ? ` · ${o.surface} m²` : ""}
                </p>
                {o.price ? <p className="text-sm font-semibold text-navy">{fmt(o.price, o.currency)}{o.transactionKind === "rent" ? " / lună" : ""}</p> : null}
              </div>
            </Link>
          </li>
        ))}
      </ul>
      {offers.pages > 1 ? (
        <nav aria-label="Paginare oferte" className="space-y-2 text-sm">
          <ul className="flex flex-wrap items-center gap-1">
            {offers.page > 1 ? <li><a href={pageHref(offers.page - 1)} rel="prev" className={`${PAGE_LINK} px-3 font-semibold underline`}>Anterioara</a></li> : null}
            {paginationPages(offers.page, offers.pages).map((n, index) => n === "…" ? (
              <li key={`gap-${index}`} aria-hidden className="px-1 text-muted-foreground">…</li>
            ) : n === offers.page ? (
              <li key={n}><span aria-current="page" className={`${PAGE_LINK} rounded-lg border border-border bg-muted px-2 font-bold text-foreground`}>{n}</span></li>
            ) : (
              <li key={n}><a href={pageHref(n)} aria-label={`Pagina ${n}`} className={`${PAGE_LINK} rounded-lg px-2 font-semibold text-navy hover:underline`}>{n}</a></li>
            ))}
            {offers.page < offers.pages ? <li><a href={pageHref(offers.page + 1)} rel="next" className={`${PAGE_LINK} px-3 font-semibold underline`}>Următoarea</a></li> : null}
          </ul>
          <p className="text-muted-foreground">Pagina {offers.page} din {offers.pages}</p>
        </nav>
      ) : null}
    </div>
  );
}
