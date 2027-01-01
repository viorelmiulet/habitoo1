// „Turul cu Habi” on the phone: where the tour stands while the app is open, and the icons it can point at. Nothing
// here is kept on the phone: the progress is the CRM's (getMobileHabiTour, markMobileHabiTour, through the store).
import { useSyncExternalStore } from "react";

import type { TourBox } from "./habi-tour";

export type TourView = "welcome" | "step" | "break" | "end";
export type TourState = {
  open: boolean;
  view: TourView;
  part: number;
  step: number;
  /** Raised each time the account asks for the tour from Cont. */
  asked: number;
  /** Whether the tour has been opened since the app started: it starts by itself once at most. */
  shown: boolean;
};

let state: TourState = { open: false, view: "welcome", part: 0, step: 0, asked: 0, shown: false };
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
const snapshot = () => state;
function set(next: Partial<TourState>): void {
  state = { ...state, ...next };
  listeners.forEach((listener) => listener());
}

export function useTour(): TourState {
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}

/** Whether the tour is on: Acasă leaves room under the grid so its last icons can be brought up. */
export function useTourOpen(): boolean {
  return useSyncExternalStore(subscribe, snapshot, snapshot).open;
}

/** The first screen, with the five parts. */
export function openTour(): void {
  set({ open: true, view: "welcome", part: 0, step: 0, shown: true });
}
/** From Cont, „Turul cu Habi”: it opens once Acasă is back on screen. */
export function askForTour(): void {
  set({ asked: state.asked + 1 });
}
export function showTour(view: TourView, part = state.part, step = state.step): void {
  set({ view, part, step });
}
export function closeTour(): void {
  pointed = null;
  set({ open: false });
}
/** On leaving the account. */
export function forgetTour(): void {
  set({ open: false, view: "welcome", part: 0, step: 0, shown: false });
}

// ── What the tour points at ─────────────────────────────────────────────────────────────────────────────────────

type Measurable = { measureInWindow: (callback: (x: number, y: number, width: number, height: number) => void) => void };
const nodes = new Map<string, Measurable>();
const refs = new Map<string, (node: Measurable | null) => void>();

/** Where an option of the tour stands: an icon of the grid, an item of the bottom bar, or Habi's bubble in the corner. */
export type TourPlace = "grid" | "bar" | "corner";

/** A `ref` for an icon of the grid (`grid`), an item of the bottom bar (`bar`) or the bubble's place (`corner`): the same function at every render. */
export function tourRef(place: TourPlace, target: string): (node: Measurable | null) => void {
  const key = `${place}:${target}`;
  let ref = refs.get(key);
  if (!ref) {
    ref = (node) => {
      if (node) nodes.set(key, node);
      else nodes.delete(key);
    };
    refs.set(key, ref);
  }
  return ref;
}

export function measureNode(node: Measurable | null | undefined): Promise<TourBox | null> {
  return new Promise((resolve) => {
    if (!node) return resolve(null);
    // A node that left the screen never answers: the tour goes on without it.
    const timer = setTimeout(() => resolve(null), 400);
    try {
      node.measureInWindow((x, y, w, h) => {
        clearTimeout(timer);
        resolve([x, y, w, h].every(Number.isFinite) && w > 0 && h > 0 ? { x, y, w, h } : null);
      });
    } catch {
      clearTimeout(timer);
      resolve(null);
    }
  });
}

/** Where an option stands on the screen now, or null when it is not there. */
export function measureTarget(place: TourPlace, target: string): Promise<TourBox | null> {
  return measureNode(nodes.get(`${place}:${target}`));
}
export function hasTarget(place: TourPlace, target: string): boolean {
  return nodes.has(`${place}:${target}`);
}

/** What the tour shows right now, as `place:target`; the bubble comes back on screen while it is the bubble's place. */
let pointed: string | null = null;
const readPointed = () => pointed;
export function setTourTarget(next: string | null): void {
  if (pointed === next) return;
  pointed = next;
  listeners.forEach((listener) => listener());
}
export function useTourTarget(): string | null {
  return useSyncExternalStore(subscribe, readPointed, readPointed);
}

/** Acasă's scrolling area: its frame on screen, how far it is scrolled, and how to scroll it. */
export type TourScroll = { frame: Measurable | null; offset: () => number; scrollTo: (y: number, animated: boolean) => void };
let scroll: TourScroll | null = null;
export function setTourScroll(next: TourScroll | null): void {
  scroll = next;
}
export function tourScroll(): TourScroll | null {
  return scroll;
}
