import { router, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { ScrollView, type ScrollViewInstance, useWindowDimensions, View, type ViewInstance } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { FigureCell, GridCell, HomeTop } from "@/components/app/HomeParts";
import { PlatformHome } from "@/components/app/PlatformHome";
import { useNow } from "@/components/native";
import { TabActionFab } from "@/components/tab-action";
import { Text } from "@/components/ui/Text";
import type { AiOverview } from "@/lib/ai";
import { TOUR_SCROLL_ROOM } from "@/lib/habi-tour";
import { setTourScroll, useTourOpen } from "@/lib/habi-tour-store";
import { hello, homeFigures } from "@/lib/home";
import { GRID_GAP, GRID_ROW_GAP, type GridItem, gridCellWidth, gridColumns, homeGrid } from "@/lib/home-grid";
import { mayMove } from "@/lib/icon-motion";
import { badgeText } from "@/lib/inbox";
import { readable, READABLE_WIDTH } from "@/lib/layout";
import { useReduceMotion } from "@/lib/motion";
import { isSampleData } from "@/lib/sample-data";
import { useAccountId, useStore } from "@/lib/store";
import { noteAssistant, useHabiRoom } from "@/lib/habi-bubble-store";
import { cn } from "@/lib/utils";
import { tabAction } from "@/lib/tabs";
import { useWorkspace } from "@/lib/use-workspace";
import { todayParts } from "@/lib/today";

// The model's page: 18 pt at the sides, 54 pt down to the greeting on a phone whose status bar is no taller than that.
const SIDE = 18;
const TOP = 54;

/** What the CRM last said about the AI functions, kept while the app is open so the grid does not blink. */
let lastOverview: AiOverview | null = null;
/** Whether the icons have made their entrance since the app was opened: once, not at every return to Acasă. */
let entered = false;

/** Acasă, as the approved model draws it: the greeting, three figures, and every function of the app as an icon. */
export default function HomeScreen() {
  // The role comes from the CRM; until it answers, the root layout keeps its loading screen in front (RoleGate).
  return useWorkspace() === "platform" ? <PlatformHome /> : <AgencyHome />;
}

function AgencyHome() {
  const store = useStore();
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
  const account = useAccountId();
  // The last row of icons can be brought above Habi's bubble.
  const habiRoom = useHabiRoom();
  const [overview, setOverview] = useState<AiOverview | null>(lastOverview);
  useFocusEffect(
    useCallback(() => {
      let live = true;
      fetchAiOverview()
        .then((answer) => {
          lastOverview = answer;
          // The bubble follows the agency's switch at each return to Acasă.
          noteAssistant(account, answer.assistantEnabled);
          if (live) setOverview(answer);
        })
        .catch(() => undefined);
      return () => {
        live = false;
      };
    }, [fetchAiOverview, account]),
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

  // „Turul cu Habi” brings each icon into view: it needs this area's frame, how far it is scrolled and a way to
  // scroll it, and room under the grid for the last icons. When the tour ends the screen goes back to its top.
  const touring = useTourOpen();
  const frame = useRef<ViewInstance>(null);
  const scroller = useRef<ScrollViewInstance>(null);
  const scrolled = useRef(0);
  useEffect(() => {
    setTourScroll({ frame: frame.current, offset: () => scrolled.current, scrollTo: (y, animated) => scroller.current?.scrollTo({ y, animated }) });
    return () => setTourScroll(null);
  }, []);
  const wasTouring = useRef(false);
  useEffect(() => {
    if (wasTouring.current && !touring) scroller.current?.scrollTo({ y: 0, animated: false });
    wasTouring.current = touring;
  }, [touring]);

  return (
    <View ref={frame} className="flex-1 bg-background">
      <ScrollView
        ref={scroller}
        scrollEventThrottle={16}
        onScroll={(event) => {
          scrolled.current = event.nativeEvent.contentOffset.y;
        }}
        contentContainerStyle={[readable, { paddingTop: Math.max(TOP, insets.top + 10), paddingHorizontal: SIDE, paddingBottom: touring ? TOUR_SCROLL_ROOM : 24 + habiRoom }]}
      >
        <HomeTop title={hello(profileName)} subtitle={agencyName} unread={unread} name={profileName} onBell={() => router.push("/notifications")} onAccount={() => router.push("/account")} />

        <View className="mb-[18px] flex-row rounded-[22px] bg-card px-[16px] py-[14px]">
          {figures.map((figure, i) => (
            <FigureCell key={figure.key} value={figure.value} label={figure.label} said={figure.said} divided={i > 0} onPress={() => router.push(figure.pathname)} />
          ))}
        </View>

        {/* Shown whatever happens to the day's data: the functions do not depend on it. */}
        {groups.map((group, i) => (
          <View key={group.title}>
            {/* The first section stands right under the figures: they already leave 18 pt. */}
            <Text accessibilityRole="header" className={cn("mb-[10px] font-mx text-[15px] leading-[22.5px] text-foreground", i > 0 && "mt-[18px]")}>
              {group.title}
            </Text>
            <View className="flex-row flex-wrap" style={{ columnGap: GRID_GAP, rowGap: GRID_ROW_GAP }}>
              {group.items.map((item) => (
                <AgencyCell key={item.key} item={item} width={cell} enter={enters ? order++ : null} />
              ))}
            </View>
          </View>
        ))}
      </ScrollView>
      <TabActionFab action={tabAction} />
    </View>
  );
}

/** A function of the agency's grid: it opens its screen. */
function AgencyCell({ item, width, enter }: { item: GridItem; width: number; enter: number | null }) {
  return <GridCell tour iconKey={item.key} label={item.label} name={item.name} width={width} enter={enter} onPress={() => router.push(item.params ? { pathname: item.pathname, params: item.params } : item.pathname)} />;
}
