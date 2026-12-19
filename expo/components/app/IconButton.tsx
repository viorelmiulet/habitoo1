import { SymbolView } from "expo-symbols";
import type { SFSymbol } from "expo-symbols";
import type { ColorValue } from "react-native";
import { Pressable, View } from "react-native";

import { Text } from "@/components/ui/Text";

import { symbolProps } from "@/lib/symbols";
import { cn } from "@/lib/utils";

/** A round 44 pt button holding one symbol. */
export function IconButton({
  icon,
  label,
  onPress,
  tint,
  className,
  badge,
}: {
  icon: SFSymbol;
  label: string;
  onPress: () => void;
  tint: ColorValue;
  className?: string;
  /** A short count drawn on the corner, such as unread messages. */
  badge?: string | null;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={badge ? `${label}, ${badge} necitite` : label}
      onPress={onPress}
      className={cn("h-[44px] w-[44px] items-center justify-center rounded-full bg-secondary active:opacity-70", className)}
    >
      <SymbolView {...symbolProps(icon)} size={20} tintColor={tint} />
      {badge ? (
        <View className="absolute right-[-2px] top-[-2px] min-h-[18px] min-w-[18px] items-center justify-center rounded-full bg-brass px-[4px]">
          <Text className="font-mb text-[11px] leading-[14px] text-[#0e1e2b]">{badge}</Text>
        </View>
      ) : null}
    </Pressable>
  );
}
