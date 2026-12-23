// The only module that touches the phone's notifications for viewing reminders. Loaded with `import()` once the
// switch in Cont is on, so `defineNotifications` runs once and only for agents who turned reminders on.
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";

import { askNotificationPermission, defineNotifications } from "./os/notifications";
import { REMINDER_HIDDEN_PREVIEW, REMINDER_KIND, REMINDER_SCOPE, REMINDERS_LABEL } from "./reminders";

export { useNotificationPermission } from "./os/notifications";

export const reminders = defineNotifications({
  [REMINDER_KIND]: { label: REMINDERS_LABEL, interruption: "active", hiddenPreview: REMINDER_HIDDEN_PREVIEW },
});

/** Shows the phone's prompt; only ever called from the switch being turned on. */
export const askForReminders = askNotificationPermission;

/** Cancels every pending viewing reminder, also when the phone no longer allows notifications. */
export async function cancelViewingReminders(): Promise<void> {
  if (Platform.OS !== "ios" && Platform.OS !== "android") return;
  const pending = await Notifications.getAllScheduledNotificationsAsync();
  for (const request of pending) {
    // `lib/os/notifications` names what it schedules `lov:<scope>:<id>`.
    if (request.identifier.startsWith(`lov:${REMINDER_SCOPE}:`)) await Notifications.cancelScheduledNotificationAsync(request.identifier);
  }
}
