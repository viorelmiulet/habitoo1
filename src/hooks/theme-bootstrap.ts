export type ThemePreference = "light" | "dark" | "system";
export const DEFAULT_THEME: ThemePreference = "light";
export const THEME_STORAGE_KEY = "habitoo.theme";
export const APP_DEEP_CLASS = "app-deep";
/** Marks the saved dark choice for the public pages (`.mk-root`); light is the default. */
export const PUBLIC_DARK_CLASS = "public-dark";

/**
 * Parser-blocking head script. Public pages get only `public-dark`; the CRM
 * classes are applied only on authenticated CRM paths, never on public hosts.
 */
export const CRM_THEME_BOOTSTRAP = `(() => {
  let preference = ${JSON.stringify(DEFAULT_THEME)};
  try {
    const saved = localStorage.getItem(${JSON.stringify(THEME_STORAGE_KEY)});
    if (saved === 'light' || saved === 'dark' || saved === 'system') preference = saved;
  } catch {}
  const dark = preference === 'dark' || (preference === 'system' && typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches);
  const root = document.documentElement;
  root.classList.toggle(${JSON.stringify(PUBLIC_DARK_CLASS)}, dark);
  if (location.hostname === 'www.habitoo.ro' || location.hostname === 'habitoo.ro') return;
  if (!/^\\/(app|superadmin)(\\/|$)/.test(location.pathname)) return;
  root.classList.toggle('dark', dark);
  root.classList.toggle(${JSON.stringify(APP_DEEP_CLASS)}, dark);
  root.style.colorScheme = dark ? 'dark' : 'light';
})();`;
