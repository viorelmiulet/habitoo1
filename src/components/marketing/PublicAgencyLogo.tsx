import lightLogo from "@/assets/habitoo-logo.webp.asset.json";
import darkLogo from "@/assets/brand/habitoo-logo-dark.png.asset.json";
import { cn } from "@/lib/utils";

/** Display-only fallback; never changes the agency's stored branding. */
export function PublicAgencyLogo({ name, logoUrl, className }: { name: string; logoUrl: string | null; className?: string }) {
  if (logoUrl) return <img src={logoUrl} alt={name} loading="lazy" decoding="async" className={className} />;
  return (
    <>
      <img src={lightLogo.url} alt={name} loading="lazy" decoding="async" className={cn("mk-logo-light bg-card", className)} />
      <img src={darkLogo.url} alt={name} loading="lazy" decoding="async" className={cn("mk-logo-dark bg-card", className)} />
    </>
  );
}