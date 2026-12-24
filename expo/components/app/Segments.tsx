import { Pressable, View } from "react-native";

import { Icon, type IconName } from "@/components/app/Icon";
import { Text } from "@/components/ui/Text";
import { brand, useAppColorScheme, useThemeColors } from "@/lib/theme";
import { cn } from "@/lib/utils";

export interface Segment<T extends string> {
  value: T;
  label: string;
  /** A small line icon before the name. */
  icon?: IconName;
  /** A short count after the name, such as unread items. */
  count?: string | null;
}

/**
 * The model's segmented row, drawn by the app so it is the same on iPhone, Android and Quick view: a soft track, the
 * chosen segment raised on it. `ground` says what the row sits on, which decides the track in the dark appearance.
 */
export function Segments<T extends string>({
  options,
  value,
  onChange,
  label,
  ground = "page",
  radio,
}: {
  options: readonly Segment<T>[];
  value: T;
  onChange: (value: T) => void;
  /** What a screen reader calls the row. */
  label: string;
  ground?: "page" | "card";
  /** One of several settings rather than a filter: announced as radio buttons. */
  radio?: boolean;
}) {
  const dark = useAppColorScheme() === "dark";
  const colors = useThemeColors();
  const track = dark ? (ground === "card" ? colors.background : colors.secondary) : colors.secondary;
  const raised = dark ? "#2b3e4e" : colors.card;
  return (
    <View accessibilityRole={radio ? "radiogroup" : "tablist"} accessibilityLabel={label} className="flex-row gap-[2px] rounded-[14px] p-[3px]" style={{ backgroundColor: track }}>
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole={radio ? "radio" : "tab"}
            accessibilityState={radio ? { checked: selected } : { selected }}
            aria-selected={radio ? undefined : selected}
            accessibilityLabel={option.count ? `${option.label}, ${option.count}` : option.label}
            onPress={() => onChange(option.value)}
            className="h-[44px] flex-1 flex-row items-center justify-center gap-[6px] rounded-[11px] active:opacity-70"
            style={
              selected
                ? { backgroundColor: raised, shadowColor: brand.navy, shadowOpacity: 0.16, shadowRadius: 3, shadowOffset: { width: 0, height: 1 }, elevation: 1 }
                : undefined
            }
          >
            {option.icon ? <Icon name={option.icon} size={16} color={colors.foreground} weight={2} /> : null}
            <Text className={cn("text-[14px] leading-[19px] text-foreground", selected ? "font-mb" : "font-ms")} numberOfLines={1}>
              {option.label}
              {option.count ? <Text className="font-mx text-[14px] leading-[19px] text-brass-text"> {option.count}</Text> : null}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
