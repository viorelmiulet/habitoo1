import { useEffect, useRef, type CSSProperties } from "react";
import { cn } from "@/lib/utils";
import { prefersReducedMotion } from "./use-in-view-once";

const SHAPE = [0.55, 0.85, 1, 0.85, 0.55];
/** Speech RMS is small (about 0.02–0.2); this brings it to the 0–1 range of the bars. */
const GAIN = 6;

/**
 * Wave bars that follow the microphone volume: `getLevel` returns the current level (0–1 RMS) and the
 * bars only scale on Y through `--level`, with no re-render and no layout. Static under reduced motion.
 */
export function VoiceWave({ getLevel, className }: { getLevel: () => number; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (prefersReducedMotion()) return;
    let frame = requestAnimationFrame(function tick() {
      const level = Math.min(1, Math.max(0, getLevel() * GAIN));
      ref.current?.style.setProperty("--level", level.toFixed(3));
      frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [getLevel]);
  return (
    <span ref={ref} aria-hidden data-voice-wave className={cn("voice-wave", className)}>
      {SHAPE.map((k, i) => (
        <span key={i} className="voice-wave__bar" style={{ "--k": k } as CSSProperties} />
      ))}
    </span>
  );
}
