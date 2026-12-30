import { Switch, Text, View } from "react-native";

import { font, useThemeColors } from "@/lib/theme";

import type { ToggleProps } from "./types";

export function Toggle({ label, detail, value, onChange, disabled, tint }: ToggleProps) {
  const c = useThemeColors();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 12, minHeight: 44 }}>
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: 17, lineHeight: 22, fontFamily: font.medium, color: c.foreground }}>{label}</Text>
        {detail ? <Text style={{ fontSize: 15, lineHeight: 20, fontFamily: font.medium, color: c.mutedForeground }}>{detail}</Text> : null}
      </View>
      <Switch
        accessibilityLabel={label}
        value={value}
        onValueChange={onChange}
        disabled={disabled}
        trackColor={{ true: tint ?? c.primary }}
      />
    </View>
  );
}
