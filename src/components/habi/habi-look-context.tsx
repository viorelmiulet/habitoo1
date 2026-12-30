/**
 * HB2 — Habi ales de utilizatorul conectat, dat platformei printr-un singur context.
 * În afara platformei (site-ul public) nu există furnizor, deci acolo Habi este mereu cel standard.
 */
import { createContext, useContext, useSyncExternalStore, type ReactNode } from "react";
import { HABI_STANDARD, type HabiLook } from "@/lib/habi/habi-look";
import { Habi } from "./Habi";

const HabiLookContext = createContext<HabiLook>(HABI_STANDARD);

export function HabiLookProvider({ look, children }: { look: HabiLook; children: ReactNode }) {
  return <HabiLookContext.Provider value={look}>{children}</HabiLookContext.Provider>;
}

export function useHabiLook(): HabiLook {
  return useContext(HabiLookContext);
}

/** Habi ales de utilizator; aceleași proprietăți ca `Habi`, fără `look`. */
export function MyHabi(props: Omit<Parameters<typeof Habi>[0], "look">) {
  return <Habi look={useHabiLook()} {...props} />;
}

// Habi se bucură o singură dată pe Acasă, după „Așa îl vreau”.
let joy = false;
const listeners = new Set<() => void>();
const emit = () => { for (const listener of listeners) listener(); };

export function celebrateHabi() {
  joy = true;
  emit();
}
export function endHabiJoy() {
  if (!joy) return;
  joy = false;
  emit();
}
export function useHabiJoy(): boolean {
  return useSyncExternalStore(
    (listener) => { listeners.add(listener); return () => listeners.delete(listener); },
    () => joy,
    () => false,
  );
}
