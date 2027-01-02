// Quick view (a browser): the CRM's drawn preview in a frame that runs no script, with the same export as `HtmlPreview.tsx`.
import { createElement } from "react";
import { type StyleProp, View, type ViewStyle } from "react-native";

export function HtmlPreview({ html, label, style }: { html: string; label?: string; style?: StyleProp<ViewStyle> }) {
  return <View style={[{ flex: 1 }, style]}>{createElement("iframe", { srcDoc: html, sandbox: "", title: label ?? "Previzualizare", style: { border: 0, background: "#ffffff", display: "block", width: "100%", height: "100%" } })}</View>;
}
