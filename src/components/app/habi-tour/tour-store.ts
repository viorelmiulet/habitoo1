/**
 * TR1 — starea turului cu Habi, ținută doar în browser: dacă rulează (robotul din colț se ascunde,
 * ghidurile de pagină nu pornesc singure) și cererile de pornire venite din alte părți ale platformei.
 */
import { useSyncExternalStore } from "react";

let active = false;
let requests = 0;
const listeners = new Set<() => void>();
const emit = () => {
  for (const listener of listeners) listener();
};
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export function setHabiTourActive(next: boolean) {
  if (active === next) return;
  active = next;
  emit();
}
export function useHabiTourActive(): boolean {
  return useSyncExternalStore(subscribe, () => active, () => false);
}
export function habiTourActive(): boolean {
  return active;
}

/** Cere deschiderea turului (meniul contului, „fă-mi un tur” scris lui Habi, rândul de pe Acasă). */
export function requestHabiTour() {
  requests += 1;
  emit();
}
export function useHabiTourRequests(): number {
  return useSyncExternalStore(subscribe, () => requests, () => 0);
}

/** Doar pentru teste. */
export function resetHabiTourStore() {
  active = false;
  requests = 0;
  emit();
}
