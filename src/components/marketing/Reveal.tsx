import type { ReactNode } from "react";
import { Reveal as MotionReveal } from "@/components/motion";
import { cn } from "@/lib/utils";

/** Longest wait after an item scrolls in, so late items of a long list do not lag behind. */
const MAX_DELAY_MS = 280;

/**
 * Scroll reveal for public pages: the shared motion `Reveal` (server HTML stays visible, content
 * already on screen is never hidden, reduced motion shows everything at once).
 */
export function Reveal({
  children,
  className,
  delay = 0,
}: {
  children: ReactNode;
  className?: string;
  delay?: number;
}) {
  return (
    <MotionReveal className={cn("min-w-0", className)} {...(delay ? { delay: Math.min(delay, MAX_DELAY_MS) } : {})}>
      {children}
    </MotionReveal>
  );
}
