import { useRouter } from "expo-router";
import { useEffect, useMemo } from "react";

import { useNow } from "@/components/native/useNow";
import { reminderRoute, REMINDER_KIND, REMINDER_SCOPE, viewingReminders } from "@/lib/reminders";
import { cancelViewingReminders, reminders, useNotificationPermission } from "@/lib/reminders-os";
import { reportReminderPermission } from "@/lib/reminders-store";
import { useStore } from "@/lib/store";

/**
 * Keeps one pending reminder per upcoming viewing while `on`; with `on` false every reminder is cancelled.
 * Reached only through `ViewingReminders`, which loads it once the switch is on.
 */
export default function ViewingRemindersLive({ on }: { on: boolean }) {
  const store = useStore();
  const router = useRouter();
  const now = useNow("minute");
  const { state } = useNotificationPermission();

  useEffect(() => reportReminderPermission(state), [state]);

  const list = useMemo(() => (on ? viewingReminders(store.viewings, now) : []), [on, store.viewings, now]);
  // The list is the whole truth: a viewing that is new, moved, ticked or deleted changes it, and the phone follows.
  reminders.useSchedule(list, { scope: REMINDER_SCOPE });

  useEffect(() => {
    // Also when the phone no longer allows notifications, where the schedule above does nothing.
    if (!on) cancelViewingReminders().catch(() => undefined);
  }, [on]);

  reminders.useAction(REMINDER_KIND, (event) => {
    if (on) router.push(reminderRoute(event.data) as never);
  });

  return null;
}
