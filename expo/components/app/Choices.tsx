import { Pressable, View } from "react-native";

import { Text } from "@/components/ui/Text";
import { tick } from "@/lib/haptics";
import { cn } from "@/lib/utils";

/** One choice out of a short set, as pills that wrap. */
export function Choices<T extends string>({
  options,
  value,
  onChange,
  label,
  className,
}: {
  options: { value: T; label: string }[];
  value: T | null;
  onChange: (value: T) => void;
  /** Names the group for VoiceOver. */
  label: string;
  className?: string;
}) {
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} className={cn("flex-row flex-wrap gap-stack", className)}>
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="radio"
            accessibilityState={{ selected }}
            aria-checked={selected}
            onPress={() => {
              if (selected) return;
              tick();
              onChange(option.value);
            }}
            className={cn("min-h-[44px] items-center justify-center rounded-full px-4 active:opacity-80", selected ? "bg-primary" : "bg-secondary")}
          >
            <Text className={selected ? "font-mb text-[15px] leading-[20px] text-primary-foreground" : "font-ms text-[15px] leading-[20px] text-foreground"}>{option.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** A form field: its name, the control, and what is wrong with it when something is. */
export function Field({ label, problem, children }: { label: string; problem?: string | null; children: React.ReactNode }) {
  return (
    <View className="gap-inline">
      <Text variant="caption" className="font-ms">
        {label}
      </Text>
      {children}
      {problem ? <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-destructive">{problem}</Text> : null}
    </View>
  );
}

/** A label and its value on one row of a details card. */
export function Fact({ label, value, first }: { label: string; value: string; first?: boolean }) {
  return (
    <View>
      {first ? null : <View className="ml-inset h-hairline bg-border" />}
      <View className="min-h-[48px] flex-row items-center justify-between gap-item px-inset py-stack">
        <Text variant="caption" className="text-[15px] leading-[20px]">
          {label}
        </Text>
        <Text className="flex-1 text-right font-ms">{value}</Text>
      </View>
    </View>
  );
}
