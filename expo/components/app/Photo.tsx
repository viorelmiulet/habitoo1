import { Image } from "expo-image";
import type { StyleProp, ImageStyle } from "react-native";

import type { PhotoKey } from "@/lib/data";
import { photos } from "@/lib/photos";
import { hairline, useAppColorScheme } from "@/lib/theme";

/** A property photograph with a one-pixel edge, so it never bleeds into the ground. */
export function Photo({ photo, style, label }: { photo: PhotoKey; style?: StyleProp<ImageStyle>; label?: string }) {
  const dark = useAppColorScheme() === "dark";
  return (
    <Image
      source={photos[photo]}
      contentFit="cover"
      transition={200}
      accessibilityLabel={label}
      style={[{ borderWidth: hairline, borderColor: dark ? "rgba(255,255,255,0.1)" : "rgba(14,30,43,0.1)" }, style]}
    />
  );
}
