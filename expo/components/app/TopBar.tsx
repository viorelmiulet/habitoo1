import { router } from "expo-router";
import { createContext, type ReactNode, useContext } from "react";
import { Pressable, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { HabiTile } from "@/components/app/Habi";
import { HeaderIcon } from "@/components/app/HomeIcon";
import { Icon, type IconName } from "@/components/app/Icon";
import { Text } from "@/components/ui/Text";
import { HOME_ICON_OF } from "@/lib/home-icons";
import { useChrome, useThemeColors } from "@/lib/theme";
import { cn } from "@/lib/utils";

// Inside a function's header the title stands on its own row, beside the icon, so `TopBarTitle` only keeps its place;
// in the restrained header it is the title itself, small, beside „Înapoi”.
const FunctionHeader = createContext<"full" | "compact" | null>(null);

const goBack = () => (router.canGoBack() ? router.back() : router.replace("/"));

/**
 * The top row of a pushed screen, as in the approved model: the back chevron, then what the screen puts beside it.
 * It stays in place while the content scrolls under it. `flush` lets round buttons on the right reach the same
 * 10 pt from the edge as the chevron on the left.
 *
 * A screen opened from Acasă names its function (`icon`, a key of lib/home-grid.ts) and its `title`: the header is then
 * the model's opened screen, „‹ Înapoi” above the function's tile with the title beside it, and the tile plays its motion.
 * `trailing` stands at the right of that title. `compact` restrains the header to one row, for a screen whose keyboard is up.
 */
export function TopBar({ backLabel = "Înapoi", flush, icon, title, trailing, compact, children }: { backLabel?: string; flush?: boolean; icon?: string; title?: string; trailing?: ReactNode; compact?: boolean; children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const colors = useThemeColors();
  const chrome = useChrome();
  const art = icon ? HOME_ICON_OF[icon] : undefined;
  if (art && title) {
    return (
      <FunctionHeader.Provider value={compact ? "compact" : "full"}>
        <View className={cn("bg-background px-[18px]", compact ? "pb-[6px]" : "pb-[20px]")} style={{ paddingTop: Math.max(58, insets.top + 4) }}>
          <View className="min-h-[44px] flex-row items-center gap-[4px]">
            <Pressable accessibilityRole="button" accessibilityLabel={backLabel} onPress={goBack} className="min-h-[44px] min-w-[44px] justify-center pr-[8px] active:opacity-60">
              <Text className="font-mx text-[16px] leading-[24px]" style={{ color: chrome.back }}>
                ‹ Înapoi
              </Text>
            </Pressable>
            {children}
          </View>
          {compact ? null : (
            <View className="mt-[10px] flex-row items-center gap-[14px]">
              {icon === "habi" ? <HabiTile /> : <HeaderIcon id={art} />}
              <Text accessibilityRole="header" className="flex-1 font-mx tracking-[-0.55px] text-[22px] leading-[25.3px] text-foreground">
                {title}
              </Text>
              {trailing}
            </View>
          )}
        </View>
      </FunctionHeader.Provider>
    );
  }
  return (
    <View className={cn("flex-row items-center gap-[4px] bg-background pl-[10px]", flush ? "pr-[10px]" : "pr-[20px]")} style={{ paddingTop: insets.top + 10 }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={backLabel}
        onPress={goBack}
        className="h-[44px] w-[44px] items-center justify-center rounded-full active:opacity-60"
      >
        <Icon name="left" size={22} color={colors.foreground} weight={2.2} />
      </Pressable>
      {children}
    </View>
  );
}

/** The screen's name beside the chevron; in a function's header, the room between „Înapoi” and the screen's buttons. */
export function TopBarTitle({ children }: { children: string }) {
  const inFunctionHeader = useContext(FunctionHeader);
  if (inFunctionHeader === "full") return <View className="flex-1" />;
  if (inFunctionHeader === "compact") {
    return (
      <Text accessibilityRole="header" className="flex-1 font-mx text-[16px] leading-[22px] text-foreground" numberOfLines={1}>
        {children}
      </Text>
    );
  }
  return (
    <Text accessibilityRole="header" className="flex-1 font-mx tracking-[-0.55px] text-[22px] leading-[28px] text-foreground" numberOfLines={1}>
      {children}
    </Text>
  );
}

/** A round 44 pt button of a header, with one of the app's line icons; `gold` is the screen's main action. */
export function TopBarButton({ icon, label, onPress, gold }: { icon: IconName; label: string; onPress: () => void; gold?: boolean }) {
  const colors = useThemeColors();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} className={cn("h-[44px] w-[44px] items-center justify-center rounded-full active:opacity-70", gold ? "bg-primary" : "bg-secondary")}>
      <Icon name={icon} size={20} color={gold ? colors.primaryForeground : colors.foreground} weight={2.2} />
    </Pressable>
  );
}
