// „Semnează pe loc”: pagina de semnare a site-ului, deschisă în browserul din aplicație (`expo-web-browser`).
// Linkul vine de la server, trece direct la browser și nu se păstrează, nu se scrie în jurnal și nu se arată pe ecran.
import { Linking, Platform } from "react-native";

/**
 * Opens the signing page. On iPhone the promise ends when the page is closed; on Android and in Quick view it ends
 * once the page is open, so the screen underneath must not depend on when it returns.
 */
export async function openSigningPage(url: string): Promise<void> {
  try {
    const { openBrowserAsync } = await import("expo-web-browser");
    await openBrowserAsync(url, {
      // No share entry and no separate card among the recent apps: the link stays with this visit.
      enableDefaultShareMenuItem: false,
      showInRecents: false,
      useProxyActivity: false,
      enableBarCollapsing: false,
      showTitle: true,
      dismissButtonStyle: "close",
    });
  } catch {
    // The in-app browser is missing or refused: the phone's browser opens the same page.
    if (Platform.OS === "web") throw new Error("sign-page");
    await Linking.openURL(url);
  }
}
