import { type ReactNode, useEffect, useRef, useState } from "react";
import { type StyleProp, View, type ViewStyle } from "react-native";
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withTiming } from "react-native-reanimated";

import { EASE, mayMove, ROW_RISE, rowDelay } from "@/lib/icon-motion";
import { useReduceMotion } from "@/lib/motion";

/** Decides, for one screen, which rows rise: those of its first load, never the ones that arrive later. */
export interface RiseGate {
  claim: () => boolean;
}

// Rows that mount within this long of the first one belong to the first load.
const FIRST_LOAD_MS = 400;

/**
 * `const rise = useRise()` once in a screen, then `<Rise by={rise} index={i}>` around each row or card of its list.
 * The rows of the first load rise one after another, as in the approved model; rows added by scrolling, loading more
 * or refreshing do not, and nothing moves under „Reducere mișcare”.
 */
export function useRise(): RiseGate {
  const reduceMotion = useReduceMotion();
  const state = useRef<{ started: number | null; reduceMotion: boolean }>({ started: null, reduceMotion });
  state.current.reduceMotion = reduceMotion;
  const [gate] = useState<RiseGate>(() => ({
    claim: () => {
      const now = Date.now();
      const first = state.current.started === null || now - state.current.started < FIRST_LOAD_MS;
      if (!mayMove(state.current.reduceMotion, first)) return false;
      if (state.current.started === null) state.current.started = now;
      return true;
    },
  }));
  return gate;
}

function Rising({ index, style, children }: { index: number; style?: StyleProp<ViewStyle>; children: ReactNode }) {
  const shown = useSharedValue(0);
  useEffect(() => {
    shown.value = withDelay(rowDelay(index), withTiming(1, { duration: ROW_RISE.duration, easing: Easing.bezier(EASE[0], EASE[1], EASE[2], EASE[3]) }));
  }, [index, shown]);
  const motion = useAnimatedStyle(() => ({ opacity: shown.value, transform: [{ translateY: (1 - shown.value) * ROW_RISE.rise }] }));
  return <Animated.View style={[style, motion]}>{children}</Animated.View>;
}

/** One row or card of a list. Whether it rises is decided once, when it first appears. */
export function Rise({ by, index, style, children }: { by: RiseGate; index: number; style?: StyleProp<ViewStyle>; children: ReactNode }) {
  const [moves] = useState(() => by.claim());
  return moves ? (
    <Rising index={index} style={style}>
      {children}
    </Rising>
  ) : (
    <View style={style}>{children}</View>
  );
}
