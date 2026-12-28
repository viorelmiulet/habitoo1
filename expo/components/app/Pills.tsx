import { Pressable, View } from "react-native";

import { Text } from "@/components/ui/Text";
import { tick } from "@/lib/haptics";
import { cn } from "@/lib/utils";

/**
 * Choices of a filter, as pills that wrap. Unlike `Choices`, a chosen pill can be tapped off again, and several can be
 * on at once: each is announced as a checkbox.
 */
export function Pills<T extends string | number>({ options, isOn, onToggle, label }: { options: readonly { value: T; label: string }[]; isOn: (value: T) => boolean; onToggle: (value: T) => void; label: string }) {
  return (
    <View accessibilityLabel={label} className="flex-row flex-wrap gap-[8px]">
      {options.map((option) => {
        const on = isOn(option.value);
        return (
          <Pressable
            key={String(option.value)}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: on }}
            aria-checked={on}
            accessibilityLabel={`${label}: ${option.label}`}
            onPress={() => {
              tick();
              onToggle(option.value);
            }}
            className={cn("min-h-[44px] min-w-[44px] items-center justify-center rounded-full px-[16px] active:opacity-80", on ? "bg-primary" : "bg-secondary")}
          >
            <Text className={on ? "font-mb text-[15px] leading-[20px] text-primary-foreground" : "font-ms text-[15px] leading-[20px] text-foreground"}>{option.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}
