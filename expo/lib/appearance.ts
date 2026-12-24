// The person's choice of light, dark or the phone's setting. No React Native imports: the rules run under `bun test`.

export type Appearance = "light" | "dark" | "auto";

/** The key under which the choice is kept on the phone; not tied to an account. */
export const APPEARANCE_STORAGE_KEY = "habitoo.appearance";

export const DEFAULT_APPEARANCE: Appearance = "auto";

/** In the order the control shows them. */
export const APPEARANCE_OPTIONS: { label: string; value: Appearance; icon: "sun" | "moon" | "device" }[] = [
  { label: "Luminos", value: "light", icon: "sun" },
  { label: "Întunecat", value: "dark", icon: "moon" },
  { label: "Automat", value: "auto", icon: "device" },
];

export const APPEARANCE_HINT = "„Automat” urmează setarea telefonului.";

/** A missing or unknown saved value means the phone's setting. */
export function parseAppearance(saved: unknown): Appearance {
  return APPEARANCE_OPTIONS.find((option) => option.value === saved)?.value ?? DEFAULT_APPEARANCE;
}

/** The value NativeWind's `colorScheme.set` takes. */
export function appearanceColorScheme(appearance: Appearance): "light" | "dark" | "system" {
  return appearance === "auto" ? "system" : appearance;
}
