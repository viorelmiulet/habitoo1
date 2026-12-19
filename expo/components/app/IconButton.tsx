import { SymbolView } from "expo-symbols";
import type { SFSymbol } from "expo-symbols";
import type { ColorValue } from "react-native";
import { Pressable } from "react-native";

import { symbolProps } from "@/lib/symbols";
import { cn } from "@/lib/utils";

/** A round 44 pt button holding one symbol. */
export function IconButton({
  icon,
  label,
  onPress,
  tint,
  className,
}: {
  icon: SFSymbol;
  label: string;
  onPress: () => void;
  tint: ColorValue;
  className?: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      className={cn("h-[44px] w-[44px] items-center justify-center rounded-full bg-secondary active:opacity-70", className)}
    >
      <SymbolView {...symbolProps(icon)} size={20} tintColor={tint} />
    </Pressable>
  );
}
