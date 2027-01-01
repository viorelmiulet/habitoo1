/**
 * Logo-ul unui portal imobiliar, cu fallback la tokenul text din registry.
 *
 * Imaginile sunt assets locale (nu hotlink către site-urile portalurilor).
 * Dacă un portal nu are logo local sau imaginea nu se încarcă, se afișează
 * inițialele definite în `registry.ts`.
 */
import { useEffect, useRef, useState } from "react";
import clickimobLogo from "@/assets/portals/clickimob-logo.webp.asset.json";
import imobliLogo from "@/assets/portals/imobli.png.asset.json";
import imobiliaremilitariLogo from "@/assets/portals/imobiliaremilitari.png.asset.json";
import locuitLogo from "@/assets/portals/locuit.png.asset.json";
import bazaruldecaseLogo from "@/assets/portals/bazaruldecase.png.asset.json";
import facebookLogo from "@/assets/portals/facebook.svg";
import homedirectLogo from "@/assets/portals/homedirect.png";
import houseraLogo from "@/assets/portals/housera.png.asset.json";
import homepitchLogo from "@/assets/portals/homepitch.png";
import imobiliareRoLogo from "@/assets/portals/imobiliare_ro.png";
import imospotLogo from "@/assets/portals/imospot.png";
import imo24Logo from "@/assets/portals/imo24.png";
import homezzLogo from "@/assets/portals/homezz.png";
import imopediaLogo from "@/assets/portals/imopedia.png";
import imoveLogo from "@/assets/portals/imove.png";
import lacheieLogo from "@/assets/portals/lacheie.png";
import olxLogo from "@/assets/portals/olx.png";
import olxDirectLogo from "@/assets/portals/olx_direct.png";
import oferaLogo from "@/assets/portals/ofera.png.asset.json";
import zupLogo from "@/assets/portals/zup.svg.asset.json";
import primulanuntLogo from "@/assets/portals/primulanunt.png";
import publi24Logo from "@/assets/portals/publi24.png";
import properstarLogo from "@/assets/portals/properstar.png.asset.json";
import vdiLogo from "@/assets/portals/vdi.png";
import romimoLogo from "@/assets/portals/romimo.png";
import storiaLogo from "@/assets/portals/storia.png";
import zonataLogo from "@/assets/portals/zonata.png";
import imobiliareplusLogo from "@/assets/portals/imobiliareplus.png";
import vumsiLogo from "@/assets/portals/vumsi.png";
import vrexaLogo from "@/assets/portals/vrexa.png";
import { getPortalDefinition, portalLogoIds } from "@/lib/portals/registry";
import { cn } from "@/lib/utils";

const PORTAL_LOGOS: Record<string, string> = {
  clickimob: clickimobLogo.url,
  imobli: imobliLogo.url,
  imobiliaremilitari: (imobiliaremilitariLogo as { url: string }).url,
  locuit: (locuitLogo as { url: string }).url,
  bazaruldecase: (bazaruldecaseLogo as { url: string }).url,
  facebook_catalog: facebookLogo,
  imove: imoveLogo,
  lacheie: lacheieLogo,
  imospot: imospotLogo,
  imo24: imo24Logo,
  homezz: homezzLogo,
  imopedia: imopediaLogo,
  homedirect: homedirectLogo,
  housera: (houseraLogo as { url: string }).url,
  homepitch: homepitchLogo,
  imobiliare_ro: imobiliareRoLogo,
  storia: storiaLogo,
  olx: olxLogo,
  olx_direct: olxDirectLogo,
  ofera: oferaLogo.url,
  zup: zupLogo.url,
  publi24: publi24Logo,
  properstar: properstarLogo.url,
  romimo: romimoLogo,
  primulanunt: primulanuntLogo,
  vdi: vdiLogo,
  zonata: zonataLogo,
  imobiliareplus: imobiliareplusLogo,
  vumsi: vumsiLogo,
  vrexa: vrexaLogo,
};

