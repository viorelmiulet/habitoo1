// Sigla reală, la mărimea la care este afișată (SP1): aceeași imagine, de zece ori mai ușoară decât originalul.
import lightLogo from "@/assets/brand/habitoo-logo-340.webp.asset.json";
import darkLogo from "@/assets/brand/habitoo-logo-dark-480.webp.asset.json";
import { cn } from "@/lib/utils";

/** Logo public: bleumarin pe tema deschisă, alb pe tema închisă (comutat din CSS, fără flash). */
export function PublicLogo({ className, width, height, priority = false }: { className?: string; width: number; height: number; priority?: boolean }) {
  return (
    <>
      <img src={lightLogo.url} alt="Habitoo CRM" width={width} height={height} className={cn("mk-logo-light", className)} loading={priority ? "eager" : "lazy"} decoding="async" />
      <img src={darkLogo.url} alt="" aria-hidden width={width} height={height} className={cn("mk-logo-dark", className)} loading="lazy" decoding="async" />
    </>
  );
}
