import { Linking, Platform } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useTabBarClearance } from "@/components/floating-tab-bar";

import { dialable } from "./schedule";
import { space } from "./theme";

/** Top and bottom room for a tab screen's scroll content: iPhone's tab bar insets it itself. */
export function useTabPadding(): { paddingTop: number; paddingBottom: number } {
  const insets = useSafeAreaInsets();
  const clearance = useTabBarClearance();
  return {
    paddingTop: Platform.OS === "ios" ? space.stack : insets.top + space.stack,
    // Android keeps room for the floating "Lead nou" button above its bar.
    paddingBottom: clearance + space.group + (Platform.OS === "android" ? 72 : 0),
  };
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
