import { Linking } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { dialable } from "./schedule";
import { space } from "./theme";

/** Top and bottom room for a tab screen's scroll content: 16 pt under the status bar; the bottom bar takes its own room. */
export function useTabPadding(): { paddingTop: number; paddingBottom: number } {
  const insets = useSafeAreaInsets();
  return { paddingTop: insets.top + space.inset, paddingBottom: space.group };
}

export function call(phone: string) {
  Linking.openURL(`tel:+${dialable(phone)}`).catch(() => undefined);
}

export function whatsapp(phone: string) {
  Linking.openURL(`https://wa.me/${dialable(phone)}`).catch(() => undefined);
}

export function directions(address: string) {
  Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`).catch(() => undefined);
}
