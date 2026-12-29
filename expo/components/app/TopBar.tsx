import { router } from "expo-router";
import { createContext, type ReactNode, useContext } from "react";
import { Pressable, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { HeaderIcon } from "@/components/app/HomeIcon";
import { Icon } from "@/components/app/Icon";
import { Text } from "@/components/ui/Text";
import { HOME_ICON_OF } from "@/lib/home-icons";
import { useChrome, useThemeColors } from "@/lib/theme";
import { cn } from "@/lib/utils";

// Inside a function's header the title stands on its own row, beside the icon, so `TopBarTitle` only keeps its place.
const FunctionHeader = createContext(false);

const goBack = () => (router.canGoBack() ? router.back() : router.replace("/"));

/**
 * The top row of a pushed screen, as in the approved model: the back chevron, then what the screen puts beside it.
 * It stays in place while the content scrolls under it. `flush` lets round buttons on the right reach the same
 * 10 pt from the edge as the chevron on the left.
 *
 * A screen opened from Acasă names its function (`icon`, a key of lib/home-grid.ts) and its `title`: the header is then
 * the model's opened screen, „‹ Înapoi” above the function's tile with the title beside it, and the tile plays its motion.
 */
export function TopBar({ backLabel = "Înapoi", flush, icon, title, children }: { backLabel?: string; flush?: boolean; icon?: string; title?: string; children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const colors = useThemeColors();
  const chrome = useChrome();
  const art = icon ? HOME_ICON_OF[icon] : undefined;
  if (art && title) {
    return (
      <FunctionHeader.Provider value={true}>
        <View className="bg-background px-[18px] pb-[20px]" style={{ paddingTop: Math.max(58, insets.top + 4) }}>
          <View className="min-h-[44px] flex-row items-center gap-[4px]">
            <Pressable accessibilityRole="button" accessibilityLabel={backLabel} onPress={goBack} className="min-h-[44px] min-w-[44px] justify-center pr-[8px] active:opacity-60">
              <Text className="font-mx text-[16px] leading-[24px]" style={{ color: chrome.back }}>
                ‹ Înapoi
              </Text>
            </Pressable>
            {children}
          </View>
          <View className="mt-[10px] flex-row items-center gap-[14px]">
            <HeaderIcon id={art} />
            <Text accessibilityRole="header" className="flex-1 font-mx text-[22px] leading-[25.3px] text-foreground">
              {title}
            </Text>
          </View>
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
  if (inFunctionHeader) return <View className="flex-1" />;
  return (
    <Text accessibilityRole="header" className="flex-1 font-mx text-[22px] leading-[28px] tracking-[-0.44px] text-foreground" numberOfLines={1}>
      {children}
    </Text>
  );
}

/**
 * The title of a function's screen that keeps the phone's own header (Habi, Calendar): its tile, small, beside the
 * name. Passed as the screen's `headerTitle`.
 */
export function FunctionTitle({ icon, title }: { icon: string; title: string }) {
  const art = HOME_ICON_OF[icon];
  return (
    <View className="flex-row items-center gap-[10px]">
      {art ? <HeaderIcon id={art} size={30} /> : null}
      <Text accessibilityRole="header" className="font-mb text-[17px] leading-[22px] text-foreground" numberOfLines={1}>
        {title}
      </Text>
    </View>
  );
}
