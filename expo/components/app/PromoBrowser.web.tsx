// Quick view (a browser): the site's drawing page in a frame, with the same exports as `PromoBrowser.tsx`.
import { createElement, type Ref, useEffect, useImperativeHandle, useRef } from "react";
import { StyleSheet, type StyleProp, type ViewStyle } from "react-native";

export const canDraw = true;
export type PromoBrowserHandle = { post: (text: string) => void };

export function PromoBrowser({ url, onMessage, ref, style, label }: { url: string; onMessage: (data: string) => void; ref?: Ref<PromoBrowserHandle>; style?: StyleProp<ViewStyle>; label?: string }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const listener = useRef(onMessage);
  listener.current = onMessage;
  useImperativeHandle(ref, () => ({ post: (text: string) => frame.current?.contentWindow?.postMessage(text, "*") }), []);
  useEffect(() => {
    const receive = (event: MessageEvent) => {
      if (event.source === frame.current?.contentWindow && typeof event.data === "string") listener.current(event.data);
    };
    window.addEventListener("message", receive);
    return () => window.removeEventListener("message", receive);
  }, []);
  const flat = (StyleSheet.flatten(style) ?? {}) as Record<string, unknown>;
  return createElement("iframe", { ref: frame, src: url, title: label ?? "Poster", style: { border: 0, background: "transparent", display: "block", ...flat } });
}
