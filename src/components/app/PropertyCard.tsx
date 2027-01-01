import type { CSSProperties, ReactNode } from "react";
/**
 * Cardul de proprietate din grila listei, după modelul aprobat (`V.pro` din `docs/model-web.html`):
 * poza mare, titlul, suprafața și etajul, prețul auriu și eticheta colorată a stării.
 * Prezentare doar: datele și acțiunile vin din pagina listei.
 */
import { Link } from "@tanstack/react-router";
import { Star } from "lucide-react";

import { PortalLogoLinks } from "@/components/app/properties/PortalLogoLinks";
import { type PropertyCover } from "@/components/app/PropertyThumb";
import { HbIcon } from "@/components/icons/HbIcon";
import { Checkbox } from "@/components/ui/checkbox";
import { propertyTypeLabels } from "@/lib/labels";
import type { PropertyPortalCell } from "@/lib/portals.functions";
import { propertyCardFacts, propertyCardPrice, propertyCardTag, STAGGERED_ROWS } from "@/lib/property-list-row";
import { cn } from "@/lib/utils";
import { DevelopmentBadge } from "@/components/app/developments/DevelopmentBadge";
import { useState } from "react";

export type PropertyCardRow = {
  id: string;
  title: string;
  reference: string | null;
  status: string;
  property_type: string;
  transaction_kind: string;
  price: number | null;
  currency: string | null;
  price_plus_vat?: boolean | null;
  surface: number | null;
  floor: number | null;
  building_floors?: number | null;
  development_id?: string | null;
};

/** Poza reală a anunțului; fără poză, un fond simplu cu iconița funcției. */
function Photo({ cover, title }: { cover: PropertyCover; title: string }) {
  const [failed, setFailed] = useState(false);
  if (cover.src && !failed) {
    return <img src={cover.src} alt={cover.alt ?? title} loading="lazy" decoding="async" onError={() => setFailed(true)} />;
  }
  return <span className="hb-p-none" data-no-photo><HbIcon glyph="pro" size="m" /><span className="sr-only">Fără fotografie</span></span>;
}

export function PropertyCard({
  property, cover, favorite, onToggleFavorite, selected, onSelectedChange, portalCells,
  developmentName, cloneMarks, agentName, promotions = [], menu, index = 0,
}: {
  property: PropertyCardRow;
  developmentName?: string | null | undefined;
  cloneMarks?: ReactNode;
  cover: PropertyCover;
  favorite: boolean;
  onToggleFavorite: () => void;
  selected: boolean;
  onSelectedChange: (next: boolean) => void;
  portalCells: PropertyPortalCell[];
  agentName?: string | null;
  /** Etichetele „Promovat” (portal · serviciu). */
  promotions?: { label: string }[];
  /** Meniul de acțiuni al rândului, același ca în listă. */
  menu?: ReactNode;
  /** Locul în pagină: doar primele carduri vin pe rând. */
  index?: number;
}) {
  const activePortals = portalCells.filter((c) => c.selected);
  const facts = propertyCardFacts(property) || (propertyTypeLabels[property.property_type] ?? property.property_type);
  const price = propertyCardPrice(property);
  const tag = propertyCardTag(property);
  const staggered = index < STAGGERED_ROWS;

  return (
    <article
      data-property-row
      data-selected={selected || undefined}
      className={cn("hb-card hb-p", !staggered && "hb-still")}
      style={staggered ? ({ "--i": index } as CSSProperties) : undefined}
    >
      <div data-property-photo className="hb-p-ph">
        <Photo cover={cover} title={property.title} />
        <span className="hb-p-on left-2.5">
          <Checkbox
            checked={selected}
            onCheckedChange={(c) => onSelectedChange(c === true)}
            aria-label={`Selectează ${property.reference ?? property.title}`}
            className="bg-card"
          />
        </span>
        <span className="hb-p-on right-2.5">
          <button type="button" onClick={onToggleFavorite} aria-pressed={favorite} aria-label={favorite ? "Scoate din favorite" : "Adaugă la favorite"} title={favorite ? "Scoate din favorite" : "Adaugă la favorite"}>
            <Star className={cn("size-4", favorite && "fill-gold text-gold")} aria-hidden />
          </button>
          {menu}
        </span>
      </div>

      <div className="hb-p-body">
        <Link to="/app/properties/$id" params={{ id: property.id }} className="hb-p-t">{property.title}</Link>
        <small>{facts}</small>
        <span className="hb-p-r">
          {price ? <strong>{price}</strong> : <strong data-no-price>Fără preț</strong>}
          <span className="hb-tag" style={{ "--k": tag.color } as CSSProperties}>{tag.label}</span>
        </span>
        <div className="hb-p-x">
          <p>
            {property.reference ? <span className="font-mono">{property.reference}</span> : null}
            {property.reference && agentName ? " · " : null}
            {agentName ?? null}
          </p>
          {promotions.length > 0 ? (
            <p className="flex flex-wrap gap-1.5">
              {promotions.map((badge) => <span key={badge.label} className="hb-tag hb-tag-gold">{badge.label}</span>)}
            </p>
          ) : null}
          {activePortals.length > 0 ? <PortalLogoLinks cells={activePortals} /> : null}
          {property.development_id ? <DevelopmentBadge id={property.development_id} name={developmentName} /> : null}
          {cloneMarks}
        </div>
      </div>
    </article>
  );
}
