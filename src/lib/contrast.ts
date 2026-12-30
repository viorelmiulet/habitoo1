/**
 * Contrastul dintre două culori, după WCAG 2.x, și regula prețului de pe pagina publică a ofertei (SP6):
 * culoarea aleasă de agenție rămâne accentul, iar textul prețului o poartă numai în tema în care are
 * contrast de cel puțin 4,5 față de fundalul paginii; altfel prețul ia culoarea textului.
 */
const channel = (value: number) => {
  const v = value / 255;
  return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
};

/** Luminanța relativă a unei culori `#RRGGBB`; `null` pentru orice altă scriere. */
export function luminance(hex: string): number | null {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex.trim());
  if (!m) return null;
  const [r, g, b] = [m[1], m[2], m[3]].map((part) => channel(parseInt(part ?? "0", 16)));
  return 0.2126 * (r ?? 0) + 0.7152 * (g ?? 0) + 0.0722 * (b ?? 0);
}

/** Raportul de contrast, între 1 și 21; 1 când una dintre culori nu poate fi citită. */
export function contrastRatio(a: string, b: string): number {
  const la = luminance(a);
  const lb = luminance(b);
  if (la === null || lb === null) return 1;
  const [hi, lo] = la > lb ? [la, lb] : [lb, la];
  return (hi + 0.05) / (lo + 0.05);
}

export const TEXT_CONTRAST_MIN = 4.5;
/** Fundalul paginilor publice în cele două teme (`--sp-b0`). */
export const PUBLIC_PAGE_BACKGROUND = { light: "#F4F6F8", dark: "#152432" } as const;

/** În ce temă poate purta textul prețului culoarea agenției. */
export function offerPriceAccent(accent: string) {
  return {
    light: contrastRatio(accent, PUBLIC_PAGE_BACKGROUND.light) >= TEXT_CONTRAST_MIN,
    dark: contrastRatio(accent, PUBLIC_PAGE_BACKGROUND.dark) >= TEXT_CONTRAST_MIN,
  };
}

/** Variabilele pentru `.sp-oprice`: accentul mereu, culoarea textului numai în tema în care trece pragul. */
export function offerPriceStyle(accent: string): Record<string, string> {
  const ok = offerPriceAccent(accent);
  return { "--oprice-accent": accent, ...(ok.light ? { "--oprice-l": accent } : {}), ...(ok.dark ? { "--oprice-d": accent } : {}) };
}
