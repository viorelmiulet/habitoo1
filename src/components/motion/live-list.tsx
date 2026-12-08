import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { cn } from "@/lib/utils";
import { DUR_SLOW_MS } from "./tokens";

const reducedMotion = () => typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Tells apart the items a list had when it first loaded from those that arrived later: `isFresh(id)` is
 * true only for the latter, so history never animates. Pass `ids` as undefined while the list is loading.
 */
export function useFreshKeys(ids: readonly string[] | undefined): ((id: string) => boolean) & { settle: () => void } {
  const initial = useRef<Set<string> | null>(null);
  if (ids && !initial.current) initial.current = new Set(ids);
  const current = useRef(ids);
  current.current = ids;
  const isFresh = (id: string) => !!initial.current && !initial.current.has(id);
  /** Marks everything shown so far as seen (e.g. when a popover closes), so it does not enter again. */
  const settle = () => {
    if (initial.current) for (const id of current.current ?? []) initial.current.add(id);
  };
  return Object.assign(isFresh, { settle });
}

/**
 * Counts how many times `count` grew: 0 until the first increase. Never for the first loaded value
 * (`live` false until then) or a decrease. Use the number as a `key` to replay a one-shot animation.
 */
export function useIncreaseTick(count: number, live = true): number {
  const prev = useRef<number | null>(live ? count : null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    // Cât numărul nu e încă încărcat (`live` fals) nu există o valoare de comparat.
    if (live && prev.current !== null && count > prev.current) setTick((n) => n + 1);
    prev.current = live ? count : null;
  }, [count, live]);
  return tick;
}

/** A counter pill that pulses once each time its count grows; never for the first loaded value (`live` false until then) or a decrease. */
export function PulseBadge({ count, live = true, className, children }: { count: number; live?: boolean; className?: string; children?: ReactNode }) {
  const pulse = useIncreaseTick(count, live);
  if (!count) return null;
  return (
    <span key={pulse} data-pulse={pulse || undefined} className={cn(className, pulse > 0 && "badge-pulse")}>
      {children ?? count}
    </span>
  );
}

/**
 * For items grouped in columns (`groups`: item id → column): returns the column that just received an
 * item which was already on screen in another column, for the length of the slow token (the highlight's
 * duration). Nothing on first load or for items that are new.
 */
export function useMovedInto(groups: Readonly<Record<string, string>>): { target: string | null } {
  const prev = useRef<Readonly<Record<string, string>> | null>(null);
  const [target, setTarget] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const signature = Object.entries(groups).map(([id, group]) => `${id}:${group}`).join("|");
  useEffect(() => {
    const before = prev.current;
    prev.current = groups;
    if (!before) return;
    for (const [id, group] of Object.entries(groups)) {
      if (before[id] !== undefined && before[id] !== group) {
        setTarget(group);
        clearTimeout(timer.current);
        timer.current = setTimeout(() => setTarget(null), DUR_SLOW_MS);
        return;
      }
    }
    // `signature` ține locul lui `groups`, care e un obiect nou la fiecare randare.
  }, [signature]);
  return { target };
}

type Point = { x: number; y: number };
const FLIP_FALLBACK_MS = 1200;

function useFlip(ref: RefObject<HTMLElement | null>, order: string, resetKey: string, measure: (el: HTMLElement, host: HTMLElement) => Point, sameKeysOnly: boolean): void {
  const places = useRef<Map<string, Point>>(new Map());
  const lastReset = useRef(resetKey);
  useLayoutEffect(() => {
    const host = ref.current;
    const before = places.current;
    const after = new Map<string, Point>();
    const items = host ? Array.from(host.querySelectorAll<HTMLElement>("[data-flip-key]")) : [];
    for (const el of items) after.set(el.dataset["flipKey"]!, measure(el, host!));
    places.current = after;
    const skip = lastReset.current !== resetKey || reducedMotion();
    lastReset.current = resetKey;
    if (skip || !host) return;
    if (sameKeysOnly && (before.size !== after.size || [...after.keys()].some((key) => !before.has(key)))) return;
    const moved: HTMLElement[] = [];
    for (const el of items) {
      const old = before.get(el.dataset["flipKey"]!);
      const now = after.get(el.dataset["flipKey"]!)!;
      const dx = old ? old.x - now.x : 0;
      const dy = old ? old.y - now.y : 0;
      if (!dx && !dy) continue;
      el.style.setProperty("--flip-x", `${dx}px`);
      el.style.setProperty("--flip-y", `${dy}px`);
      el.classList.remove("flip-play");
      el.classList.add("flip-from");
      if (dy > 0) el.dataset["flipUp"] = "";
      else delete el.dataset["flipUp"];
      moved.push(el);
    }
    if (!moved.length) return;
    void host.offsetHeight; // aplică poziția veche înainte de tranziție
    for (const el of moved) {
      el.classList.replace("flip-from", "flip-play");
      const done = (event?: Event) => {
        // Doar sfârșitul propriei alunecări; tranzițiile copiilor sau ale pseudo-elementelor nu contează.
        const e = event as TransitionEvent | undefined;
        if (e && (e.target !== el || e.propertyName !== "transform" || e.pseudoElement)) return;
        el.removeEventListener("transitionend", done);
        clearTimeout(fallback);
        el.classList.remove("flip-play");
        delete el.dataset["flipUp"];
      };
      const fallback = setTimeout(done, FLIP_FALLBACK_MS);
      el.addEventListener("transitionend", done);
    }
  }, [ref, order, resetKey, measure, sameKeysOnly]);
}

const measureTop = (el: HTMLElement): Point => ({ x: 0, y: el.offsetTop });
const measureInHost = (el: HTMLElement, host: HTMLElement): Point => {
  const a = el.getBoundingClientRect();
  const b = host.getBoundingClientRect();
  return { x: a.left - b.left + host.scrollLeft, y: a.top - b.top + host.scrollTop };
};

/**
 * FLIP for a reordered list: children marked `data-flip-key` slide from their old place to the new one
 * (transform only). Positions are only recorded, without animation, when `resetKey` changes (e.g. a search).
 */
export function useFlipList(ref: RefObject<HTMLElement | null>, order: string, resetKey = ""): void {
  useFlip(ref, order, resetKey, measureTop, false);
}

/**
 * FLIP for a board of columns: an item marked `data-flip-key` slides on both axes when it changes column
 * or place. Runs only when the same items are on screen before and after (a move), never when items
 * appear or disappear (first load, filters).
 */
export function useFlipBoard(ref: RefObject<HTMLElement | null>, placement: string): void {
  useFlip(ref, placement, "", measureInHost, true);
}
