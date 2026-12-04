/**
 * Starea panoului asistentului (deschis/închis) și ultima pagină din /app,
 * ținute doar în browser. Nimic nu se scrie la încărcarea modulului.
 */
import { useSyncExternalStore } from "react";

let open = false;
let lastHref: string | null = null;
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

export function setAssistantOpen(next: boolean) {
  if (open === next) return;
  open = next;
  emit();
}

export function openAssistant() {
  setAssistantOpen(true);
}

/** Ultima pagină obișnuită din /app, folosită de linkurile vechi. */
export function rememberAssistantPage(href: string) {
  lastHref = href;
}

export function lastAssistantPage(): string | null {
  return lastHref;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useAssistantOpen(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => open,
    () => false,
  );
}

/** Doar pentru teste. */
export function resetAssistantStore() {
  open = false;
  lastHref = null;
  emit();
}
