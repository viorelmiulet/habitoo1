import { router } from "expo-router";
import { Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Icon } from "@/components/app/Icon";
import { TopBar, TopBarTitle } from "@/components/app/TopBar";
import { Text } from "@/components/ui/Text";
import { readable } from "@/lib/layout";
import { MORE_GROUPS, MORE_TITLE, moreBadge, type MoreRow } from "@/lib/more";
import { useStore } from "@/lib/store";
import { useThemeColors } from "@/lib/theme";

/** Everything the app can do beyond the bottom bar, grouped as the site's menu groups it. */
export default function MoreScreen() {
  const insets = useSafeAreaInsets();
  const { inbox } = useStore();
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
              {group.rows.map((row, i) => (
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
