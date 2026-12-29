import { router } from "expo-router";
import type { BottomTabBarProps } from "expo-router/js-tabs";
import { useEffect, useState } from "react";
import { Keyboard, Platform, Pressable, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import Svg, { Circle, Path, Rect } from "react-native-svg";

import { Text } from "@/components/ui/Text";
import { whole } from "@/lib/home";
import { badgeText } from "@/lib/inbox";
import { useStore } from "@/lib/store";
import { PLATFORM_BAR, PLATFORM_PLUS } from "@/lib/platform";
import { tabAction, TABS } from "@/lib/tabs";
import { useChrome, useThemeColors } from "@/lib/theme";
import { useToastClearance } from "@/lib/toast-clearance";
import { useWorkspace } from "@/lib/use-workspace";

import { useOpenPlatformLink } from "./PlatformParts";

// The bar as the approved model draws it: 82 pt tall on a phone without a home indicator, 9 pt above the icons.
const BAR = 60;

/** How far the bar's ground runs under the row: the home indicator sits in it, 22 pt at the least, as in the model. */
function barFoot(bottomInset: number): number {
  return Math.max(bottomInset - 12, 22);
}

// The model's own line drawings for the bar: a 24-unit grid, 2-unit lines, round caps and joins.
type TabName = (typeof TABS)[number]["name"];
function TabGlyph({ name, color }: { name: TabName | "plus" | "tickets"; color: string }) {
  const line = { stroke: color, strokeWidth: 2, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, fill: "none" };
  const size = name === "plus" ? 26 : 25;
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      {name === "index" ? <Path d="m3 11 9-8 9 8v10h-6v-6H9v6H3z" {...line} /> : null}
      {name === "properties" ? <Path d="M4 21V4h9v17M13 9h7v12M2 21h20M7 8h3M7 12h3M7 16h3" {...line} /> : null}
      {name === "leads" ? (
        <>
          <Circle cx={9} cy={8} r={4} {...line} />
          <Path d="M2 21a7 7 0 0 1 14 0M16 4a4 4 0 0 1 0 8M18 15a7 7 0 0 1 4 6" {...line} />
        </>
      ) : null}
      {name === "clients" ? (
        <>
          <Rect x={2} y={4} width={20} height={16} rx={3} {...line} />
          <Circle cx={8} cy={11} r={2} {...line} />
          <Path d="M5 16a3 3 0 0 1 6 0M14 10h5M14 14h4" {...line} />
        </>
      ) : null}
      {name === "tickets" ? <Path d="M4 4h16v13H9l-5 4z" {...line} /> : null}
      {name === "plus" ? <Path d="M12 4v16M4 12h16" {...line} /> : null}
    </Svg>
  );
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
 * The app's bottom bar, the same on iPhone, Android and Quick view, as in the approved model: two tabs, the round „+”
 * of „Adăugare rapidă” in the middle, two tabs. The selected tab takes the accent; „Lead-uri” carries the count of new leads.
 */
export function TabBar(props: BottomTabBarProps) {
  // The platform administrator has the model's other bar; the role comes from the CRM (lib/workspace.ts).
  return useWorkspace() === "platform" ? <PlatformTabBar {...props} /> : <AgencyTabBar {...props} />;
}

/**
 * The administrator's bar, as in the model: Acasă, Agenții, the round „+”, Tichete, Utilizatori. Until those three have
 * screens on the phone they open the site's page in the browser, and say so to a screen reader.
 */
function PlatformTabBar({ state, emitter, navigateToTab }: BottomTabBarProps) {
  const colors = useThemeColors();
  const chrome = useChrome();
  const insets = useSafeAreaInsets();
  const foot = barFoot(insets.bottom);
  const keyboardUp = useKeyboardUp();
  const openLink = useOpenPlatformLink();
  useToastClearance(keyboardUp ? 0 : BAR + foot - insets.bottom);
  if (keyboardUp) return null;
  const home = state.routes.find((r) => r.name === "index");
  const onHome = Boolean(home) && state.routes[state.index]?.key === home?.key;
  const glyph = { home: "index", agencies: "properties", tickets: "tickets", users: "leads" } as const;

  const item = (spec: (typeof PLATFORM_BAR)[number]) => {
    const link = spec.link;
    const selected = link === null && onHome;
    const tint = selected ? colors.primary : chrome.quiet;
    return (
      <Pressable
        key={spec.key}
        accessibilityRole={link ? "link" : "tab"}
        accessibilityState={link ? undefined : { selected }}
        aria-selected={link ? undefined : selected}
        accessibilityLabel={link ? `${spec.title}, se deschide în browser` : spec.title}
        onPress={() => {
          if (link) return openLink(link);
          if (!home) return;
          const event = emitter.emit({ type: "tabPress", target: home.key, canPreventDefault: true });
          if (!selected && !event.defaultPrevented) navigateToTab(home.key);
        }}
        className="min-h-[48px] flex-1 items-center gap-[3px] active:opacity-70"
      >
        <TabGlyph name={glyph[spec.key]} color={tint} />
        <Text numberOfLines={1} className="font-mb text-[11px] leading-[16.5px]" style={{ color: tint }}>
          {spec.title}
        </Text>
      </Pressable>
    );
  };

  return (
    <View accessibilityRole="tablist" className="flex-row items-start border-t px-[6px] pt-[9px]" style={{ height: BAR + foot, backgroundColor: colors.card, borderColor: chrome.line }}>
      {PLATFORM_BAR.slice(0, 2).map(item)}
      <View className="flex-1 items-center">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={PLATFORM_PLUS.title}
          onPress={() => router.push(PLATFORM_PLUS.screen)}
          className="mt-[-4px] h-[52px] w-[52px] items-center justify-center rounded-full active:opacity-80"
          style={{ backgroundColor: chrome.accent }}
        >
          <TabGlyph name="plus" color={chrome.onAccent} />
        </Pressable>
      </View>
      {PLATFORM_BAR.slice(2).map(item)}
    </View>
  );
}

function AgencyTabBar({ state, descriptors, emitter, navigateToTab }: BottomTabBarProps) {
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

  const tab = (name: TabName) => {
    const route = state.routes.find((r) => r.name === name);
    const spec = TABS.find((t) => t.name === name);
    if (!route || !spec) return <View key={name} className="flex-1" />;
    const focused = state.routes[state.index]?.key === route.key;
    const { options } = descriptors[route.key];
    const tint = focused ? colors.primary : chrome.quiet;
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
        className="min-h-[48px] flex-1 items-center gap-[3px] active:opacity-70"
      >
        <View>
          <TabGlyph name={name} color={tint} />
          {badge ? (
            <View className="absolute right-[-12px] top-[-4px] h-[16px] min-w-[20px] items-center justify-center rounded-full bg-destructive px-[2px]">
              <Text className="font-mx text-[11px] leading-[16px] text-destructive-foreground">{badge}</Text>
            </View>
          ) : null}
        </View>
        <Text numberOfLines={1} className="font-mb text-[11px] leading-[16.5px]" style={{ color: tint }}>
          {spec.title}
        </Text>
      </Pressable>
    );
  };

  return (
    <View
      accessibilityRole="tablist"
      className="flex-row items-start border-t px-[6px] pt-[9px]"
      style={{ height: BAR + foot, backgroundColor: colors.card, borderColor: chrome.line }}
    >
      {tab("index")}
      {tab("properties")}
      <View className="flex-1 items-center">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={tabAction.title}
          onPress={() => router.push(tabAction.href)}
          className="mt-[-4px] h-[52px] w-[52px] items-center justify-center rounded-full active:opacity-80"
          style={{ backgroundColor: chrome.accent }}
        >
          <TabGlyph name="plus" color={chrome.onAccent} />
        </Pressable>
      </View>
      {tab("leads")}
      {tab("clients")}
    </View>
  );
}
