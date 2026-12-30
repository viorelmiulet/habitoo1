import { router } from "expo-router";
import { useRef } from "react";
import { Animated, PanResponder, Platform, Pressable, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Icon } from "@/components/app/Icon";
import { Text } from "@/components/ui/Text";
import { readable } from "@/lib/layout";
import { QUICK_ADD, QUICK_ADD_CANCEL, QUICK_ADD_HEADING, QUICK_ADD_TITLE, quickAddLabel, type QuickAddOption } from "@/lib/quick-add";
import { useAppColorScheme, useChrome, useThemeColors, useWaitingTones } from "@/lib/theme";

// In a browser a pull with the mouse would otherwise select the sheet's text.
const UNSELECTABLE = { userSelect: "none" } as object;

// Two tiles per row, in the order of `QUICK_ADD`.
const ROWS: QuickAddOption[][] = [];
for (let i = 0; i < QUICK_ADD.length; i += 2) ROWS.push(QUICK_ADD.slice(i, i + 2));

/**
 * The bottom "+": what to add, as on the site's „Adăugare rapidă”. A sheet drawn by the app over the dimmed screen,
 * the same on iPhone, Android and Quick view; a tap beside it, a pull downwards, „Renunță” or Back closes it.
 */
export default function QuickAddScreen() {
  const tones = useWaitingTones();
  const colors = useThemeColors();
  const chrome = useChrome();
  const dark = useAppColorScheme() === "dark";
  const insets = useSafeAreaInsets();
  const close = () => (router.canGoBack() ? router.back() : router.replace("/"));
  // The sheet follows a downward pull and closes past a short distance or a quick flick; otherwise it settles back.
  const pull = useRef(new Animated.Value(0)).current;
  const pulled = useRef(false);
  const settle = () => Animated.spring(pull, { toValue: 0, bounciness: 0, useNativeDriver: Platform.OS !== "web" }).start();
  const pan = useRef(
    PanResponder.create({
      // Only a clear downward pull takes the touch, so a tap on a tile still lands.
      onMoveShouldSetPanResponder: (_event, gesture) => gesture.dy > 6 && gesture.dy > Math.abs(gesture.dx),
      onPanResponderGrant: () => {
        pulled.current = true;
      },
      // Once it has started, the pull is not handed to anything else (in a browser, not even to a text selection).
      onPanResponderTerminationRequest: () => false,
      onPanResponderMove: (_event, gesture) => pull.setValue(Math.max(0, gesture.dy)),
      onPanResponderRelease: (_event, gesture) => {
        setTimeout(() => {
          pulled.current = false;
        }, 0);
        if (gesture.dy > 90 || gesture.vy > 0.8) close();
        else settle();
      },
      onPanResponderTerminate: () => {
        pulled.current = false;
        settle();
      },
    }),
  ).current;
  // The form takes the sheet's place, so Back from it returns to the tab, not to this menu.
  const open = (option: QuickAddOption) => {
    // A pull that ends over a tile is not a tap on it (in a browser, releasing the mouse there still counts as a click).
    if (pulled.current) return;
    router.replace({ pathname: option.pathname, params: option.params ?? {} });
  };
  return (
    <View className="flex-1 justify-end">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={QUICK_ADD_CANCEL}
        onPress={close}
        className="absolute bottom-0 left-0 right-0 top-0"
        style={{ backgroundColor: dark ? "rgba(0, 0, 0, 0.6)" : "rgba(14, 30, 43, 0.5)" }}
      />
      <Animated.View {...pan.panHandlers} style={[{ transform: [{ translateY: pull }] }, Platform.OS === "web" ? UNSELECTABLE : null]}>
        <View
          accessibilityViewIsModal
          accessibilityLabel={QUICK_ADD_TITLE}
          className="gap-[14px] rounded-t-[28px] bg-background px-[20px] pt-[10px]"
          style={[readable, { paddingBottom: Math.max(insets.bottom - 6, 16) }]}
        >
          <View className="h-[5px] w-[40px] self-center rounded-full" style={{ backgroundColor: chrome.grabber }} />
          <Text accessibilityRole="header" className="font-mx tracking-[-0.55px] text-[22px] leading-[28px] text-foreground">
            {QUICK_ADD_HEADING}
          </Text>
          <View className="gap-[10px]">
            {ROWS.map((row) => (
              <View key={row[0]!.label} className="flex-row gap-[10px]">
                {row.map((option) => {
                  const circle = option.tone === "plain" ? colors.secondary : tones[option.tone].circle;
                  const ink = option.tone === "plain" ? colors.foreground : tones[option.tone].icon;
                  return (
                    <Pressable
                      key={option.label}
                      accessibilityRole="button"
                      accessibilityLabel={quickAddLabel(option)}
                      onPress={() => open(option)}
                      className="min-h-[92px] flex-1 gap-[8px] rounded-[18px] bg-card px-[14px] py-[12px] active:opacity-70"
                    >
                      <View className="h-[40px] w-[40px] items-center justify-center rounded-full" style={{ backgroundColor: circle }}>
                        <Icon name={option.icon} size={20} color={ink} weight={1.9} />
                      </View>
                      <View>
                        <Text className="font-mb text-[16px] leading-[21px] text-foreground">{option.label}</Text>
                        <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">{option.hint}</Text>
                      </View>
                    </Pressable>
                  );
                })}
                {row.length === 1 ? <View className="flex-1" /> : null}
              </View>
            ))}
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel={QUICK_ADD_CANCEL} onPress={close} className="h-[48px] items-center justify-center rounded-[14px] bg-secondary active:opacity-70">
            <Text className="font-mb text-[15px] leading-[21px] text-foreground">{QUICK_ADD_CANCEL}</Text>
          </Pressable>
        </View>
      </Animated.View>
    </View>
  );
}
