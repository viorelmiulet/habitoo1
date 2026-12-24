import { View } from "react-native";

import { Text } from "@/components/ui/Text";
import type { WaitingTone } from "@/lib/home";
import { initials } from "@/lib/schedule";
import { brand, useChrome, useThemeColors, useWaitingTones } from "@/lib/theme";

/** How the circle is tinted: plain grey, one of the model's tints, the navy-and-brass pair, or brass on a navy plate. */
export type AvatarTone = "plain" | WaitingTone | "accent" | "brass";

/** A person shown as their initials. */
export function Avatar({ name, size = 44, tone = "plain" }: { name: string; size?: number; tone?: AvatarTone }) {
  const colors = useThemeColors();
  const chrome = useChrome();
  const tones = useWaitingTones();
  const ground = tone === "plain" ? colors.secondary : tone === "accent" ? chrome.accent : tone === "brass" ? brand.brass : tones[tone].circle;
  const ink = tone === "plain" ? colors.foreground : tone === "accent" ? chrome.onAccent : tone === "brass" ? brand.navy : tones[tone].icon;
  const fontSize = Math.round(size * 0.34);
  return (
    <View accessible={false} style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: ground }} className="items-center justify-center">
      <Text className="font-mx" style={{ fontSize, lineHeight: Math.round(fontSize * 1.366 * 2) / 2, color: ink }}>
        {initials(name)}
      </Text>
    </View>
  );
}
