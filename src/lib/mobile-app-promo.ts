// Cardul „Aplicația pentru Android” de pe Acasă: regula de afișare și valorile ținute
// minte în browser, pe utilizator. Nu există evidență a telefoanelor cu aplicația
// instalată, deci cardul se ascunde doar la alegerea utilizatorului.

export const MOBILE_APP_PROMO_KEY_PREFIX = "habitoo.mobileAppPromo.v1.";
export const MOBILE_APP_PROMO_LATER_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

export type MobileAppPromoSaved =
  | { state: "installed" }
  | { state: "later"; until: number };

export function mobileAppPromoKey(userId: string): string {
  return `${MOBILE_APP_PROMO_KEY_PREFIX}${userId}`;
}

/** Valoarea salvată la „Am instalat-o”: cardul nu mai apare. */
export function mobileAppPromoInstalled(): string {
  return JSON.stringify({ state: "installed" } satisfies MobileAppPromoSaved);
}

/** Valoarea salvată la „Nu acum”: cardul revine după 30 de zile. */
export function mobileAppPromoLater(now: number): string {
  return JSON.stringify({ state: "later", until: now + MOBILE_APP_PROMO_LATER_DAYS * DAY_MS } satisfies MobileAppPromoSaved);
}

/** Cardul apare fără valoare salvată, cu o valoare stricată sau după ce a trecut amânarea. */
export function mobileAppPromoVisible(saved: string | null | undefined, now: number): boolean {
  if (!saved) return true;
  let parsed: unknown;
  try {
    parsed = JSON.parse(saved);
  } catch {
    return true;
  }
  if (!parsed || typeof parsed !== "object") return true;
  const value = parsed as { state?: unknown; until?: unknown };
  if (value.state === "installed") return false;
  if (value.state === "later" && typeof value.until === "number" && Number.isFinite(value.until)) return now >= value.until;
  return true;
}
