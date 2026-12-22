import { router } from "expo-router";
import { SymbolView } from "expo-symbols";
import { Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Text } from "@/components/ui/Text";
import { QUICK_ADD, QUICK_ADD_CANCEL, type QuickAddOption } from "@/lib/quick-add";
import { symbolProps } from "@/lib/symbols";
import { space, useThemeColors } from "@/lib/theme";

/** The bottom "+": what to add, as on the site's „Adăugare rapidă”. Opens as a sheet at its content's height. */
export default function QuickAddScreen() {
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  // The form takes the sheet's place, so Back from it returns to the tab, not to this menu.
  const open = (option: QuickAddOption) => router.replace({ pathname: option.pathname, params: option.params ?? {} });
  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={{ paddingTop: space.stack, paddingBottom: insets.bottom + space.inset }}>
      {QUICK_ADD.map((option, index) => (
        <View key={option.label}>
          {index === 0 ? null : <View className="ml-[60px] h-hairline bg-border" />}
          <Pressable accessibilityRole="button" accessibilityLabel={option.label} onPress={() => open(option)} className="min-h-[52px] flex-row items-center gap-item px-margin py-stack active:bg-secondary">
            <View className="w-[28px] items-center">
              <SymbolView {...symbolProps(option.icon)} size={22} tintColor={colors.primary} />
            </View>
            <Text className="flex-1 font-ms">{option.label}</Text>
          </Pressable>
        </View>
      ))}
      <View className="mt-stack h-hairline bg-border" />
      <Pressable accessibilityRole="button" accessibilityLabel={QUICK_ADD_CANCEL} onPress={() => router.back()} className="min-h-[52px] flex-row items-center gap-item px-margin py-stack active:bg-secondary">
        <View className="w-[28px] items-center">
          <SymbolView {...symbolProps("xmark")} size={20} tintColor={colors.mutedForeground} />
        </View>
        <Text className="flex-1 font-ms text-muted-foreground">{QUICK_ADD_CANCEL}</Text>
      </Pressable>
    </ScrollView>
  );
}
