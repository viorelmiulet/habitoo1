import { DarkTheme, DefaultTheme, type Theme } from "expo-router";
import { colorScheme, useColorScheme } from "nativewind";
import { type ColorValue, DynamicColorIOS, Platform, StyleSheet } from "react-native";

import type { WaitingTone } from "./home";

export { innerRadius, radius } from "./radius";

// Spacing steps in pt; the same names as the Tailwind spacing tokens.
export const space = { inline: 4, stack: 8, item: 12, inset: 16, margin: 20, group: 32, pause: 48, hero: 96 } as const;

// One device pixel: the width of every separator line (`border-hairline`, `h-hairline` in classes).
export const hairline = StyleSheet.hairlineWidth;

// Hex mirror of the RGB channels in global.css — change a token in both places.
// Idea: the agency's brass door plate. Navy enamel carries the next viewing; brass marks the time. Motion verb: slide.
export const palette = {
  light: {
    background: "#f2f4f6",
    foreground: "#0e1e2b",
    card: "#ffffff",
    cardForeground: "#0e1e2b",
    primary: "#0e1e2b",
    primaryForeground: "#ffffff",
    secondary: "#e4e8ec",
    secondaryForeground: "#0e1e2b",
    muted: "#e4e8ec",
    mutedForeground: "#56616d",
    destructive: "#a12a1f",
    destructiveForeground: "#ffffff",
    border: "#dde2e7",
    input: "#e4e8ec",
    plate: "#0e1e2b",
    brassText: "#8a6324",
  },
  dark: {
    background: "#0b1620",
    foreground: "#e6eaee",
    card: "#13212d",
    cardForeground: "#e6eaee",
    primary: "#d6a85a",
    primaryForeground: "#0e1e2b",
    secondary: "#182a39",
    secondaryForeground: "#e6eaee",
    muted: "#182a39",
    mutedForeground: "#9aa7b4",
    destructive: "#f08a80",
    destructiveForeground: "#0b1620",
    border: "#223545",
    input: "#182a39",
    plate: "#13212d",
    brassText: "#d6a85a",
  },
} as const;

// Fixed in both appearances: brass and the lettering on the navy plate.
export const brand = { brass: "#d6a85a", onPlate: "#f2f4f6", onPlateMuted: "#a9b4bf", navy: "#0e1e2b" } as const;

// The circles of the „Te așteaptă” rows on Acasă: a quiet tint behind the symbol, per appearance. Defined only here.
export const waitingTones: Record<keyof typeof palette, Record<WaitingTone, { circle: string; icon: string }>> = {
  light: {
    copper: { circle: "#f3e6d8", icon: "#8a4b1f" },
    green: { circle: "#dcf0e3", icon: "#1f6b3f" },
    teal: { circle: "#d8eeee", icon: "#17666b" },
  },
  dark: {
    copper: { circle: "#3a2a1c", icon: "#e0a877" },
    green: { circle: "#173526", icon: "#7fd3a0" },
    teal: { circle: "#14343a", icon: "#7ccfd4" },
  },
};

// The small labels on a property card: the same tints as the „Te așteaptă” circles, per appearance. Defined only here.
export type TagTone = "green" | "copper";
const tagTone = (scheme: keyof typeof palette, tone: TagTone) => ({ background: waitingTones[scheme][tone].circle, text: waitingTones[scheme][tone].icon });
export const tagTones: Record<keyof typeof palette, Record<TagTone, { background: string; text: string }>> = {
  light: { green: tagTone("light", "green"), copper: tagTone("light", "copper") },
  dark: { green: tagTone("dark", "green"), copper: tagTone("dark", "copper") },
};

// Manrope, one family name per weight (React Native picks a font file by name).
export const font = { medium: "Manrope_500Medium", semibold: "Manrope_600SemiBold", bold: "Manrope_700Bold", heavy: "Manrope_800ExtraBold" } as const;

export type ColorScheme = keyof typeof palette;
export type ThemeColors = (typeof palette)[ColorScheme];

// NativeWind's store is what `dark:` utilities read, so hook colors and utilities cannot disagree.
export function useAppColorScheme(): ColorScheme {
  return useColorScheme().colorScheme === "dark" ? "dark" : "light";
}

export function useThemeColors(): ThemeColors {
  return palette[useAppColorScheme()];
}

export function useTagTones() {
  return tagTones[useAppColorScheme()];
}

export function useWaitingTones() {
  return waitingTones[useAppColorScheme()];
}

/**
 * A color with a light and a dark value, for style props on every platform (`DynamicColorIOS` throws on Android).
 *
 * iOS swaps it natively when the appearance changes. Android and web return the value for the scheme at the time
 * of the call, so call it while rendering a component that re-renders on a scheme change (one using `useThemeColors`).
 */
export function dynamicColor(light: string, dark: string): ColorValue {
  if (Platform.OS === "ios") return DynamicColorIOS({ light, dark });
  return colorScheme.get() === "dark" ? dark : light;
}

function navigationTheme(scheme: ColorScheme, base: Theme): Theme {
  const colors = palette[scheme];
  return {
    ...base,
    colors: {
      primary: colors.primary,
      background: colors.background,
      card: colors.card,
      text: colors.foreground,
      border: colors.border,
      notification: colors.destructive,
    },
  };
}

export const navigationThemes: Record<ColorScheme, Theme> = {
  light: navigationTheme("light", DefaultTheme),
  dark: navigationTheme("dark", DarkTheme),
};
