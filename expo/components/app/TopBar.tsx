import { router } from "expo-router";
import type { ReactNode } from "react";
import { Pressable, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Icon } from "@/components/app/Icon";
import { Text } from "@/components/ui/Text";
import { useThemeColors } from "@/lib/theme";
import { cn } from "@/lib/utils";

/**
 * The top row of a pushed screen, as in the approved model: the back chevron, then what the screen puts beside it.
 * It stays in place while the content scrolls under it. `flush` lets round buttons on the right reach the same
 * 10 pt from the edge as the chevron on the left.
 */
export function TopBar({ backLabel = "Înapoi", flush, children }: { backLabel?: string; flush?: boolean; children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const colors = useThemeColors();
  return (
    <View className={cn("flex-row items-center gap-[4px] bg-background pl-[10px]", flush ? "pr-[10px]" : "pr-[20px]")} style={{ paddingTop: insets.top + 10 }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={backLabel}
        onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))}
        className="h-[44px] w-[44px] items-center justify-center rounded-full active:opacity-60"
      >
        <Icon name="left" size={22} color={colors.foreground} weight={2.2} />
      </Pressable>
      {children}
    </View>
  );
}

/** The screen's name beside the chevron. */
export function TopBarTitle({ children }: { children: string }) {
  return (
    <Text accessibilityRole="header" className="flex-1 font-mx text-[22px] leading-[28px] tracking-[-0.44px] text-foreground" numberOfLines={1}>
      {children}
    </Text>
  );
}
