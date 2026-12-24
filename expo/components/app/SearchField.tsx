import { TextInput, type TextInputProps, View } from "react-native";

import { Icon } from "@/components/app/Icon";
import { useChrome, useThemeColors } from "@/lib/theme";

/** The model's search field: a white field with the magnifier inside, on the left. */
export function SearchField(props: Omit<TextInputProps, "style" | "className">) {
  const colors = useThemeColors();
  const chrome = useChrome();
  return (
    <View className="h-[48px] justify-center rounded-[14px] bg-card">
      <View pointerEvents="none" className="absolute left-[14px]">
        <Icon name="search" size={20} color={colors.mutedForeground} weight={2} />
      </View>
      <TextInput
        autoCorrect={false}
        returnKeyType="search"
        clearButtonMode="while-editing"
        placeholderTextColor={chrome.placeholder}
        className="h-[48px] rounded-[14px] pl-[44px] pr-[14px] font-m text-[15px] text-foreground"
        {...props}
      />
    </View>
  );
}
