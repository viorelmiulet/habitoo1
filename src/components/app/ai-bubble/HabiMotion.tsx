/** Piesele animate ale lui Habi: „Habi scrie…” cu puncte, starea de lucru și inelul de lucru. */
import { useHabiCopy } from "@/components/habi/habi-look-context";

export function HabiTyping({ className }: { className?: string }) {
  const habiCopy = useHabiCopy();
  return (
    <span data-testid="habi-typing" className={className}>
      {habiCopy.writing}
      <span aria-hidden className="habi-dots">
        <span />
        <span />
        <span />
      </span>
      <span className="sr-only">…</span>
    </span>
  );
}

/**
 * Ce face Habi chiar acum („Mă uit la lead-uri…”), cu punctele animate în locul celor scrise. Cititorul de ecran aude
 * starea din regiunea de anunț a panoului, nu de aici.
 */
export function HabiStatus({ text, className }: { text: string; className?: string }) {
  return (
    <span data-testid="habi-status" aria-hidden className={className}>
      {text.replace(/…$/, "")}
      <span className="habi-dots">
        <span />
        <span />
        <span />
      </span>
    </span>
  );
}

export function HabiRing() {
  return <span aria-hidden data-testid="habi-ring" className="habi-ring status-spin" />;
}
