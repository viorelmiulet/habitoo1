import { router, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { Pressable, ScrollView, useWindowDimensions, View } from "react-native";
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withTiming } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { HomeIcon, useIconClock } from "@/components/app/HomeIcon";
import { Icon } from "@/components/app/Icon";
import { useNow } from "@/components/native";
import { TabActionFab } from "@/components/tab-action";
import { Text } from "@/components/ui/Text";
import type { AiOverview } from "@/lib/ai";
import { hello, type HomeFigure, homeFigures } from "@/lib/home";
import { GRID_GAP, GRID_LEAD, GRID_ROW_GAP, type GridItem, gridCellWidth, gridColumns, homeGrid } from "@/lib/home-grid";
import { HOME_ICON_OF } from "@/lib/home-icons";
import { EASE, ENTER, enterDelay, mayMove, PRESS_MS, PRESS_SCALE } from "@/lib/icon-motion";
import { badgeText } from "@/lib/inbox";
import { readable, READABLE_WIDTH } from "@/lib/layout";
import { useReduceMotion } from "@/lib/motion";
import { isSampleData } from "@/lib/sample-data";
import { initials } from "@/lib/schedule";
import { useStore } from "@/lib/store";
import { tabAction } from "@/lib/tabs";
import { useChrome, useThemeColors } from "@/lib/theme";
import { todayParts } from "@/lib/today";

const TABULAR = { fontVariant: ["tabular-nums" as const] };
// The model's page: 18 pt at the sides, 54 pt down to the greeting on a phone whose status bar is no taller than that.
const SIDE = 18;
const TOP = 54;

/** What the CRM last said about the AI functions, kept while the app is open so the grid does not blink. */
let lastOverview: AiOverview | null = null;
/** Whether the icons have made their entrance since the app was opened: once, not at every return to Acasă. */
let entered = false;

/** Acasă, as the approved model draws it: the greeting, three figures, and every function of the app as an icon. */
export default function HomeScreen() {
  const store = useStore();
  const colors = useThemeColors();
  const chrome = useChrome();
  const insets = useSafeAreaInsets();
  const now = useNow("minute");
  const reduceMotion = useReduceMotion();

  const profileName = store.profile?.name?.trim() || null;
  const agencyName = store.profile?.agencyName?.trim() || null;
  // The bell counts what the Notificări screen lists as unread.
  const unread = badgeText(store.inbox.notifications);
  const figures = homeFigures({ state: store.state, countsReady: store.inboxReady, newLeads: store.inbox.newLeads, toSign: store.inbox.toSign, viewingsToday: todayParts(store.viewings, now).count });

  // The grid: everything beyond the bottom bar. „Agenți” and „Setări agenție” only for the agency's administrator (the
  // made-up records show them); Studio AI and Floor Planner leave it when the CRM says the agency has them switched off.
  const { fetchAiOverview } = store;
  const [overview, setOverview] = useState<AiOverview | null>(lastOverview);
  useFocusEffect(
    useCallback(() => {
      let live = true;
      fetchAiOverview()
        .then((answer) => {
          lastOverview = answer;
          if (live) setOverview(answer);
        })
        .catch(() => undefined);
      return () => {
        live = false;
      };
    }, [fetchAiOverview]),
  );
  const groups = homeGrid({ isAdmin: store.profile?.isAdmin === true || isSampleData(), ai: overview });
  // Four on a row; fewer when the phone's text size is set so large that a name would no longer fit under its icon.
  const { width: windowWidth, fontScale } = useWindowDimensions();
  const gridWidth = Math.min(windowWidth, READABLE_WIDTH) - SIDE * 2;
  const cell = gridCellWidth(gridWidth, gridColumns(gridWidth, fontScale));

  // The entrance is decided once, at this screen's first frame of the app's life.
  const [enters] = useState(() => mayMove(reduceMotion, !entered));
  useEffect(() => {
    entered = true;
  }, []);
  let order = 0;

  return (
    <View className="flex-1 bg-background">
      <ScrollView contentContainerStyle={[readable, { paddingTop: Math.max(TOP, insets.top + 10), paddingHorizontal: SIDE, paddingBottom: 24 }]}>
        <View className="mb-[16px] flex-row items-center gap-[10px]">
          <View className="min-w-0 flex-1">
            <Text accessibilityRole="header" className="font-mx text-[22px] leading-[25.3px] text-foreground">
              {hello(profileName)}
            </Text>
            {agencyName ? (
              <Text className="font-ms text-[13px] leading-[15px]" style={{ color: chrome.quiet }}>
                {agencyName}
              </Text>
            ) : null}
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={unread ? `Notificări, ${unread} necitite` : "Notificări"}
            onPress={() => router.push("/notifications")}
            hitSlop={1}
            className="h-[42px] w-[42px] items-center justify-center rounded-full bg-card active:opacity-70"
          >
            <Icon name="bell" size={21} color={colors.foreground} />
            {unread ? (
              <View className="absolute right-[-3px] top-[-3px] h-[20px] min-w-[24px] items-center justify-center rounded-full border-2 border-background bg-destructive px-[2px]">
                <Text className="font-mx text-[11px] leading-[16px] text-destructive-foreground">{unread}</Text>
              </View>
            ) : null}
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Cont"
            onPress={() => router.push("/account")}
            hitSlop={1}
            className="h-[42px] w-[42px] items-center justify-center rounded-full active:opacity-70"
            style={{ backgroundColor: chrome.accent }}
          >
            {profileName ? (
              <Text className="font-mx text-[14px] leading-[18px]" style={{ color: chrome.onAccent }}>
                {initials(profileName)}
              </Text>
            ) : (
              <Icon name="user" size={21} color={chrome.onAccent} />
            )}
          </Pressable>
        </View>

        <View className="mb-[18px] flex-row rounded-[22px] bg-card px-[16px] py-[14px]">
          {figures.map((figure, i) => (
            <FigureCell key={figure.key} figure={figure} divided={i > 0} />
          ))}
        </View>

        {/* Shown whatever happens to the day's data: the functions do not depend on it. */}
        <View className="flex-row">
          <GridCell item={GRID_LEAD} width={cell} enter={enters ? order++ : null} />
        </View>
        {groups.map((group) => (
          <View key={group.title}>
            <Text accessibilityRole="header" className="mb-[10px] mt-[18px] font-mx text-[15px] leading-[22.5px] text-foreground">
              {group.title}
            </Text>
            <View className="flex-row flex-wrap" style={{ columnGap: GRID_GAP, rowGap: GRID_ROW_GAP }}>
              {group.items.map((item) => (
                <GridCell key={item.key} item={item} width={cell} enter={enters ? order++ : null} />
              ))}
            </View>
          </View>
        ))}
      </ScrollView>
      <TabActionFab action={tabAction} />
    </View>
  );
}

