import { SymbolView } from "expo-symbols";
import { Pressable, View } from "react-native";

import { Text } from "@/components/ui/Text";
import { symbolProps } from "@/lib/symbols";
import { useThemeColors } from "@/lib/theme";

/** A row that opens another screen: what it is, what it holds now, and a chevron. */
export function NavRow({ label, detail, onPress, first }: { label: string; detail?: string | null; onPress: () => void; first?: boolean }) {
  const colors = useThemeColors();
  return (
    <View>
      {first ? null : <View className="ml-inset h-hairline bg-border" />}
      <Pressable accessibilityRole="button" accessibilityLabel={detail ? `${label}, ${detail}` : label} onPress={onPress} className="min-h-[52px] flex-row items-center gap-item px-inset py-stack active:bg-secondary">
        <Text className="flex-1 font-ms">{label}</Text>
        {detail ? (
          <Text variant="caption" className="max-w-[55%] text-right text-[15px] leading-[20px]" numberOfLines={1}>
            {detail}
          </Text>
        ) : null}
        <SymbolView {...symbolProps("chevron.right")} size={14} tintColor={colors.mutedForeground} />
      </Pressable>
    </View>
  );
}
