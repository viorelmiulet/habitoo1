import { AiRobot } from "@/components/app/ai-bubble/AiRobot";
import { cn } from "@/lib/utils";

/**
 * Habi pe site-ul public (SP4): robotul existent (`AiRobot`), nedesenat din nou, în culorile lui fixe din model.
 * Salută o dată, la apariție, și clipește; cu „reducere mișcare” stă nemișcat (regulile `.ai-robot` și `.sp-rb`).
 * Este decorativ: textul de lângă el spune ce trebuie spus.
 */
export function HabiRobot({ variant = "full", className }: { variant?: "full" | "head"; className?: string }) {
  return <AiRobot variant={variant} waving={variant === "full"} className={cn("sp-rb", className)} />;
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
