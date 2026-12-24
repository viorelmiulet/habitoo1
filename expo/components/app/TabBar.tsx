import { router } from "expo-router";
import type { BottomTabBarProps } from "expo-router/js-tabs";
import { useEffect, useState } from "react";
import { Keyboard, Platform, Pressable, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Icon } from "@/components/app/Icon";
import { Text } from "@/components/ui/Text";
import { whole } from "@/lib/home";
import { badgeText } from "@/lib/inbox";
import { useStore } from "@/lib/store";
import { tabAction, TABS } from "@/lib/tabs";
import { brand, useChrome, useThemeColors } from "@/lib/theme";
import { useToastClearance } from "@/lib/toast-clearance";

// The bar's own height above the phone's bottom edge: a 1 pt line, 6 pt of air and the 55 pt row of tabs.
const BAR = 62;

/** How far the bar's ground runs under the row: the home indicator sits in it, 22 pt on an iPhone. */
function barFoot(bottomInset: number): number {
  return Math.max(bottomInset - 12, 10);
}

/** Android resizes the window for the keyboard, which would lift the bar above it: the bar steps aside while the keyboard is up. */
function useKeyboardUp(): boolean {
  const [up, setUp] = useState(false);
  useEffect(() => {
    if (Platform.OS !== "android") return;
    const shown = Keyboard.addListener("keyboardDidShow", () => setUp(true));
    const hidden = Keyboard.addListener("keyboardDidHide", () => setUp(false));
    return () => {
      shown.remove();
      hidden.remove();
    };
  }, []);
  return up;
}

/**
 * The app's bottom bar, the same on iPhone, Android and Quick view: two tabs, the „+” of „Adăugare rapidă” in the
 * middle, two tabs. The selected tab stands on a soft pill; „Lead-uri” carries the count of new leads.
 */
export function TabBar({ state, descriptors, emitter, navigateToTab }: BottomTabBarProps) {
  const colors = useThemeColors();
  const chrome = useChrome();
  const store = useStore();
  const insets = useSafeAreaInsets();
  const foot = barFoot(insets.bottom);
  const keyboardUp = useKeyboardUp();
  // A toast counts from the bottom safe-area edge, and part of the bar's foot lies inside that margin.
  useToastClearance(keyboardUp ? 0 : BAR + foot - insets.bottom);
  const newLeads = badgeText(whole(store.inbox.newLeads));
  if (keyboardUp) return null;

  const tab = (name: (typeof TABS)[number]["name"]) => {
    const route = state.routes.find((r) => r.name === name);
    const spec = TABS.find((t) => t.name === name);
    if (!route || !spec) return <View key={name} className="flex-1" />;
    const focused = state.routes[state.index]?.key === route.key;
    const { options } = descriptors[route.key];
    const tint = focused ? colors.primary : colors.mutedForeground;
    const badge = name === "leads" ? newLeads : null;
    const onPress = () => {
      const event = emitter.emit({ type: "tabPress", target: route.key, canPreventDefault: true });
      if (!focused && !event.defaultPrevented) navigateToTab(route.key);
    };
    return (
      <Pressable
        key={name}
        accessibilityRole="tab"
        accessibilityState={{ selected: focused }}
        aria-selected={focused}
        accessibilityLabel={options.tabBarAccessibilityLabel ?? (badge ? `${spec.title}, ${badge} noi` : spec.title)}
        onPress={onPress}
        className="flex-1 items-center justify-center gap-[2px] active:opacity-70"
      >
        <View className="h-[30px] w-[52px] items-center justify-center rounded-full" style={focused ? { backgroundColor: chrome.tabPill } : undefined}>
          <Icon name={spec.icon} size={22} color={tint} weight={focused ? 2 : 1.8} />
          {badge ? (
            <View className="absolute right-[6px] top-[-2px] h-[16px] min-w-[20px] items-center justify-center rounded-full bg-destructive px-[2px]">
              <Text className="font-mx text-[11px] leading-[16px] text-destructive-foreground">{badge}</Text>
            </View>
          ) : null}
        </View>
        <Text numberOfLines={1} className={focused ? "font-mx text-[11.5px] leading-[16px]" : "font-ms text-[11.5px] leading-[16px]"} style={{ color: tint }}>
          {spec.title}
        </Text>
      </Pressable>
    );
  };

  return (
    <View
      accessibilityRole="tablist"
      className="flex-row items-center border-t border-border px-[8px] pt-[6px]"
      style={{ height: BAR + foot, paddingBottom: foot, backgroundColor: chrome.bar }}
    >
      {tab("index")}
      {tab("properties")}
      <View className="flex-1 items-center justify-center">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={tabAction.title}
          onPress={() => router.push(tabAction.href)}
          className="h-[54px] w-[54px] items-center justify-center rounded-full active:opacity-80"
          style={{
            backgroundColor: chrome.accent,
            shadowColor: brand.navy,
            shadowOpacity: 0.28,
            shadowRadius: 14,
            shadowOffset: { width: 0, height: 6 },
            elevation: 6,
          }}
        >
          <Icon name="plus" size={26} color={chrome.onAccent} weight={2.4} />
        </Pressable>
      </View>
      {tab("leads")}
      {tab("clients")}
    </View>
  );
}
