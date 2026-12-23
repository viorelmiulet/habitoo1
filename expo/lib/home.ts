import type { SFSymbol } from "expo-symbols";

import { WHATSAPP_SYMBOL } from "./inbox";

// Rules of the Acasă screen without interface. No React Native imports: they run under `bun test`.

/** „Bună dimineața” 05:00–11:59, „Bună ziua” 12:00–17:59, „Bună seara” otherwise; the first name follows when known. */
export function greeting(now: Date, name?: string | null): string {
  const hour = now.getHours();
  const hello = hour >= 5 && hour < 12 ? "Bună dimineața" : hour >= 12 && hour < 18 ? "Bună ziua" : "Bună seara";
  const firstName = (name ?? "").trim().split(/\s+/)[0] ?? "";
  return firstName ? `${hello}, ${firstName}` : hello;
}

export interface HomeShortcut {
  label: string;
  /** What a screen reader says; the same names the header buttons had. */
  accessibilityLabel: string;
  /** SF Symbol; Android and Quick view draw its Material twin from `lib/symbols`. */
  icon: SFSymbol;
  pathname: "/habi" | "/whatsapp" | "/calendar";
  params?: Record<string, string>;
  /** Which unread count of the inbox the shortcut carries. */
  badge?: "whatsapp";
}

/** The row under the next viewing, in this order. */
export const HOME_SHORTCUTS: HomeShortcut[] = [
  { label: "Habi", accessibilityLabel: "Habi – asistentul AI", icon: "sparkles", pathname: "/habi", params: { home: "1" } },
  { label: "WhatsApp", accessibilityLabel: "WhatsApp", icon: WHATSAPP_SYMBOL, pathname: "/whatsapp", badge: "whatsapp" },
  { label: "Calendar", accessibilityLabel: "Calendar și activități", icon: "calendar", pathname: "/calendar" },
];
