import fallbackLogo from "@/assets/habitoo-logo.webp.asset.json";

/**
 * Sigla agenției. Fără siglă proprie se arată sigla Habitoo pe fondul ei deschis, aceeași în ambele teme (SP6),
 * ca orice siglă încărcată de o agenție: fără variantă închisă și fără fundal adăugat în jurul ei.
 * Display-only fallback; never changes the agency's stored branding.
 */
export function PublicAgencyLogo({ name, logoUrl, className }: { name: string; logoUrl: string | null; className?: string }) {
  return <img src={logoUrl || fallbackLogo.url} alt={name} loading="lazy" decoding="async" className={className} {...(logoUrl ? {} : { "data-fallback-logo": "" })} />;
}
