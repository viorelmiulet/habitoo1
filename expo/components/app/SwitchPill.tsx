import { Pressable, View } from "react-native";

import { brand, useChrome, useThemeColors } from "@/lib/theme";

/** The model's switch, drawn by the app so it is the same on iPhone, Android and Quick view: a 52 by 32 pt track and a white knob. */
export function SwitchPill({ value, onChange, label, disabled }: { value: boolean; onChange: (value: boolean) => void; label: string; disabled?: boolean }) {
  const colors = useThemeColors();
  const chrome = useChrome();
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityState={{ checked: value, disabled }}
      aria-checked={value}
      accessibilityLabel={label}
      disabled={disabled}
      onPress={() => onChange(!value)}
      className="h-[44px] w-[52px] justify-center"
      style={disabled ? { opacity: 0.5 } : undefined}
    >
      <View className="h-[32px] w-[52px] rounded-full" style={{ backgroundColor: value ? colors.brassText : chrome.ring }}>
        <View
          className="absolute top-[3px] h-[26px] w-[26px] rounded-full bg-white"
          style={{ left: value ? 23 : 3, shadowColor: brand.navy, shadowOpacity: 0.3, shadowRadius: 3, shadowOffset: { width: 0, height: 1 }, elevation: 2 }}
        />
      </View>
    </Pressable>
  );
}
