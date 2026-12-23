import { lazy, Suspense, useEffect, useState } from "react";
import { Platform } from "react-native";

import { useRemindersWanted } from "@/lib/reminders-store";

// Loaded only once the switch is on: an agent who never turns reminders on never loads the notifications module.
const Live = lazy(() => import("./ViewingRemindersLive"));

/** `signedIn` false (the agent left the account) cancels everything, as does turning the switch off. */
export function ViewingReminders({ signedIn }: { signedIn: boolean }) {
  const wanted = useRemindersWanted();
  const native = Platform.OS === "ios" || Platform.OS === "android";
  // Stays mounted after the switch goes off, so the cancelling runs after any scheduling still under way.
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (wanted && native) setArmed(true);
  }, [wanted, native]);
  if (!armed) return null;
  return (
    <Suspense fallback={null}>
      <Live on={wanted && signedIn} />
    </Suspense>
  );
}
