// MB2 — the site's drawing page inside the app (`react-native-webview`): it draws the poster with the site's own models
// and prepares images for Instagram as the browser does. The web view is a native part added with „Promovare”, so it
// loads only when it is there; a copy of the app installed before it shows what is missing instead.
import { type ComponentType, type Ref, useImperativeHandle, useRef } from "react";
import { type StyleProp, TurboModuleRegistry, type ViewStyle } from "react-native";

const webview = TurboModuleRegistry?.get("RNCWebViewModule") ? (require("react-native-webview") as typeof import("react-native-webview")) : null;

/** False in a copy of the app installed before the poster was added: it needs the newer version. */
export const canDraw = webview !== null;
export type PromoBrowserHandle = { post: (text: string) => void };

// The part of the web view this component uses; its own class typing does not fit this React's JSX.
type Page = { postMessage: (text: string) => void };
type PageProps = {
  ref?: Ref<Page>;
  source: { uri: string };
  originWhitelist: string[];
  onMessage: (event: { nativeEvent: { data: string } }) => void;
  javaScriptEnabled: boolean;
  domStorageEnabled: boolean;
  scrollEnabled: boolean;
  bounces: boolean;
  setSupportMultipleWindows: boolean;
  accessibilityLabel?: string | undefined;
  style?: StyleProp<ViewStyle>;
};

export function PromoBrowser({ url, onMessage, ref, style, label }: { url: string; onMessage: (data: string) => void; ref?: Ref<PromoBrowserHandle>; style?: StyleProp<ViewStyle>; label?: string }) {
  const view = useRef<Page>(null);
  useImperativeHandle(ref, () => ({ post: (text: string) => view.current?.postMessage(text) }), []);
  if (!webview) return null;
  const WebView = webview.WebView as unknown as ComponentType<PageProps>;
  return (
    <WebView
      ref={view}
      source={{ uri: url }}
      originWhitelist={["https://*", "http://*"]}
      onMessage={(event) => onMessage(event.nativeEvent.data)}
      javaScriptEnabled
      domStorageEnabled={false}
      scrollEnabled={false}
      bounces={false}
      setSupportMultipleWindows={false}
      accessibilityLabel={label}
      style={[{ backgroundColor: "transparent" }, style]}
    />
  );
}
