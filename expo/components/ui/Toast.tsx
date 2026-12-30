import { usePathname } from "expo-router";
import { SymbolView } from "expo-symbols";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { AccessibilityInfo, AppState, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { GestureDetector, GestureHandlerRootView, usePanGesture } from "react-native-gesture-handler";
import Animated, {
  cancelAnimation,
  Easing,
  ReduceMotion,
  useAnimatedKeyboard,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { FullWindowOverlay } from "react-native-screens";
import { scheduleOnRN, scheduleOnUI } from "react-native-worklets";

import { tick } from "@/lib/haptics";
import { project, rubberband, tempo, useReduceMotion } from "@/lib/motion";
import { symbolProps } from "@/lib/symbols";
import { brand, chrome, font, hairline, palette, space, useAppColorScheme } from "@/lib/theme";
import {
  claimToastHost,
  readToasts,
  subscribeToastHosts,
  subscribeToasts,
  toast,
  TOAST_CLOSE,
  TOAST_GAP,
  TOAST_MIN_HOLD_MS,
  TOAST_WINDOW_WAIT_MS,
  toastBottom,
  toastColors,
  toastGone,
  toastSpoken,
  topToastHost,
  type ToastItem,
} from "@/lib/toast";
import { useClaimedToastClearance, useToastClearance } from "@/lib/toast-clearance";

export { useToastClearance } from "@/lib/toast-clearance";
export type { ToastAction, ToastKind, ToastOptions } from "@/lib/toast";

const ENTER = { dampingRatio: 1, duration: tempo.card };

/**
 * The short messages of the whole app (SA3): `show({ message })` for a confirmation, with an optional way back, and
 * `error(message)` for something that failed. One shows at a time and later ones wait their turn.
 */
export function useToast() {
  return toast;
}

/**
 * Put first inside whatever is fixed at the bottom of a screen (a row of buttons, a message field): it measures that
 * bar and messages stand above it, never over it.
 */
export function ToastLift() {
  const insets = useSafeAreaInsets();
  const [height, setHeight] = useState(0);
  useToastClearance(Math.max(0, height - insets.bottom));
  return <View pointerEvents="none" style={StyleSheet.absoluteFill} onLayout={(e) => setHeight(Math.round(e.nativeEvent.layout.height))} />;
}

/**
 * Mounted last in the root layout, and last inside every window opened over the app (`Modal`): the one mounted last
 * draws. Messages stand above whatever called `useToastClearance` or holds a `ToastLift`. Inside a window, whose
 * own buttons sit at the bottom, pass `edge="top"`: the message stands under the status bar instead; pass `open` as
 * the window's own, because a window that is closing stays mounted while it fades and must hand the message back.
 */
export function ToastHost({ edge = "bottom", open = true }: { edge?: "bottom" | "top"; open?: boolean }) {
  const self = useRef({}).current;
  useEffect(() => (open ? claimToastHost(self) : undefined), [self, open]);
  const top = useSyncExternalStore(subscribeToastHosts, topToastHost, topToastHost);
  const { item, waiting, leaving } = useSyncExternalStore(subscribeToasts, readToasts, readToasts);
  const clearance = useClaimedToastClearance();
  // Opening another screen is the user's next action: an error that was on screen leaves.
  const path = usePathname();
  const seen = useRef(path);
  useEffect(() => {
    if (seen.current === path) return;
    seen.current = path;
    toast.acted();
  }, [path]);
  // A window often closes in the very step that raises the message: it waits a moment before drawing, so the
  // message appears once, where it will stay.
  const [ready, setReady] = useState<number | null>(null);
  const waits = edge === "top";
  const id = item?.id ?? null;
  useEffect(() => {
    if (!waits || id === null) return;
    const wait = setTimeout(() => setReady(id), TOAST_WINDOW_WAIT_MS);
    return () => clearTimeout(wait);
  }, [waits, id]);
  if (top !== self || !item || (waits && ready !== item.id)) return null;
  const view = <ToastView item={item} superseded={waiting > 0} leaving={leaving} clearance={clearance} top={edge === "top"} />;
  if (Platform.OS === "ios") {
    // A fresh overlay per message joins the window above whatever sheet is presented now; a lasting one stays under it.
    return (
      <FullWindowOverlay key={item.id} unstable_accessibilityContainerViewIsModal={false}>
        {/* The overlay is its own native window, outside the root layout's gesture root. */}
        <GestureHandlerRootView pointerEvents="box-none" style={StyleSheet.absoluteFill}>
          {view}
        </GestureHandlerRootView>
      </FullWindowOverlay>
    );
  }
  return (
    <View key={item.id} pointerEvents="box-none" style={StyleSheet.absoluteFill}>
      {view}
    </View>
  );
}

type ToastViewProps = { item: ToastItem; superseded: boolean; leaving: boolean; clearance: number; top: boolean };

function ToastView({ item, superseded, leaving, clearance, top }: ToastViewProps) {
  const c = toastColors(useAppColorScheme(), palette, brand, chrome);
  const insets = useSafeAreaInsets();
  const reduceMotion = useReduceMotion();
  const keyboard = useAnimatedKeyboard();
  const [height, setHeight] = useState(0);
  const shownAt = useRef(Date.now());
  const error = item.kind === "error";
  // The keyboard's height is added while it moves; the rest of the distance is fixed.
  const bottom = top ? insets.top + TOAST_GAP : toastBottom({ inset: insets.bottom, clearance, keyboard: 0, gap: TOAST_GAP });
  // Leaves the way it came: down past the bottom edge, or up past the top one.
  const side = top ? -1 : 1;
  // Read when the message leaves: neither is known on the render that schedules the countdown.
  const tall = useSharedValue(0);
  const lift = useSharedValue(bottom);
  useEffect(() => {
    lift.value = bottom;
  }, [bottom, lift]);
  /** 0 = stays until closed. */
  const D = item.duration ?? 0;

  const y = useSharedValue(reduceMotion ? 0 : 1000);
  const fade = useSharedValue(reduceMotion ? 0 : 1);
  const progress = useSharedValue(1);
  const touching = useSharedValue(false);
  const away = useSharedValue(false);
  const reader = useSharedValue(false);
  const gone = useSharedValue(false);

  const finish = () => toastGone(item.id);

  const leave = (velocity: number) => {
    "worklet";
    if (gone.value) return;
    gone.value = true;
    cancelAnimation(progress);
    if (reduceMotion) {
      fade.value = withTiming(0, { duration: 150, reduceMotion: ReduceMotion.Never }, () => scheduleOnRN(finish));
      return;
    }
    // Just past the bottom edge, so all of the exit travel is seen.
    const offscreen = side * (tall.value + lift.value + 12);
    y.value =
      velocity * side > 0
        ? withSpring(offscreen, { dampingRatio: 1, duration: 300, velocity }, () => scheduleOnRN(finish))
        : withTiming(offscreen, { duration: 280, easing: Easing.in(Easing.cubic) }, () => scheduleOnRN(finish));
  };

  // Reanimated ends animations at once under Reduce Motion by default, which would end the countdown and the message.
  const run = () => {
    "worklet";
    cancelAnimation(progress);
    if (D <= 0 || gone.value || touching.value || away.value || reader.value) return;
    progress.value = withTiming(
      0,
      { duration: progress.value * D, easing: Easing.linear, reduceMotion: ReduceMotion.Never },
      (finished) => {
        if (finished) leave(0);
      },
    );
  };

  useEffect(() => {
    const spoken = toastSpoken(item);
    // Queued behind what VoiceOver is saying; the web reads the live region below instead.
    if (Platform.OS === "ios") AccessibilityInfo.announceForAccessibilityWithOptions(spoken, { queue: true });
    else if (Platform.OS !== "web") AccessibilityInfo.announceForAccessibility(spoken);
    if (reduceMotion) fade.value = withTiming(1, { duration: 150, reduceMotion: ReduceMotion.Never });
    scheduleOnUI(run);
    const appState = AppState.addEventListener("change", (state) => {
      away.value = state !== "active";
      scheduleOnUI(run);
    });
    // With a screen reader on, a message with a button waits to be closed: reaching the button takes longer than reading.
    // react-native-web always reports a screen reader, which would hold every such message on screen for good.
    if (!item.action || Platform.OS === "web") return () => appState.remove();
    const applyReader = (on: boolean) => {
      reader.value = on;
      scheduleOnUI(run);
    };
    AccessibilityInfo.isScreenReaderEnabled().then(applyReader);
    const screenReader = AccessibilityInfo.addEventListener("screenReaderChanged", applyReader);
    return () => {
      appState.remove();
      screenReader.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (leaving) scheduleOnUI(leave, 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [leaving]);

  // The next message is the user's next action: this one makes room, after it has had a moment to be seen.
  useEffect(() => {
    if (!superseded) return;
    const wait = setTimeout(() => scheduleOnUI(leave, 0), Math.max(0, TOAST_MIN_HOLD_MS - (Date.now() - shownAt.current)));
    return () => clearTimeout(wait);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [superseded]);

  const pan = usePanGesture({
    activeOffsetY: [-6, 6],
    onBegin: () => {
      "worklet";
      if (gone.value) return;
      touching.value = true;
      cancelAnimation(progress);
    },
    onUpdate: (e) => {
      "worklet";
      if (gone.value) return;
      y.value = e.translationY * side > 0 ? e.translationY : rubberband(e.translationY, 120);
    },
    onDeactivate: (e) => {
      "worklet";
      if (gone.value) return;
      if ((y.value + project(e.velocityY)) * side > height * 0.6) leave(e.velocityY);
      else y.value = withSpring(0, { ...ENTER, velocity: e.velocityY });
    },
    onFinalize: () => {
      "worklet";
      touching.value = false;
      run();
    },
  });

  const motion = useAnimatedStyle(() => ({
    opacity: fade.value,
    transform: [{ translateY: y.value - (top ? 0 : Math.max(0, keyboard.height.value)) }],
  }));

  const act = () => {
    if (gone.value || !item.action) return;
    tick();
    item.action.onPress();
    scheduleOnUI(leave, 0);
  };
  const close = () => scheduleOnUI(leave, 0);

  return (
    <View pointerEvents="box-none" style={[styles.stage, top && styles.fromTop]}>
      <GestureDetector gesture={pan}>
        <Animated.View
          testID="toast"
          onLayout={(e) => {
            const h = e.nativeEvent.layout.height;
            // Rises once its height is known, from just below the edge.
            if (height === 0 && !reduceMotion) {
              y.value = side * (h + bottom + 12);
              y.value = withSpring(0, ENTER);
            }
            tall.value = h;
            setHeight(h);
          }}
          style={[styles.slot, top ? { marginTop: bottom } : { marginBottom: bottom }, motion]}
          accessibilityActions={[{ name: "escape", label: TOAST_CLOSE }]}
          onAccessibilityAction={(e) => (e.nativeEvent.actionName === "escape" ? close() : undefined)}
        >
          <View style={[styles.plate, { backgroundColor: c.surface, borderColor: c.line }]}>
            {error ? <SymbolView {...symbolProps("exclamationmark.triangle")} size={20} tintColor={c.danger} style={styles.mark} /> : null}
            {/* No line limit and no fixed height: the whole text shows, at any text size. */}
            <Text
              role={error ? "alert" : "status"}
              accessibilityLiveRegion={error ? "assertive" : "polite"}
              accessibilityLabel={toastSpoken({ ...item, action: undefined })}
              style={[styles.message, { color: c.text }]}
            >
              {item.message}
            </Text>
            {item.action ? (
              <Pressable accessibilityRole="button" onPress={act} hitSlop={6} style={styles.action}>
                <Text style={[styles.actionLabel, { color: c.accent }]}>{item.action.label}</Text>
              </Pressable>
            ) : null}
            {error ? (
              <Pressable accessibilityRole="button" accessibilityLabel={TOAST_CLOSE} onPress={close} style={styles.close}>
                <SymbolView {...symbolProps("xmark")} size={18} tintColor={c.text} style={styles.closeMark} />
              </Pressable>
            ) : null}
          </View>
        </Animated.View>
      </GestureDetector>
    </View>
  );
}

const styles = StyleSheet.create({
  stage: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, justifyContent: "flex-end", paddingHorizontal: space.inset },
  fromTop: { justifyContent: "flex-start" },
  // Capped and centred, so the message stays a message on tablets and in landscape.
  slot: { width: "100%", maxWidth: 560, alignSelf: "center" },
  plate: {
    minHeight: 52,
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    columnGap: space.item,
    borderRadius: 16,
    borderWidth: hairline,
    paddingLeft: space.inset,
    paddingRight: space.stack,
    paddingVertical: space.stack,
    boxShadow: "0 10px 28px rgba(0, 0, 0, 0.32)",
  },
  mark: { width: 22, height: 22 },
  // Grows to the text; on a narrow plate or with large text the button drops under it instead of squeezing it.
  message: { flexGrow: 1, flexShrink: 1, flexBasis: 150, paddingVertical: 6, fontSize: 15, lineHeight: 21, fontFamily: font.ui },
  action: { minHeight: 44, minWidth: 44, alignItems: "center", justifyContent: "center", paddingHorizontal: space.stack, marginLeft: "auto" },
  actionLabel: { fontSize: 15, lineHeight: 21, fontFamily: font.title },
  close: { width: 44, height: 44, alignItems: "center", justifyContent: "center", marginLeft: "auto" },
  closeMark: { width: 20, height: 20 },
});
