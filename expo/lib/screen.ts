import { Linking, Platform } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { dialable } from "./schedule";
import { space } from "./theme";
import { useHabiRoom } from "./habi-bubble-store";
import { whatsappLinks } from "./whatsapp";

/** Top and bottom room for a tab screen's scroll content: 16 pt under the status bar; the bottom bar takes its own room. */
export function useTabPadding(): { paddingTop: number; paddingBottom: number } {
  const insets = useSafeAreaInsets();
  // The last row can be scrolled above Habi's bubble while it is on screen.
  const habiRoom = useHabiRoom();
  return { paddingTop: insets.top + space.inset, paddingBottom: space.group + habiRoom };
}

export function call(phone: string) {
  Linking.openURL(`tel:+${dialable(phone)}`).catch(() => undefined);
}

/**
 * Opens the conversation with that number in the WhatsApp app on the phone, with the message ready when there is one;
 * the agent presses Send. A phone without WhatsApp opens the same conversation in the browser (`whatsappLinks`).
 * Answers false when the number cannot be written to or nothing could be opened.
 */
export function whatsapp(phone: string | null | undefined, text?: string | null): Promise<boolean> {
  const links = whatsappLinks(phone, text);
  if (!links) return Promise.resolve(false);
  // A browser has no app to hand the conversation to: the web link does it.
  const opened = Platform.OS === "web" ? Linking.openURL(links.web) : Linking.openURL(links.app).catch(() => Linking.openURL(links.web));
  return opened.then(
    () => true,
    () => false,
  );
}

export function directions(address: string) {
  Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`).catch(() => undefined);
}
