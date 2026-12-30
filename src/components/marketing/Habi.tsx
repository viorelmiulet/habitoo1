import { Habi } from "@/components/habi/Habi";
import { HABI_STANDARD } from "@/lib/habi/habi-look";
import { cn } from "@/lib/utils";

/**
 * Habi pe site-ul public: mereu cel standard (Clasic, auriu, fața închisă), același desen ca în platformă (HB2).
 * Site-ul nu citește alegerea niciunui cont. Salută o dată, la apariție; cu „reducere mișcare” stă nemișcat.
 * Este decorativ: textul de lângă el spune ce trebuie spus.
 */
export function HabiRobot({ variant = "full", className }: { variant?: "full" | "head"; className?: string }) {
  return <Habi look={HABI_STANDARD} full={variant === "full"} state={variant === "full" ? "hi" : "idle"} className={cn("sp-rb", className)} />;
}

/** Habi mic, o singură dată pe pagină, lângă un text scurt; duce la secțiunea lui de pe pagina principală. */
export function HabiNote({ children }: { children: string }) {
  return (
    <a href="/#habi" className="sp-habi" data-habi-note>
      <HabiRobot variant="head" />
      <span>{children}</span>
    </a>
  );
}
