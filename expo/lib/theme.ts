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
// GB1: `primary` is a ground (main buttons, selected filters), brass with navy lettering in both appearances. For lettering,
// symbols and outlines on a light ground use `brassText` or `foreground`; `bubble` is the sender's side of a conversation.
// Idea: the agency's brass door plate. Navy enamel carries the next viewing; brass marks the time. Motion verb: slide.
export const palette = {
  light: {
    background: "#f2f4f6",
    foreground: "#0e1e2b",
    card: "#ffffff",
    cardForeground: "#0e1e2b",
    primary: "#d6a85a",
    primaryForeground: "#0e1e2b",
    secondary: "#e4e8ec",
    secondaryForeground: "#0e1e2b",
    muted: "#e4e8ec",
    mutedForeground: "#56616d",
    destructive: "#a12a1f",
    destructiveForeground: "#ffffff",
    border: "#dde2e7",
    input: "#e4e8ec",
    plate: "#0e1e2b",
    bubble: "#0e1e2b",
    bubbleForeground: "#ffffff",
    brassText: "#8a6324",
  },
  dark: {
    background: "#152432",
    foreground: "#e6eaee",
    card: "#1e3141",
    cardForeground: "#e6eaee",
    primary: "#d6a85a",
    primaryForeground: "#0e1e2b",
    secondary: "#273d4f",
    secondaryForeground: "#e6eaee",
    muted: "#273d4f",
    mutedForeground: "#9aa7b4",
    destructive: "#f08a80",
    destructiveForeground: "#152432",
    border: "#314a5e",
    input: "#273d4f",
    plate: "#1e3141",
    bubble: "#d6a85a",
    bubbleForeground: "#0e1e2b",
    brassText: "#d6a85a",
  },
} as const;

// Fixed in both appearances: brass and the lettering on the navy plate.
export const brand = { brass: "#d6a85a", onPlate: "#f2f4f6", onPlateMuted: "#a9b4bf", navy: "#0e1e2b" } as const;

// The tinted circles of the approved model (the „Te așteaptă” rows, tiles, notifications): a quiet ground and its symbol,
// per appearance. Defined only here.
export const waitingTones: Record<keyof typeof palette, Record<WaitingTone, { circle: string; icon: string }>> = {
  light: {
    copper: { circle: "#f6ecd9", icon: "#8a6324" },
    green: { circle: "#dff3e6", icon: "#1c6b3c" },
    teal: { circle: "#d9f1f0", icon: "#0f5e5c" },
  },
  dark: {
    copper: { circle: "#463b25", icon: "#d6a85a" },
    green: { circle: "#1f4633", icon: "#7fd3a0" },
    teal: { circle: "#1b4649", icon: "#7ad6d1" },
  },
};

// The small labels on a property card and the stage chip of a lead: the same grounds, with lettering a step darker
// in the light appearance. Defined only here.
export type TagTone = "green" | "copper";
export const tagTones: Record<keyof typeof palette, Record<TagTone, { background: string; text: string }>> = {
  light: { green: { background: "#dff3e6", text: "#17532f" }, copper: { background: "#f6ecd9", text: "#6f4e19" } },
  dark: { green: { background: "#1f4633", text: "#7fd3a0" }, copper: { background: "#463b25", text: "#d6a85a" } },
};

// Values of the approved model that no token carries: the bottom bar's ground, the pill under the selected tab, and
// the brass-and-navy pair of the „+” and of the account circle (GB1: the same in both appearances), `tab` the selected tab's lettering. `line`, `quiet` and
// `back` are the dividers, the quiet lettering and the „Înapoi” of Acasă, the bottom bar and a function's header: the
// approved model's in the dark appearance, the tokens' in the light one. Defined only here.
export const chrome = {
  light: { bar: "#ffffff", tabPill: "#f6ecd9", accent: "#d6a85a", onAccent: "#0e1e2b", tab: "#0e1e2b", ring: "#8b95a0", grabber: "#c3cbd3", danger: "#f7e1de", raised: "#ffffff", placeholder: "#757575", line: "#dde2e7", quiet: "#56616d", back: "#8a6324" },
  dark: { bar: "#1a2b3a", tabPill: "#463b25", accent: "#d6a85a", onAccent: "#0e1e2b", tab: "#d6a85a", ring: "#8b95a0", grabber: "#4a6074", danger: "#4a2a28", raised: "#3a5165", placeholder: "#9aa7b4", line: "#38526a", quiet: "#aebac5", back: "#d6a85a" },
} as const;

// Onest (FN1), one family name per weight (React Native picks a font file by name); the files are in assets/fonts.
// text = 400 (body), ui = 500 (buttons, tabs, labels, small titles), title = 600 (titles and large numbers).
export const font = { text: "Onest-Regular", ui: "Onest-Medium", title: "Onest-SemiBold" } as const;
/** The files expo-font loads at start-up, keyed by the family names above. */
export const fontFiles = {
  [font.text]: require("../assets/fonts/Onest-Regular.ttf"),
  [font.ui]: require("../assets/fonts/Onest-Medium.ttf"),
  [font.title]: require("../assets/fonts/Onest-SemiBold.ttf"),
} as const;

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

export function useChrome() {
  return chrome[useAppColorScheme()];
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
