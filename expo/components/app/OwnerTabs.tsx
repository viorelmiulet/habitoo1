import { Pressable, View } from "react-native";

import { Text } from "@/components/ui/Text";
import { OWNER_TABS, type OwnerTab } from "@/lib/argus";
import { tick } from "@/lib/haptics";
import { cn } from "@/lib/utils";

/** „MAP Habitoo” / „Argus”: the two lists of Anunțuri particulari, as the site's switch at the top of the page. */
export function OwnerTabs({ value, onChange }: { value: OwnerTab; onChange: (tab: OwnerTab) => void }) {
  return (
    <View accessibilityRole="tablist" accessibilityLabel="Sursa anunțurilor" className="mx-[20px] mb-[4px] flex-row gap-[4px] rounded-[16px] bg-secondary p-[4px]">
      {OWNER_TABS.map((tab) => {
        const on = tab.value === value;
        return (
          <Pressable
            key={tab.value}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            aria-selected={on}
            accessibilityLabel={tab.label}
            onPress={() => {
              if (on) return;
              tick();
              onChange(tab.value);
            }}
            className={cn("min-h-[44px] flex-1 items-center justify-center rounded-[12px] px-[8px] active:opacity-80", on ? "bg-card" : "")}
          >
            <Text className={on ? "font-mb text-[15px] leading-[20px] text-foreground" : "font-ms text-[15px] leading-[20px] text-muted-foreground"} numberOfLines={1}>
              {tab.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
