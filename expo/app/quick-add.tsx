import { router } from "expo-router";
import { SymbolView } from "expo-symbols";
import { Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Text } from "@/components/ui/Text";
import { QUICK_ADD, QUICK_ADD_CANCEL, QUICK_ADD_HEADING, quickAddLabel, type QuickAddOption } from "@/lib/quick-add";
import { symbolProps } from "@/lib/symbols";
import { space, useWaitingTones } from "@/lib/theme";

// Two tiles per row, in the order of `QUICK_ADD`.
const ROWS: QuickAddOption[][] = [];
for (let i = 0; i < QUICK_ADD.length; i += 2) ROWS.push(QUICK_ADD.slice(i, i + 2));

/** The bottom "+": what to add, as on the site's „Adăugare rapidă”. Opens as a sheet at its content's height. */
export default function QuickAddScreen() {
  const tones = useWaitingTones();
  const insets = useSafeAreaInsets();
  // The form takes the sheet's place, so Back from it returns to the tab, not to this menu.
  const open = (option: QuickAddOption) => router.replace({ pathname: option.pathname, params: option.params ?? {} });
  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={{ paddingTop: space.stack, paddingHorizontal: space.margin, paddingBottom: insets.bottom + space.inset, gap: space.item }}
    >
      <Text accessibilityRole="header" className="font-mb text-[20px] leading-[26px]">
        {QUICK_ADD_HEADING}
      </Text>
      {ROWS.map((row) => (
        <View key={row[0]!.label} className="flex-row gap-item">
          {row.map((option) => {
            const tone = tones[option.tone];
            return (
              <Pressable
                key={option.label}
                accessibilityRole="button"
                accessibilityLabel={quickAddLabel(option)}
                onPress={() => open(option)}
                className="min-h-[88px] flex-1 gap-stack rounded-card bg-card p-item active:opacity-70"
              >
                <View className="h-[40px] w-[40px] items-center justify-center rounded-full" style={{ backgroundColor: tone.circle }}>
                  <SymbolView {...symbolProps(option.icon)} size={20} tintColor={tone.icon} />
                </View>
                <View>
                  <Text className="font-mb text-[15px] leading-[20px]">{option.label}</Text>
                  <Text variant="caption">{option.hint}</Text>
                </View>
              </Pressable>
            );
          })}
          {row.length === 1 ? <View className="flex-1" /> : null}
        </View>
      ))}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={QUICK_ADD_CANCEL}
        onPress={() => router.back()}
        className="mt-inline min-h-[48px] items-center justify-center rounded-control bg-secondary px-inset active:opacity-70"
      >
        <Text className="font-ms text-foreground">{QUICK_ADD_CANCEL}</Text>
      </Pressable>
    </ScrollView>
  );
}