/** One of the three figures: the number, the words under it, and the screen it opens. */
function FigureCell({ figure, divided }: { figure: HomeFigure; divided: boolean }) {
  const chrome = useChrome();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={figure.said}
      onPress={() => router.push(figure.pathname)}
      className="min-h-[44px] flex-1 items-center active:opacity-70"
      style={divided ? { borderLeftWidth: 1, borderLeftColor: chrome.line } : undefined}
    >
      <Text className="font-mx text-[24px] leading-[31.19px] text-foreground" style={TABULAR}>
        {figure.value}
      </Text>
      <Text className="text-center font-m text-[13px] leading-[16.89px]" style={{ color: chrome.quiet }}>
        {figure.label}
      </Text>
    </Pressable>
  );
}

/**
 * One function of the app: its tile and its short name under it, on as many lines as its words need. The whole cell
 * opens it at once; the tile shrinks under the finger and its drawing moves while the screen opens. `enter` is its
 * place in the entrance, or null when the icons are already there.
 */
function GridCell({ item, width, enter }: { item: GridItem; width: number; enter: number | null }) {
  const { clock, play } = useIconClock();
  const pressed = useSharedValue(1);
  const arrived = useSharedValue(enter === null ? 1 : 0);
  useEffect(() => {
    if (enter === null) return;
    arrived.value = withDelay(enterDelay(enter), withTiming(1, { duration: ENTER.duration, easing: Easing.bezier(ENTER.curve[0], ENTER.curve[1], ENTER.curve[2], ENTER.curve[3]) }));
  }, [arrived, enter]);
  const entrance = useAnimatedStyle(() => ({
    opacity: Math.min(1, Math.max(0, arrived.value)),
    transform: [{ translateY: (1 - arrived.value) * ENTER.rise }, { scale: ENTER.scale + (1 - ENTER.scale) * arrived.value }],
  }));
  const press = useAnimatedStyle(() => ({ transform: [{ scale: pressed.value }] }));
  const squeeze = (to: number) => {
    pressed.value = withTiming(to, { duration: PRESS_MS, easing: Easing.bezier(EASE[0], EASE[1], EASE[2], EASE[3]) });
  };
  const art = HOME_ICON_OF[item.key];
  return (
    <Animated.View style={[{ width }, entrance]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={item.name}
        onPressIn={() => squeeze(PRESS_SCALE)}
        onPressOut={() => squeeze(1)}
        onPress={() => {
          // The screen opens at once; the drawing moves while it does.
          play();
          router.push(item.params ? { pathname: item.pathname, params: item.params } : item.pathname);
        }}
        className="min-h-[44px] items-center gap-[7px]"
      >
        <Animated.View style={press}>{art ? <HomeIcon id={art} clock={clock} /> : null}</Animated.View>
        <Text className="self-stretch text-center font-mb text-[12px] leading-[14.39px] text-foreground">{item.label}</Text>
      </Pressable>
    </Animated.View>
  );
}