/** URL-ul logo-ului local al portalului, dacă există. */
export function portalLogoSrc(portalId: string): string | undefined {
  return PORTAL_LOGOS[portalId];
}

/**
 * Logo-ul public al portalului: cel local din lista fixă, altfel logo-ul
 * dinamic din definiția portalului (ex. cel servit de feed). `undefined` doar
 * când nu există niciunul.
 */
export function publicPortalLogoSrc(portalId: string): string | undefined {
  return PORTAL_LOGOS[portalId] ?? getPortalDefinition(portalId)?.logo_url ?? undefined;
}

/** Există logo local pentru portalul dat? */
export function hasPortalLogo(portalId: string): boolean {
  return Boolean(PORTAL_LOGOS[portalId]);
}

type Props = {
  portalId: string;
  /** Nume afișat, folosit pentru alt text. */
  name: string;
  /** Token text de rezervă (ex. "HP"). */
  fallback?: string;
  /** Latura pătratului, în px (înălțimea, când `width` este dat). */
  size?: number;
  /** Lățimea casetei, în px, pentru siglele late; implicit pătrat. */
  width?: number;
  /**
   * Adresa siglei, când apelantul o are deja (ex. lista SuperAdmin, care vede și portalurile ascunse agențiilor).
   * `null` = fără siglă; lipsă = sursa obișnuită, după identificatorul portalului.
   */
  src?: string | null;
  className?: string;
  /** Alt text al imaginii; când e setat, logo-ul devine accesibil screen-reader-urilor. */
  alt?: string;
};

export function PortalLogo({ portalId, name, fallback, size = 32, width, src: given, className, alt }: Props) {
  const src = given === undefined ? publicPortalLogoSrc(portalId) : (given ?? undefined);
  // Eșecul ține de o adresă anume: o siglă nouă (altă adresă) se afișează fără reîncărcarea paginii.
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const failed = Boolean(src) && failedSrc === src;
  // O imagine din pagina trimisă de server poate eșua înainte ca pagina să devină interactivă, iar eroarea nu mai
  // ajunge aici. Când imaginea pare goală, o verificăm o dată separat; o siglă validă nu este atinsă.
  const imgRef = useRef<HTMLImageElement>(null);
  useEffect(() => {
    const img = imgRef.current;
    if (!src || !img || !img.complete || img.naturalWidth > 0) return;
    let live = true; const probe = new Image();
    probe.onerror = () => { if (live) setFailedSrc(src); };
    probe.src = src;
    return () => { live = false; probe.onerror = null; };
  }, [src]);
  const initials = fallback ?? name.slice(0, 2).toUpperCase();

  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center justify-center overflow-hidden rounded-md border border-border bg-plate dark:border-transparent",
        !src || failed ? "bg-muted text-[0.7rem] font-semibold text-foreground" : null,
        className,
      )}
      style={{ width: width ?? size, height: size }}
      aria-hidden={alt ? undefined : true}
      title={name}
    >
      {src && !failed ? (
        <img
          src={src}
          alt={alt ?? ""}
          width={width ?? size}
          height={size}
          loading="lazy"
          className="size-full object-contain p-0.5"
          ref={imgRef}
          onError={() => setFailedSrc(src ?? null)}
        />
      ) : (
        initials
      )}
    </span>
  );
}

/**
 * Logo-urile unei intrări de portal. Pentru perechile acoperite de o singură
 * integrare (ex. Storia + OLX) se afișează ambele logo-uri pe același rând.
 */
export function PortalLogoStack({
  portalId,
  name,
  size = 32,
  className,
  alt,
}: {
  portalId: string;
  name: string;
  size?: number;
  className?: string;
  alt?: string;
}) {
  const ids = portalLogoIds(portalId);
  if (ids.length === 1) {
    return <PortalLogo portalId={portalId} name={name} size={size} className={className} alt={alt} />;
  }
  return (
    <span className={cn("inline-flex shrink-0 items-center gap-1", className)}>
      {ids.map((id) => (
        <PortalLogo key={id} portalId={id} name={name} size={size} alt={alt} />
      ))}
    </span>
  );
}
