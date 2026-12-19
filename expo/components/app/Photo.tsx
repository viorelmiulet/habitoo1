import { Image } from "expo-image";
import { SymbolView } from "expo-symbols";
import { type ImageStyle, type StyleProp, View, type ViewStyle } from "react-native";

import { symbolProps } from "@/lib/symbols";
import { hairline, useAppColorScheme, useThemeColors } from "@/lib/theme";

/** A property photograph with a one-pixel edge, so it never bleeds into the ground. Without a photo, a quiet tile. */
export function Photo({ url, style, label }: { url: string | null; style?: StyleProp<ImageStyle>; label?: string }) {
  const dark = useAppColorScheme() === "dark";
  const colors = useThemeColors();
  const edge = { borderWidth: hairline, borderColor: dark ? "rgba(255,255,255,0.1)" : "rgba(14,30,43,0.1)" };
  if (!url) {
    return (
      <View accessibilityLabel={label ?? "Fără fotografie"} className="items-center justify-center bg-secondary" style={[edge, style as StyleProp<ViewStyle>]}>
        <SymbolView {...symbolProps("house")} size={24} tintColor={colors.mutedForeground} />
      </View>
    );
  }
  return <Image source={{ uri: url }} contentFit="cover" transition={200} accessibilityLabel={label} style={[edge, style]} />;
}
