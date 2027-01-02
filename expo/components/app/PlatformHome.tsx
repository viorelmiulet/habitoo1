import { router, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { ScrollView, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { FigureCell, GridCell, HomeTop } from "@/components/app/HomeParts";
import { rememberPlatformLinks, useOpenPlatformLink } from "@/components/app/PlatformParts";
import { Text } from "@/components/ui/Text";
import { GRID_GAP, GRID_ROW_GAP, gridCellWidth, gridColumns } from "@/lib/home-grid";
import { mayMove } from "@/lib/icon-motion";
import { badgeText } from "@/lib/inbox";
import { readable, READABLE_WIDTH } from "@/lib/layout";
import { useReduceMotion } from "@/lib/motion";
import { PLATFORM_GROUPS, PLATFORM_HELLO, PLATFORM_NAME, type PlatformHome as Home, type PlatformTarget, platformFigures } from "@/lib/platform";
import { useStore } from "@/lib/store";

// The model's page: 18 pt at the sides, 54 pt down to the greeting.
const SIDE = 18;
const TOP = 54;

/** What the CRM last answered, kept while the app is open so the figures do not fall back to „–” at every return. */
let lastHome: Home | null = null;
/** The icons enter once per app launch. */
let entered = false;

/**
 * Acasă for the platform administrator, as the approved model draws the „Administrator platformă” account:
 * „Administrare / Platforma Habitoo”, three figures, then the tools in the groups of the site's SuperAdmin menu.
 */
export function PlatformHome() {
  const store = useStore();
  const insets = useSafeAreaInsets();
  const reduceMotion = useReduceMotion();
  const openLink = useOpenPlatformLink();
  const { fetchPlatformHome } = store;
  const [home, setHome] = useState<Home | null>(lastHome);

  useFocusEffect(
    useCallback(() => {
      let live = true;
      fetchPlatformHome()
        .then((answer) => {
          lastHome = answer;
          rememberPlatformLinks(answer.links);
          if (live) setHome(answer);
        })
        // A failed read leaves „–” (or the last figures): never a made-up zero, and the functions stay usable.
        .catch(() => undefined);
      return () => {
        live = false;
      };
    }, [fetchPlatformHome]),
  );

  const go = (target: PlatformTarget) => ("screen" in target ? router.push(target.screen) : openLink(target.link));
  const profileName = store.profile?.name?.trim() || null;
  const unread = badgeText(store.inbox.notifications);
  const figures = platformFigures(home);
  const { width: windowWidth, fontScale } = useWindowDimensions();
  const gridWidth = Math.min(windowWidth, READABLE_WIDTH) - SIDE * 2;
  const cell = gridCellWidth(gridWidth, gridColumns(gridWidth, fontScale));
  const [enters] = useState(() => mayMove(reduceMotion, !entered));
  useEffect(() => {
    entered = true;
  }, []);
  let order = 0;

  return (
    <View className="flex-1 bg-background">
      <ScrollView contentContainerStyle={[readable, { paddingTop: Math.max(TOP, insets.top + 10), paddingHorizontal: SIDE, paddingBottom: 24 }]}>
        <HomeTop title={PLATFORM_HELLO} subtitle={PLATFORM_NAME} unread={unread} name={profileName} onBell={() => router.push("/notifications")} onAccount={() => router.push("/account")} />

        <View className="mb-[18px] flex-row rounded-[22px] bg-card px-[16px] py-[14px]">
          {figures.map((figure, i) => (
            <FigureCell key={figure.key} value={figure.value} label={figure.label} said={figure.said} divided={i > 0} link={"link" in figure.target} onPress={() => go(figure.target)} />
          ))}
        </View>

        {PLATFORM_GROUPS.map((group, g) => (
          <View key={group.title}>
            <Text accessibilityRole="header" className={g === 0 ? "mb-[10px] font-mx text-[15px] leading-[22.5px] text-foreground" : "mb-[10px] mt-[18px] font-mx text-[15px] leading-[22.5px] text-foreground"}>
              {group.title}
            </Text>
            <View className="flex-row flex-wrap" style={{ columnGap: GRID_GAP, rowGap: GRID_ROW_GAP }}>
              {group.items.map((item) => (
                <GridCell key={item.key} iconKey={item.key} label={item.label} name={item.name} width={cell} enter={enters ? order++ : null} link={"link" in item.target} onPress={() => go(item.target)} />
              ))}
            </View>
          </View>
        ))}
      </ScrollView>
    </View>
  );
}
