// HM2 — what the app knows about the bubble while it is open: whether it is on screen (lists leave room under their
// last row) and whether the agency has the assistant switched on, kept per account as the site keeps it per browser.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useSyncExternalStore } from "react";
import { useWindowDimensions } from "react-native";

import { bubbleRoom } from "./habi-bubble";

const KEY = "habitoo.habi.on.";

type State = { shown: boolean; account: string | null; answered: boolean; enabled: boolean | null | undefined; remembered: boolean | null };
let state: State = { shown: false, account: null, answered: false, enabled: null, remembered: null };
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
const snapshot = () => state;
function set(next: Partial<State>): void {
  state = { ...state, ...next };
  listeners.forEach((listener) => listener());
}

export function useBubbleStore(): State {
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}

/** The bubble says whether it is on screen. */
export function setBubbleShown(shown: boolean): void {
  if (state.shown !== shown) set({ shown });
}

/** The account changed: nothing of the previous one is used, and its last answer is read from the phone. */
export function followBubbleAccount(account: string | null): void {
  if (state.account === account) return;
  set({ account, answered: false, enabled: null, remembered: null });
  if (!account) return;
  AsyncStorage.getItem(KEY + account)
    .then((value) => {
      if (state.account === account && !state.answered) set({ remembered: value === "1" ? true : value === "0" ? false : null });
    })
    .catch(() => undefined);
}

/** What the CRM said about the assistant (`assistantEnabled` of the AI overview); Acasă tells it too, at each return. */
export function noteAssistant(account: string | null, enabled: boolean | null | undefined): void {
  if (!account || state.account !== account) return;
  set({ answered: true, enabled });
  AsyncStorage.setItem(KEY + account, enabled === false ? "0" : "1").catch(() => undefined);
}

/**
 * The room to add under a screen's last row while the bubble is on screen; 0 when it is not. Add it to the
 * `paddingBottom` of the screen's scrolling content.
 */
export function useHabiRoom(): number {
  const { width } = useWindowDimensions();
  const shown = useSyncExternalStore(subscribe, () => state.shown, () => state.shown);
  return bubbleRoom(width, shown);
}
