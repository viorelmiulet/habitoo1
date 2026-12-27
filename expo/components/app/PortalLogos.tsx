import { Image } from "expo-image";
import { useEffect, useState } from "react";
import { View } from "react-native";

import { Text } from "@/components/ui/Text";
import { hairline, useThemeColors } from "@/lib/theme";

const PAD = 3;

/**
 * A portal's logos, as on the site: each on a light plate, in both appearances, so dark artwork stays readable. A pair
 * (Storia + OLX) shows both. Without a logo, or when none loads, the portal's initials. Decorative: the card names the portal.
 */
export function PortalLogos({ logos, initials, size = 40 }: { logos: readonly string[]; initials: string; size?: number }) {
  const colors = useThemeColors();
  const [failed, setFailed] = useState<readonly string[]>([]);
  const key = logos.join("|");
  useEffect(() => setFailed([]), [key]);
  const shown = logos.filter((url) => !failed.includes(url));
  const edge = { width: size, height: size, borderWidth: hairline, borderColor: colors.border };

  if (shown.length === 0) {
    return (
      <View accessible={false} importantForAccessibility="no-hide-descendants" className="items-center justify-center rounded-[10px] bg-secondary" style={edge}>
        <Text allowFontScaling={false} className="font-mb text-[14px] leading-[18px] text-secondary-foreground">
          {initials}
        </Text>
      </View>
    );
  }
  return (
    <View accessible={false} importantForAccessibility="no-hide-descendants" className="flex-row gap-[6px]">
      {shown.map((url) => (
        <View key={url} className="items-center justify-center overflow-hidden rounded-[10px] bg-white dark:bg-white" style={edge}>
          <Image
            source={{ uri: url }}
            contentFit="contain"
            transition={150}
            accessible={false}
            style={{ width: size - PAD * 2, height: size - PAD * 2 }}
            onError={() => setFailed((before) => (before.includes(url) ? before : [...before, url]))}
          />
        </View>
      ))}
    </View>
  );
}
