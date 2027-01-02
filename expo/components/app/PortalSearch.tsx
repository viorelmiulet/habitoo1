import { Pressable, TextInput, View } from "react-native";

import { Icon } from "@/components/app/Icon";
import { Text } from "@/components/ui/Text";
import { PORTAL_SEARCH_CLEAR, PORTAL_SEARCH_EMPTY, PORTAL_SEARCH_LABEL, PORTAL_SEARCH_SHOW_ALL } from "@/lib/portal-search";
import { useChrome, useThemeColors } from "@/lib/theme";

/** MA1: „Caută un portal” above a list of portals. It only hides rows; the ticks stay as they are. */
export function PortalSearchField({ value, onChange }: { value: string; onChange: (next: string) => void }) {
  const colors = useThemeColors();
  const chrome = useChrome();
  return (
    <View accessibilityRole="search" className="min-h-[48px] flex-row items-center rounded-[14px] border border-border bg-card">
      <View pointerEvents="none" className="pl-[14px]">
        <Icon name="search" size={20} color={colors.mutedForeground} weight={2} />
      </View>
      <TextInput
        accessibilityLabel={PORTAL_SEARCH_LABEL}
        placeholder={PORTAL_SEARCH_LABEL}
        placeholderTextColor={chrome.placeholder}
        value={value}
        onChangeText={onChange}
        autoCorrect={false}
        autoCapitalize="none"
        returnKeyType="search"
        className="min-h-[48px] flex-1 px-[10px] font-m text-[16px] text-foreground"
      />
      {value ? (
        <Pressable accessibilityRole="button" accessibilityLabel={PORTAL_SEARCH_CLEAR} className="min-h-[48px] min-w-[48px] items-center justify-center active:opacity-60" onPress={() => onChange("")}>
          <Icon name="x" size={18} color={colors.mutedForeground} weight={2} />
        </Pressable>
      ) : null}
    </View>
  );
}

/** A search that found nothing: the site's words and the button that empties the search. */
export function PortalSearchEmpty({ onReset }: { onReset: () => void }) {
  return (
    <View accessibilityLiveRegion="polite" className="items-center gap-[12px] px-[20px] py-[28px]">
      <Text className="text-center font-ms text-[16px] leading-[22px] text-foreground">{PORTAL_SEARCH_EMPTY}</Text>
      <Pressable accessibilityRole="button" className="min-h-[48px] min-w-[48px] items-center justify-center rounded-[14px] border border-border bg-card px-[18px] active:opacity-70" onPress={onReset}>
        <Text className="font-mb text-[15px] leading-[21px] text-foreground">{PORTAL_SEARCH_SHOW_ALL}</Text>
      </Pressable>
    </View>
  );
}
