import { Image } from "expo-image";
import { type ImageStyle, type StyleProp, View, type ViewStyle } from "react-native";

import { Icon } from "@/components/app/Icon";
import { hairline, useAppColorScheme, useThemeColors } from "@/lib/theme";

/**
 * A property photograph. It has a one-pixel edge, so it never bleeds into the ground; `flat` drops the edge where the
 * photo sits inside a card, as in the model. Without a photo, a quiet tile.
 */
export function Photo({ url, style, label, flat }: { url: string | null; style?: StyleProp<ImageStyle>; label?: string; flat?: boolean }) {
  const dark = useAppColorScheme() === "dark";
  const colors = useThemeColors();
  const edge = flat ? null : { borderWidth: hairline, borderColor: dark ? "rgba(255,255,255,0.1)" : "rgba(14,30,43,0.1)" };
  if (!url) {
    return (
      <View accessibilityLabel={label ?? "Fără fotografie"} className="items-center justify-center bg-secondary" style={[edge, style as StyleProp<ViewStyle>]}>
        <Icon name="house" size={24} color={colors.mutedForeground} />
      </View>
    );
  }
  return <Image source={{ uri: url }} contentFit="cover" transition={200} accessibilityLabel={label} style={[edge, style]} />;
}
