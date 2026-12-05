import { useLayoutEffect, useMemo, useState } from "react";
import { cn } from "@/lib/utils";
import { DUR_SLOW_MS } from "./tokens";
import { useInViewOnce } from "./use-in-view-once";

/** Close match of the shared --ease-out curve for values computed in script. */
const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);

/**
 * Counts from 0 to `value` once, when it becomes visible. The server render (and reduced motion)
 * shows the final value, formatted for Romanian.
 */
export function CountUp({
  value,
  duration = DUR_SLOW_MS,
  decimals = 0,
  prefix = "",
  suffix = "",
  className,
}: {
  value: number;
  /** Milliseconds. */
  duration?: number;
  decimals?: number;
  prefix?: string;
  suffix?: string;
  className?: string;
}) {
  const { ref, phase } = useInViewOnce<HTMLSpanElement>({ includeVisible: true });
  const [progress, setProgress] = useState<number | null>(null);
  const format = useMemo(
    () => new Intl.NumberFormat("ro-RO", { minimumFractionDigits: decimals, maximumFractionDigits: decimals }),
    [decimals],
  );

  useLayoutEffect(() => {
    if (phase !== "in" || duration <= 0) return;
    setProgress(0);
    const startedAt = performance.now();
    let frame = requestAnimationFrame(function tick(now) {
      const t = (now - startedAt) / duration;
      if (t >= 1) {
        setProgress(null);
        return;
      }
      setProgress(Math.max(0, t));
      frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [phase, duration]);

  const shown = progress === null ? value : value * easeOut(progress);

  return (
    <span ref={ref} data-count-up data-motion={phase} className={cn("tabular-nums", phase === "wait" && "anim-wait", className)}>
      {`${prefix}${format.format(shown)}${suffix}`}
    </span>
  );
}
