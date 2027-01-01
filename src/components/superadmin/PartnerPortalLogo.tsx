import { PortalLogo } from "@/components/app/PortalLogo";

/** Caseta siglei pe cardurile din „Portaluri API”: aceeași pe toate cardurile, ca numele să înceapă aliniat. */
export const PARTNER_LOGO_BOX = { width: 88, height: 44 } as const;

/**
 * Sigla unui portal în lista SuperAdmin: întreagă, neîntinsă, pe fond alb în ambele teme. Fără siglă sau la o
 * imagine care nu se încarcă apar inițialele, în aceeași casetă.
 */
export function PartnerPortalLogo({ portal }: { portal: { slug: string; display_name: string; logo_url: string | null } }) {
  return (
    <PortalLogo
      portalId={portal.slug}
      name={portal.display_name}
      src={portal.logo_url}
      size={PARTNER_LOGO_BOX.height}
      width={PARTNER_LOGO_BOX.width}
      className="rounded-lg border-border bg-white text-sm text-slate-800 dark:border-transparent [&>img]:p-1.5"
    />
  );
}
