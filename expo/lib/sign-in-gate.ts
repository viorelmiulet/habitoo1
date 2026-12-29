// Poarta dintre o sesiune abia primită de la Google și aplicație: cât timp CRM-ul verifică dacă acel cont are
// o agenție, aplicația rămâne pe ecranul de intrare. Tot aici, ieșirea care închide numai sesiunea acestui telefon.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useSyncExternalStore } from "react";
import { Platform } from "react-native";

import { supabase } from "@/integrations/supabase/client";

// Rămâne scris cât durează verificarea: o aplicație închisă la mijloc nu pornește cu un cont neverificat.
const CHECKING_KEY = "habitoo.sign-in.checking";
// Quick view poate pleca de pe pagină spre Google și se întoarce printr-o reîncărcare; acolo nu se ține minte.
const remembers = Platform.OS !== "web";

type Gate = { ready: boolean; held: boolean };
let gate: Gate = { ready: !remembers, held: false };
const listeners = new Set<() => void>();

function set(next: Partial<Gate>): void {
  gate = { ...gate, ...next };
  listeners.forEach((listener) => listener());
}

/** Iese numai de pe acest telefon; sesiunile de pe site și de pe alte dispozitive rămân. */
export async function leaveThisPhone(): Promise<void> {
  const { error } = await supabase.auth.signOut({ scope: "local" });
  if (error) throw error;
}

export function holdSignIn(on: boolean): void {
  set({ held: on });
  if (!remembers) return;
  (on ? AsyncStorage.setItem(CHECKING_KEY, "1") : AsyncStorage.removeItem(CHECKING_KEY)).catch(() => undefined);
}

if (remembers) {
  AsyncStorage.getItem(CHECKING_KEY)
    .then(async (unfinished) => {
      if (!unfinished) return;
      set({ held: true });
      await leaveThisPhone().catch(() => undefined);
      await AsyncStorage.removeItem(CHECKING_KEY).catch(() => undefined);
    })
    .catch(() => undefined)
    .finally(() => set({ ready: true, held: false }));
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
const snapshot = () => gate;

export function useSignInGate(): Gate {
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}
