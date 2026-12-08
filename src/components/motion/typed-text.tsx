import { useEffect, useMemo, useRef, useState } from "react";
import { prefersReducedMotion } from "./use-in-view-once";

/** A typed answer never takes longer than this, whatever its length. */
export const TYPED_MAX_MS = 1500;
const WORD_MS = 45;

/** Words with the whitespace before them, so joining a prefix reproduces the text exactly. */
export function typedWords(text: string): string[] {
  return text.match(/\s*\S+\s*$|\s*\S+/g) ?? [];
}
/** Milliseconds a text of `words` words takes to appear, capped at TYPED_MAX_MS. */
export function typedDuration(words: number): number {
  return Math.min(TYPED_MAX_MS, Math.max(0, words) * WORD_MS);
}
/** How many words are visible `elapsed` ms after the start. */
export function typedVisible(elapsed: number, words: number): number {
  const duration = typedDuration(words);
  return duration <= 0 || elapsed >= duration ? words : Math.max(0, Math.floor((elapsed / duration) * words));
}

/**
 * Reveals `text` word by word once, from mount. With `animate` false or reduced motion the whole text
 * is there from the first render; `showAll` skips to the end.
 */
export function useTypedText(text: string, animate: boolean, onStep?: () => void): { shown: string; typing: boolean; showAll: () => void } {
  const words = useMemo(() => typedWords(text), [text]);
  const [typing, setTyping] = useState(() => animate && words.length > 1 && !prefersReducedMotion());
  const [count, setCount] = useState(0);
  const step = useRef(onStep);
  step.current = onStep;
  useEffect(() => {
    if (!typing) return;
    const startedAt = performance.now();
    let frame = requestAnimationFrame(function tick(now) {
      const visible = typedVisible(now - startedAt, words.length);
      if (visible >= words.length) {
        setTyping(false);
        return;
      }
      setCount(visible);
      frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [typing, words]);
  useEffect(() => {
    step.current?.();
  }, [count, typing]);
  return { shown: typing ? words.slice(0, count).join("") : text, typing, showAll: () => setTyping(false) };
}
