import { useRef } from "react";
import { cn } from "@/lib/utils";

/**
 * Text that cross-fades when its value changes: the new value fades in while the previous one fades
 * out on top of it (a pseudo-element, so the DOM only ever holds the current value). Nothing counts
 * or ticks, which makes it safe for prices. The first render, and reduced motion, show plain text.
 * `cross={false}` only fades the new value in, for texts whose length changes a lot.
 */
export function SwapText({ value, cross = true, className }: { value: string; cross?: boolean; className?: string }) {
  const last = useRef({ value, previous: undefined as string | undefined });
  if (last.current.value !== value) last.current = { value, previous: last.current.value };
  const previous = last.current.previous;

  return (
    <span key={value} data-swap-text data-prev={cross ? previous : undefined} className={cn("swap-text", className)}>
      <span className={previous === undefined ? undefined : "swap-text__in"}>{value}</span>
    </span>
  );
}
