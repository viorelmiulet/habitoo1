// Opening a generated image or clip: the CRM's temporary address goes straight to the in-app browser
// (`expo-web-browser`), else to the phone's own. It is not kept, logged or shown on screen.
import { Linking } from "react-native";

export async function openMedia(url: string): Promise<void> {
  try {
    const { openBrowserAsync } = await import("expo-web-browser");
    await openBrowserAsync(url, { showInRecents: false, showTitle: false, dismissButtonStyle: "close" });
  } catch {
    await Linking.openURL(url);
  }
}
