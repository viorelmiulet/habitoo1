// SA3 — a preview the CRM drew (a newsletter's e-mail, an article), shown as it is and nothing more: scripts are off,
// links do not leave the preview and nothing is stored. The web view is a native part added with „Promovare”, so a
// copy of the app installed before it says what is missing instead.
import type { ComponentType } from "react";
import { type StyleProp, TurboModuleRegistry, View, type ViewStyle } from "react-native";

import { Text } from "@/components/ui/Text";
import { TOOL_TEXT } from "@/lib/portal-tools";

const webview = TurboModuleRegistry?.get("RNCWebViewModule") ? (require("react-native-webview") as typeof import("react-native-webview")) : null;

// The part of the web view this component uses; its own class typing does not fit this React's JSX.
type PageProps = {
  source: { html: string; baseUrl?: string };
  originWhitelist: string[];
  javaScriptEnabled: boolean;
  domStorageEnabled: boolean;
  setSupportMultipleWindows: boolean;
  onShouldStartLoadWithRequest: (request: { url: string }) => boolean;
  accessibilityLabel?: string | undefined;
  style?: StyleProp<ViewStyle>;
};

export function HtmlPreview({ html, label, style }: { html: string; label?: string; style?: StyleProp<ViewStyle> }) {
  if (!webview)
    return (
      <View className="p-[18px]">
        <Text className="font-m text-[15px] leading-[22px] text-muted-foreground">{TOOL_TEXT.previewOld}</Text>
      </View>
    );
  const WebView = webview.WebView as unknown as ComponentType<PageProps>;
  return (
    <WebView
      source={{ html }}
      originWhitelist={["about:blank"]}
      javaScriptEnabled={false}
      domStorageEnabled={false}
      setSupportMultipleWindows={false}
      // Only the drawn document itself loads; a tapped link goes nowhere.
      onShouldStartLoadWithRequest={(request) => request.url === "about:blank" || request.url.startsWith("data:")}
      accessibilityLabel={label}
      style={[{ backgroundColor: "#ffffff" }, style]}
    />
  );
}
