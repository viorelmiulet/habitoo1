import { useEffect } from "react";
import { Pressable, View } from "react-native";
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withTiming } from "react-native-reanimated";

import { HabiTile } from "@/components/app/Habi";
import { HomeIcon, useIconClock } from "@/components/app/HomeIcon";
import { Icon } from "@/components/app/Icon";
import { Text } from "@/components/ui/Text";
import { tourRef } from "@/lib/habi-tour-store";
import { HOME_ICON_OF } from "@/lib/home-icons";
import { EASE, ENTER, enterDelay, PRESS_MS, PRESS_SCALE } from "@/lib/icon-motion";
import { initials } from "@/lib/schedule";
import { useChrome, useThemeColors } from "@/lib/theme";
import { useHabiNamed } from "@/lib/use-habi-name";

const TABULAR = { fontVariant: ["tabular-nums" as const] };

/** The top of Acasă, as the approved model draws it: two lines of greeting, the bell with its count, the account circle. */
export function HomeTop({ title, subtitle, unread, name, onBell, onAccount }: { title: string; subtitle: string | null; unread: string | null; name: string | null; onBell: () => void; onAccount: () => void }) {
  const colors = useThemeColors();
  const chrome = useChrome();
  return (
    <View className="mb-[16px] flex-row items-center gap-[10px]">
      <View className="min-w-0 flex-1">
        <Text accessibilityRole="header" className="font-mx tracking-[-0.63px] text-[25px] leading-[29px] text-foreground">
          {title}
        </Text>
        {subtitle ? (
          <Text className="font-ms text-[13px] leading-[15px]" style={{ color: chrome.quiet }}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={unread ? `Notificări, ${unread} necitite` : "Notificări"}
        onPress={onBell}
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
        onPress={onAccount}
        hitSlop={1}
        className="h-[42px] w-[42px] items-center justify-center rounded-full active:opacity-70"
        style={{ backgroundColor: chrome.accent }}
      >
        {name ? (
          <Text className="font-mx text-[14px] leading-[18px]" style={{ color: chrome.onAccent }}>
            {initials(name)}
          </Text>
        ) : (
          <Icon name="user" size={21} color={chrome.onAccent} />
        )}
      </Pressable>
    </View>
  );
}

/** One of the three figures: the number, the words under it, and what it opens. */
export function FigureCell({ value, label, said, divided, link, onPress }: { value: string; label: string; said: string; divided: boolean; link?: boolean; onPress: () => void }) {
  const chrome = useChrome();
  return (
    <Pressable
      accessibilityRole={link ? "link" : "button"}
      accessibilityLabel={said}
      onPress={onPress}
      className="min-h-[44px] flex-1 items-center active:opacity-70"
      style={divided ? { borderLeftWidth: 1, borderLeftColor: chrome.line } : undefined}
    >
      <Text className="font-mx tracking-[-0.68px] text-[27px] leading-[35px] text-foreground" style={TABULAR}>
        {value}
      </Text>
      <Text className="text-center font-m dark:font-ms text-[13px] leading-[16.89px]" style={{ color: chrome.quiet }}>
        {label}
      </Text>
    </Pressable>
  );
}

/**
 * One function of the app: its tile and its short name under it, on as many lines as its words need. The whole cell
 * opens it at once; the tile shrinks under the finger and its drawing moves while the screen opens. `enter` is its
 * place in the entrance, or null when the icons are already there. `link` says it opens a page in the browser.
 */
export function GridCell({ iconKey, label, name, width, enter, link, tour, onPress }: { iconKey: string; label: string; name: string; width: number; enter: number | null; link?: boolean; /** „Turul cu Habi” may point at it (the agency's grid). */ tour?: boolean; onPress: () => void }) {
  const { clock, play } = useIconClock();
  // The account's own name for its assistant, under its own Habi.
  const named = useHabiNamed();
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
  const art = HOME_ICON_OF[iconKey];
  return (
    <Animated.View style={[{ width }, entrance]}>
      <Pressable
        ref={tour ? tourRef("grid", iconKey) : undefined}
        accessibilityRole={link ? "link" : "button"}
        accessibilityLabel={iconKey === "habi" ? named(name) : name}
        onPressIn={() => squeeze(PRESS_SCALE)}
        onPressOut={() => squeeze(1)}
        onPress={() => {
          // The screen opens at once; the drawing moves while it does.
          play();
          onPress();
        }}
        className="min-h-[44px] items-center gap-[7px]"
      >
        {/* „Habi” shows the account's own Habi, in the same square as the other tiles. */}
        <Animated.View style={press}>{iconKey === "habi" ? <HabiTile /> : art ? <HomeIcon id={art} clock={clock} /> : null}</Animated.View>
        <Text className="self-stretch text-center font-mb text-[12px] leading-[14.39px] text-foreground">{iconKey === "habi" ? named(label) : label}</Text>
      </Pressable>
    </Animated.View>
  );
}
