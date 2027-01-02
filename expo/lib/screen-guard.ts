// SA2 — no screenshots while a new key is on screen. The guard (`expo-screen-capture`) is a native part added with the
// administrator's portal tools: a copy of the app installed before it does not have it, so it loads only when it is
// there. It asks for no permission: on Android the window is marked secure, on iPhone the system hides its content.
import { requireOptionalNativeModule } from "expo";

const capture = requireOptionalNativeModule("ExpoScreenCapture") ? (require("expo-screen-capture") as typeof import("expo-screen-capture")) : null;
const KEY = "platform-secret";

/** False in a copy of the app installed before the guard was added. */
export const canGuardScreen = capture !== null;

/** Turns the guard on or off; a failure never stops the screen. */
export async function guardScreen(on: boolean): Promise<void> {
  if (!capture) return;
  await (on ? capture.preventScreenCaptureAsync(KEY) : capture.allowScreenCaptureAsync(KEY)).catch(() => undefined);
}
