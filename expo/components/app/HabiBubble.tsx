import { router, usePathname } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Keyboard, Platform, Pressable, useWindowDimensions, View } from "react-native";
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { MyHabi } from "@/components/app/Habi";
import { BUBBLE_TOUR, bubbleAssistantOn, bubbleBottom, bubbleOpens, bubbleShown, bubbleSize } from "@/lib/habi-bubble";
import { followBubbleAccount, noteAssistant, setBubbleShown, useBubbleStore } from "@/lib/habi-bubble-store";
import { HABI_TEXT } from "@/lib/habi-texts";
import { tourRef, useTour, useTourTarget } from "@/lib/habi-tour-store";
import { EASE_OUT } from "@/lib/icon-motion";
import { useReduceMotion } from "@/lib/motion";
import { isSampleData } from "@/lib/sample-data";
import { useAccountId, useStore } from "@/lib/store";
import { useClaimedToastClearance } from "@/lib/toast-clearance";
import { useHabiNamed } from "@/lib/use-habi-name";
import { useWorkspace } from "@/lib/use-workspace";

/** Habi greets once after the app is opened, not on every screen (the site's rule). */
let greeted = false;

/** The keyboard is up, on iPhone and Android; Quick view has none. */
function useKeyboardUp(): boolean {
  const [up, setUp] = useState(false);
  useEffect(() => {
    if (Platform.OS === "web") return;
    const ios = Platform.OS === "ios";
    const shown = Keyboard.addListener(ios ? "keyboardWillShow" : "keyboardDidShow", () => setUp(true));
    const hidden = Keyboard.addListener(ios ? "keyboardWillHide" : "keyboardDidHide", () => setUp(false));
    return () => {
      shown.remove();
      hidden.remove();
    };
  }, []);
  return up;
}

/**
 * HM2 — Habi in the corner, as on the site (AiAgentBubble): the account's own Habi, whole, at the bottom right of the
 * agency's screens, above the bottom bar, the home indicator and whatever a screen has fixed at its bottom. A tap
 * opens the conversation, with the property, lead or contact on screen. It is mounted once, in the root layout, under
 * the tour, „Alege-ți asistentul” and the short messages; a window opened over a screen covers it.
 */
export function HabiBubble({ signedIn }: { signedIn: boolean }) {
  const store = useStore();
  const pathname = usePathname();
  const workspace = useWorkspace();
  const insets = useSafeAreaInsets();
  const { width: windowWidth } = useWindowDimensions();
  const clearance = useClaimedToastClearance();
  const keyboardUp = useKeyboardUp();
  const reduceMotion = useReduceMotion();
  const named = useHabiNamed();
  const tour = useTour();
  const tourTarget = useTourTarget();
  const known = useBubbleStore();

  const profile = store.profile;
  const accountId = useAccountId();
  const account = signedIn ? accountId : null;
  const agency = Boolean(account) && workspace === "agency";
  const { fetchAiOverview } = store;
  useEffect(() => followBubbleAccount(account), [account]);
  // Asked once per account; Acasă tells the store again at each return. A failed request leaves the last answer.
  useEffect(() => {
    if (!account || !agency) return;
    let live = true;
    fetchAiOverview()
      .then((answer) => (live ? noteAssistant(account, answer.assistantEnabled) : undefined))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [account, agency, fetchAiOverview]);

  const mine = known.account === account;
  const assistantOn = bubbleAssistantOn({ answered: mine && known.answered, enabled: known.enabled, remembered: mine ? known.remembered : null });
  const tourKey = `${BUBBLE_TOUR.place}:${BUBBLE_TOUR.target}`;
  const shown = bubbleShown({
    signedIn: Boolean(account),
    workspace,
    roleKnown: Boolean(profile) || isSampleData(),
    assistantOn,
    pathname,
    keyboardUp,
    touring: tour.open,
    tourAtBubble: tour.open && tour.view === "step" && tourTarget === tourKey,
  });
  useEffect(() => {
    setBubbleShown(shown);
    return () => setBubbleShown(false);
  }, [shown]);

  const [wave] = useState(() => !greeted);
  const [waved, setWaved] = useState(false);
  useEffect(() => {
    if (shown) greeted = true;
  }, [shown]);
  // The greeting is the one of the first screen; once another screen is opened Habi only blinks and floats.
  useEffect(() => {
    if (greeted && pathname !== "/") setWaved(true);
  }, [pathname]);

  const size = bubbleSize(windowWidth);
  const rest = bubbleBottom({ inset: insets.bottom, clearance });
  // It rises above a row of buttons and comes back down with the screen, as on the site; with „Reducere mișcare” it is simply there.
  const bottom = useSharedValue(rest);
  // It appears in its place: only a bubble already on screen for a moment glides to a new one.
  const since = useRef<number | null>(null);
  useEffect(() => {
    since.current = shown ? Date.now() : null;
  }, [shown]);
  useEffect(() => {
    const glides = !reduceMotion && since.current !== null && Date.now() - since.current > 400;
    bottom.value = glides ? withTiming(rest, { duration: 200, easing: Easing.bezier(EASE_OUT[0], EASE_OUT[1], EASE_OUT[2], EASE_OUT[3]) }) : rest;
  }, [rest, reduceMotion, bottom]);
  const pressed = useSharedValue(1);
  const place = useAnimatedStyle(() => ({ bottom: bottom.value, transform: [{ scale: pressed.value }] }));
  const squeeze = (to: number) => {
    pressed.value = reduceMotion ? 1 : withTiming(to, { duration: 200 });
  };

  if (!agency || !assistantOn) return null;
  return (
    <>
      {/* The bubble's place at rest: what „Turul cu Habi” points at, also while the bubble itself is hidden. */}
      <View ref={tourRef(BUBBLE_TOUR.place, BUBBLE_TOUR.target)} pointerEvents="none" collapsable={false} style={{ position: "absolute", right: size.right, bottom: rest, width: size.width, height: size.height }} />
      {shown ? (
        <Animated.View
          testID="habi-bubble"
          pointerEvents="box-none"
          style={[{ position: "absolute", right: size.right, width: size.width, height: size.height }, place]}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={named(HABI_TEXT.ask)}
            onPressIn={() => squeeze(0.95)}
            onPressOut={() => squeeze(1)}
            onPress={() => router.push({ pathname: "/habi", params: bubbleOpens(pathname) })}
            style={{ width: size.width, height: size.height }}
          >
            <MyHabi full state={wave && !waved ? "hi" : "idle"} width={size.width} />
          </Pressable>
        </Animated.View>
      ) : null}
    </>
  );
}
