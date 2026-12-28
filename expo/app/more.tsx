import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Icon } from "@/components/app/Icon";
import { TopBar, TopBarTitle } from "@/components/app/TopBar";
import { Text } from "@/components/ui/Text";
import { readable } from "@/lib/layout";
import { adminRowShown } from "@/lib/admin";
import type { AiOverview } from "@/lib/ai";
import { moreRowShown } from "@/lib/media";
import { MORE_GROUPS, MORE_TITLE, moreBadge, type MoreRow } from "@/lib/more";
import { isSampleData } from "@/lib/sample-data";
import { useStore } from "@/lib/store";
import { useThemeColors } from "@/lib/theme";

/** Everything the app can do beyond the bottom bar, grouped as the site's menu groups it. */
export default function MoreScreen() {
  const insets = useSafeAreaInsets();
  const { inbox, fetchAiOverview, profile } = useStore();
  // „Agenți” and „Setări agenție” are listed only for the agency's administrator, as in the site's menu; the made-up records show every row.
  const isAdmin = profile?.isAdmin === true || isSampleData();
  // Studio AI and Floor Planner leave the list when the CRM says the agency has them switched off, as in the site's menu.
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
  const badge = (row: MoreRow) => (row.badge === "whatsapp" ? moreBadge(inbox.whatsappConnected ? inbox.whatsapp : 0) : row.badge === "notifications" ? moreBadge(inbox.notifications) : null);

  return (
    <View className="flex-1 bg-background">
      <TopBar>
        <TopBarTitle>{MORE_TITLE}</TopBarTitle>
      </TopBar>
      <ScrollView contentInsetAdjustmentBehavior="never" contentContainerStyle={[readable, { paddingHorizontal: 20, paddingTop: 12, paddingBottom: insets.bottom + 24, gap: 12 }]}>
        {MORE_GROUPS.map((group, g) => (
          <View key={group.title ?? `group-${g}`} className="gap-[8px]">
            {group.title ? (
              <Text accessibilityRole="header" className="mt-[6px] font-mb text-[13px] leading-[18px] text-muted-foreground">
                {group.title}
              </Text>
            ) : null}
            <View className="overflow-hidden rounded-[20px] bg-card pl-[14px] pr-[12px]">
              {group.rows.filter((row) => moreRowShown(row.key, overview) && adminRowShown(row.key, isAdmin)).map((row, i) => (
                <View key={row.key}>
                  {i > 0 ? <View className="ml-[48px] h-[1px] bg-border" /> : null}
                  <Row row={row} badge={badge(row)} />
                </View>
              ))}
            </View>
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

/** What the CRM last said about the AI functions, kept while the app is open so the rows do not blink. */
let lastOverview: AiOverview | null = null;

/** One function of the app: a round icon, its name, one line on what it holds, an unread count and a chevron. */
function Row({ row, badge }: { row: MoreRow; badge: string | null }) {
  const colors = useThemeColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${row.label}. ${row.detail}${badge ? `. ${badge} necitite` : ""}`}
      onPress={() => router.push(row.params ? { pathname: row.pathname, params: row.params } : row.pathname)}
      className="min-h-[60px] flex-row items-center gap-[12px] py-[8px] active:opacity-70"
    >
      <View className="h-[36px] w-[36px] items-center justify-center rounded-full bg-secondary">
        <Icon name={row.icon} size={18} color={colors.foreground} weight={1.9} />
      </View>
      <View className="min-w-0 flex-1">
        <Text className="font-mb text-[16px] leading-[22px] text-foreground" numberOfLines={1}>
          {row.label}
        </Text>
        <Text className="font-m text-[13px] leading-[18px] text-muted-foreground" numberOfLines={1}>
          {row.detail}
        </Text>
      </View>
      {badge ? (
        <View className="min-h-[22px] min-w-[22px] items-center justify-center rounded-full bg-brass px-[6px]">
          <Text className="font-mb text-[12px] leading-[16px] text-[#0e1e2b]">{badge}</Text>
        </View>
      ) : null}
      <Icon name="right" size={16} color={colors.mutedForeground} weight={2} />
    </Pressable>
  );
}
