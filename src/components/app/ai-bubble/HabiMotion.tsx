/** Piesele animate ale lui Habi: „Habi scrie…” cu puncte, inelul de lucru și răspunsul cuvânt cu cuvânt. */
import { Button } from "@/components/ui/button";
import { AgencyAnswerContent } from "@/components/app/ai/AgencyAnswerContent";
import { useTypedText } from "@/components/motion";

export function HabiTyping({ className }: { className?: string }) {
  return (
    <span data-testid="habi-typing" className={className}>
      Habi scrie
      <span aria-hidden className="habi-dots">
        <span />
        <span />
        <span />
      </span>
      <span className="sr-only">…</span>
    </span>
  );
}

export function HabiRing() {
  return <span aria-hidden data-testid="habi-ring" className="habi-ring status-spin" />;
}

/** Răspunsul lui Habi: apare cuvânt cu cuvânt doar când `animate`; „Afișează tot” sare la final. */
export function TypedAnswer({ content, animate, onStep }: { content: string; animate: boolean; onStep?: () => void }) {
  const { shown, typing, showAll } = useTypedText(content, animate, onStep);
  return (
    <>
      <AgencyAnswerContent content={shown} />
      {typing ? (
        <Button variant="ghost" size="sm" className="mt-1 h-8 px-2 text-xs text-muted-foreground" onClick={showAll}>
          Afișează tot
        </Button>
      ) : null}
    </>
  );
}
