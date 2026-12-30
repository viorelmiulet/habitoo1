/**
 * HB2 — Habi ales de utilizatorul conectat, dat platformei printr-un singur context.
 * În afara platformei (site-ul public) nu există furnizor, deci acolo Habi este mereu cel standard.
 */
import { createContext, useCallback, useContext, useMemo, useSyncExternalStore, type ReactNode } from "react";
import { HABI_DEFAULT_NAME, HABI_STANDARD, habiNameOr, type HabiLook } from "@/lib/habi/habi-look";
import { habiCopy, habiNamed, type HabiCopy } from "@/lib/habi/habi-texts";
import { Habi } from "./Habi";

const HabiLookContext = createContext<HabiLook>(HABI_STANDARD);

const HabiNameContext = createContext<string>(HABI_DEFAULT_NAME);

/** `name` lipsă înseamnă „Habi”; valoarea este verificată din nou aici, ca nimic nevalid să nu ajungă pe ecran. */
export function HabiLookProvider({ look, name, children }: { look: HabiLook; name?: string | undefined; children: ReactNode }) {
  return (
    <HabiLookContext.Provider value={look}>
      <HabiNameContext.Provider value={habiNameOr(name)}>{children}</HabiNameContext.Provider>
    </HabiLookContext.Provider>
  );
}

/** NU1 — numele asistentului pentru utilizatorul conectat: singurul loc din care îl iau ecranele platformei. */
export function useHabiName(): string {
  return useContext(HabiNameContext);
}

/** Textele platformei cu numele ales (`HABI_COPY`). */
export function useHabiCopy(): HabiCopy {
  const name = useHabiName();
  return useMemo(() => habiCopy(name), [name]);
}

/** Pune numele ales într-un text scris de noi (tur, ghiduri, mesaje fixe). */
export function useHabiNamed(): (text: string) => string {
  const name = useHabiName();
  return useCallback((text: string) => habiNamed(text, name), [name]);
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
