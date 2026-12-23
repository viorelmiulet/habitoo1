import AsyncStorage from "@react-native-async-storage/async-storage";
import { colorScheme } from "nativewind";
import { useSyncExternalStore } from "react";
import { Platform } from "react-native";

import { type Appearance, appearanceColorScheme, APPEARANCE_STORAGE_KEY, DEFAULT_APPEARANCE, parseAppearance } from "./appearance";

let current: Appearance = DEFAULT_APPEARANCE;
let loaded = false;
const listeners = new Set<() => void>();

function apply(appearance: Appearance) {
  try {
    // NativeWind's store drives `dark:` utilities, useThemeColors and, on the phone, the system appearance override.
    colorScheme.set(appearanceColorScheme(appearance));
  } catch {
    // No window (a static web render): the browser applies it after load.
  }
}

AsyncStorage.getItem(APPEARANCE_STORAGE_KEY)
  .then((saved) => {
    current = parseAppearance(saved);
  })
  .catch(() => {})
  .finally(() => {
    // The phone already follows its own setting; Quick view reads nothing from app.json, so it is always seeded.
    if (Platform.OS === "web" || current !== DEFAULT_APPEARANCE) apply(current);
    loaded = true;
    listeners.forEach((notify) => notify());
  });

function subscribe(notify: () => void) {
  listeners.add(notify);
  return () => {
    listeners.delete(notify);
  };
}

/** False until the saved choice is applied. The root layout holds its first frame for it, so no other theme flashes. */
export function useAppearanceReady(): boolean {
  return useSyncExternalStore(subscribe, () => loaded, () => loaded);
}

export function useAppearance(): Appearance {
  return useSyncExternalStore(subscribe, () => current, () => current);
}

/** Applies the choice to the whole app at once and keeps it on the phone. */
export function setAppearance(appearance: Appearance) {
  if (appearance === current) return;
  current = appearance;
  apply(appearance);
  listeners.forEach((notify) => notify());
  AsyncStorage.setItem(APPEARANCE_STORAGE_KEY, appearance).catch(() => {});
}
