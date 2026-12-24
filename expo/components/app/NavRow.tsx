import { Pressable, View } from "react-native";

import { Icon } from "@/components/app/Icon";
import { Text } from "@/components/ui/Text";
import { useThemeColors } from "@/lib/theme";

/** A row that opens another screen: what it is, what it holds now, and a chevron. The model's settings row, without the icon. */
export function NavRow({ label, detail, onPress, first }: { label: string; detail?: string | null; onPress: () => void; first?: boolean }) {
  const colors = useThemeColors();
  return (
    <View>
      {first ? null : <View className="ml-[14px] h-[1px] bg-border" />}
      <Pressable accessibilityRole="button" accessibilityLabel={detail ? `${label}, ${detail}` : label} onPress={onPress} className="min-h-[56px] flex-row items-center gap-[12px] px-[14px] py-[8px] active:bg-secondary">
        <Text className="flex-1 font-mb text-[16px] leading-[22px] text-foreground">{label}</Text>
        {detail ? (
          <Text className="max-w-[55%] text-right font-ms text-[14px] leading-[19px] text-muted-foreground" numberOfLines={1}>
            {detail}
          </Text>
        ) : null}
        <Icon name="right" size={16} color={colors.mutedForeground} weight={2} />
      </Pressable>
    </View>
  );
}
