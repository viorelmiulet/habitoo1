import type { CSSProperties, ReactNode } from "react";
import { cn } from "@/lib/utils";
import { phaseClass, useInViewOnce } from "./use-in-view-once";

/**
 * Fades and lifts its content in once, when it scrolls into view. The server render carries no
 * animation class, so the content is in the HTML and visible without JavaScript.
 */
export function Reveal({
  children,
  delay,
  className,
  style,
}: {
  children: ReactNode;
  /** Milliseconds before the entrance starts. */
  delay?: number;
  className?: string;
  style?: CSSProperties;
}) {
  const { ref, phase } = useInViewOnce<HTMLDivElement>();
  const merged = delay === undefined ? style : ({ ...style, "--delay": `${delay}ms` } as CSSProperties);

  return (
    <div ref={ref} data-motion={phase} className={cn(phaseClass(phase, "anim-in"), className)} style={merged}>
      {children}
    </div>
  );
}
