// The viewing-reminders switch, kept on the phone like the appearance choice. Nothing here loads the notifications
// module: that happens only in `reminders-os.ts`, which is loaded once the switch is on.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useSyncExternalStore } from "react";

import { parseRemindersWanted, REMINDERS_STORAGE_KEY, type ReminderPermission } from "./reminders";

let wanted = false;
let permission: ReminderPermission = "unknown";
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());

AsyncStorage.getItem(REMINDERS_STORAGE_KEY)
  .then((saved) => {
    if (!parseRemindersWanted(saved)) return;
    wanted = true;
    notify();
  })
  .catch(() => {});

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useRemindersWanted(): boolean {
  return useSyncExternalStore(subscribe, () => wanted, () => wanted);
}

/** The phone's answer, as last reported by the loaded notifications module; "unknown" while it is not loaded. */
export function useReminderPermission(): ReminderPermission {
  return useSyncExternalStore(subscribe, () => permission, () => permission);
}

export function setRemindersWanted(next: boolean) {
  if (next === wanted) return;
  wanted = next;
  notify();
  AsyncStorage.setItem(REMINDERS_STORAGE_KEY, next ? "on" : "off").catch(() => {});
}

export function reportReminderPermission(next: ReminderPermission) {
  if (next === permission) return;
  permission = next;
  notify();
}
