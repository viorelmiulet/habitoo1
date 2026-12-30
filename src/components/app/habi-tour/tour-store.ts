/**
 * TR1 — starea turului cu Habi, ținută doar în browser: dacă rulează (robotul din colț se ascunde,
 * ghidurile de pagină nu pornesc singure) și cererile de pornire venite din alte părți ale platformei.
 */
import { useSyncExternalStore } from "react";

let active = false;
/** Un ghid de pagină rulează (TR2): robotul din colț se ascunde, la fel ca în tur. */
let guide = false;
let requests = 0;
export type HabiHint = { text: string; start: () => void };
/** Replica de primă deschidere a unei pagini, spusă de robotul din colț. */
let hint: HabiHint | null = null;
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
export function setPageGuideActive(next: boolean) {
  if (guide === next) return;
  guide = next;
  emit();
}
/** Habi arată ceva acum: turul sau ghidul unei pagini. */
export function useHabiTourActive(): boolean {
  return useSyncExternalStore(subscribe, () => active || guide, () => false);
}
export function habiTourActive(): boolean {
  return active || guide;
}

export function setHabiHint(next: HabiHint | null) {
  if (hint === next) return;
  hint = next;
  emit();
}
export function useHabiHint(): HabiHint | null {
  return useSyncExternalStore(subscribe, () => hint, () => null);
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
  guide = false;
  hint = null;
  requests = 0;
  emit();
}
