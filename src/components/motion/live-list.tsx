import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { cn } from "@/lib/utils";

const reducedMotion = () => typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Tells apart the items a list had when it first loaded from those that arrived later: `isFresh(id)` is
 * true only for the latter, so history never animates. Pass `ids` as undefined while the list is loading.
 */
export function useFreshKeys(ids: readonly string[] | undefined): (id: string) => boolean {
  const initial = useRef<Set<string> | null>(null);
  if (ids && !initial.current) initial.current = new Set(ids);
  return (id) => !!initial.current && !initial.current.has(id);
}

/** A counter pill that pulses once each time its count grows; never for the first loaded value (`live` false until then) or a decrease. */
export function PulseBadge({ count, live = true, className, children }: { count: number; live?: boolean; className?: string; children?: ReactNode }) {
  const prev = useRef<number | null>(live ? count : null);
  const [pulse, setPulse] = useState(0);
  useEffect(() => {
    // Cât numărul nu e încă încărcat (`live` fals) nu există o valoare de comparat.
    if (live && prev.current !== null && count > prev.current) setPulse((n) => n + 1);
    prev.current = live ? count : null;
  }, [count, live]);
  if (!count) return null;
  return (
    <span key={pulse} data-pulse={pulse || undefined} className={cn(className, pulse > 0 && "badge-pulse")}>
      {children ?? count}
    </span>
  );
}

/**
 * FLIP for a reordered list: children marked `data-flip-key` slide from their old place to the new one
 * (transform only). Positions are only recorded, without animation, when `resetKey` changes (e.g. a search).
 */
export function useFlipList(ref: RefObject<HTMLElement | null>, order: string, resetKey = ""): void {
  const tops = useRef<Map<string, number>>(new Map());
  const lastReset = useRef(resetKey);
  useLayoutEffect(() => {
    const host = ref.current;
    const before = tops.current;
    const after = new Map<string, number>();
    const items = host ? Array.from(host.querySelectorAll<HTMLElement>("[data-flip-key]")) : [];
    for (const el of items) after.set(el.dataset["flipKey"]!, el.offsetTop);
    tops.current = after;
    const skip = lastReset.current !== resetKey || reducedMotion();
    lastReset.current = resetKey;
    if (skip) return;
    const moved: HTMLElement[] = [];
    for (const el of items) {
      const old = before.get(el.dataset["flipKey"]!);
      const delta = old === undefined ? 0 : old - el.offsetTop;
      if (!delta) continue;
      el.style.setProperty("--flip-y", `${delta}px`);
      el.classList.remove("flip-play");
      el.classList.add("flip-from");
      if (delta > 0) el.dataset["flipUp"] = "";
      else delete el.dataset["flipUp"];
      moved.push(el);
    }
    if (!moved.length) return;
    void host!.offsetHeight; // aplică poziția veche înainte de tranziție
    for (const el of moved) {
      el.classList.replace("flip-from", "flip-play");
      el.addEventListener(
        "transitionend",
        () => {
          el.classList.remove("flip-play");
          delete el.dataset["flipUp"];
        },
        { once: true },
      );
    }
  }, [ref, order, resetKey]);
}
