import { useLayoutEffect, useRef, useState } from "react";

/**
 * static: server render, first client render, reduced motion, or nothing to animate — content fully visible.
 * wait: below the fold after hydration, hidden by script only until it scrolls in.
 * in: play the animation (once).
 */
export type MotionPhase = "static" | "wait" | "in";

export function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Reports once when the element enters the screen. Elements already on screen at mount stay
 * "static" (never hide what the visitor is looking at) unless `includeVisible` asks to play at once.
 */
export function useInViewOnce<T extends Element>({ includeVisible = false }: { includeVisible?: boolean } = {}) {
  const ref = useRef<T>(null);
  const [phase, setPhase] = useState<MotionPhase>("static");

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    if (prefersReducedMotion()) return;

    if (el.getBoundingClientRect().top < window.innerHeight * 0.92) {
      if (includeVisible) setPhase("in");
      return;
    }

    setPhase("wait");
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setPhase("in");
          io.disconnect();
        }
      },
      { rootMargin: "0px 0px -8% 0px", threshold: 0.08 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [includeVisible]);

  return { ref, phase };
}

export function phaseClass(phase: MotionPhase, playing: string): string | undefined {
  if (phase === "in") return playing;
  if (phase === "wait") return "anim-wait";
  return undefined;
}
