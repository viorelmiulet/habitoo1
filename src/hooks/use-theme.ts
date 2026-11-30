import { useCallback, useEffect, useLayoutEffect, useState } from "react";
import { APP_DEEP_CLASS, DEFAULT_THEME, THEME_STORAGE_KEY as STORAGE_KEY, type ThemePreference } from "./theme-bootstrap";
export { APP_DEEP_CLASS, DEFAULT_THEME, type ThemePreference } from "./theme-bootstrap";

const EVENT = "habitoo:theme";

function readPreference(): ThemePreference {
  if (typeof window === "undefined") return DEFAULT_THEME;
  try {
    const v = window.localStorage.getItem(STORAGE_KEY);
    return v === "dark" || v === "light" || v === "system" ? v : DEFAULT_THEME;
  } catch {
    return DEFAULT_THEME;
  }
}

export function resolve(pref: ThemePreference): "light" | "dark" {
  if (pref !== "system") return pref;
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return "light";
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

/**
 * Tema aplicației CRM (light / dark / system). Clasa `dark` este aplicată pe
 * <html> DOAR cât timp este montată o zonă autentificată (vezi `useApplyTheme`
 * în AppShell), astfel încât site-ul public rămâne neschimbat.
 */
export function useTheme() {
  const [preference, setPreferenceState] = useState<ThemePreference>(DEFAULT_THEME);
  const [resolved, setResolved] = useState<"light" | "dark">("light");

  useEffect(() => {
    const onChange = () => {
      const next = readPreference();
      setPreferenceState(next);
      setResolved(resolve(next));
    };
    onChange();
    const mql = typeof window.matchMedia === "function" ? window.matchMedia("(prefers-color-scheme: dark)") : null;
    mql?.addEventListener("change", onChange);
    window.addEventListener(EVENT, onChange);
    window.addEventListener("storage", onChange);
    return () => {
      window.removeEventListener(EVENT, onChange);
      window.removeEventListener("storage", onChange);
      mql?.removeEventListener("change", onChange);
    };
  }, []);

  const setPreference = useCallback((next: ThemePreference) => {
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      /* stocare indisponibilă */
    }
    setPreferenceState(next);
    setResolved(resolve(next));
    window.dispatchEvent(new Event(EVENT));
  }, []);

  return { preference, setPreference, resolved };
}

/** Aplică tema pe <html> cât timp componenta apelantă este montată. */
export function useApplyTheme() {
  const { preference } = useTheme();

  useLayoutEffect(() => {
    const root = document.documentElement;
    const apply = () => {
      const mode = resolve(readPreference());
      root.classList.toggle("dark", mode === "dark");
      root.classList.toggle(APP_DEEP_CLASS, mode === "dark");
      root.style.colorScheme = mode;
    };
    apply();
    const mql = typeof window.matchMedia === "function" ? window.matchMedia("(prefers-color-scheme: dark)") : null;
    mql?.addEventListener("change", apply);
    return () => {
      mql?.removeEventListener("change", apply);
      root.classList.remove("dark");
      root.classList.remove(APP_DEEP_CLASS);
      root.style.colorScheme = "";
    };
  }, [preference]);
}
