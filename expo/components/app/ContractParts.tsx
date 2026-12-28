import { Pressable, View } from "react-native";

import { Icon } from "@/components/app/Icon";
import { Text } from "@/components/ui/Text";
import type { ContractTextRow, ContractTone } from "@/lib/contracts";
import { tick } from "@/lib/haptics";
import { useThemeColors, useWaitingTones } from "@/lib/theme";
import { cn } from "@/lib/utils";

/** The colour a state is said in: the dot beside it. */
export function useContractToneColor() {
  const colors = useThemeColors();
  const waiting = useWaitingTones();
  return (tone: ContractTone) => (tone === "good" ? waiting.green.icon : tone === "waiting" ? colors.brassText : tone === "info" ? waiting.teal.icon : tone === "bad" ? colors.destructive : colors.mutedForeground);
}

/** A state as a dot and its words. */
export function StateLabel({ tone, children }: { tone: ContractTone; children: string }) {
  const color = useContractToneColor()(tone);
  return (
    <View className="flex-row items-center gap-[6px]">
      <View className="h-[8px] w-[8px] rounded-full" style={{ backgroundColor: color }} />
      <Text className="font-mb text-[13px] leading-[18px] text-foreground">{children}</Text>
    </View>
  );
}

/** A round tick, as on the portal cards: 44 pt to touch, announced as a checkbox. */
export function Tick({ checked, onChange, label, disabled }: { checked: boolean; onChange: (checked: boolean) => void; label: string; disabled?: boolean }) {
  const colors = useThemeColors();
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked, disabled: !!disabled }}
      aria-checked={checked}
      accessibilityLabel={label}
      disabled={disabled}
      onPress={() => {
        tick();
        onChange(!checked);
      }}
      className="h-[44px] w-[44px] items-center justify-center active:opacity-70"
      style={disabled ? { opacity: 0.5 } : undefined}
    >
      <View className={cn("h-[26px] w-[26px] items-center justify-center rounded-full", checked ? "bg-primary" : "border-[1.5px] border-muted-foreground")}>
        {checked ? <Icon name="check" size={16} color={colors.primaryForeground} weight={2.6} /> : null}
      </View>
    </Pressable>
  );
}

/** A part of the contract that opens in place: its name, one line on what it holds, and the content when open. */
export function Fold({ title, detail, open, onToggle, children }: { title: string; detail?: string | null; open: boolean; onToggle: () => void; children: React.ReactNode }) {
  const colors = useThemeColors();
  return (
    <View className="overflow-hidden rounded-[20px] bg-card">
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} aria-expanded={open} accessibilityLabel={detail ? `${title}. ${detail}` : title} onPress={onToggle} className="min-h-[60px] flex-row items-center gap-[12px] px-[16px] py-[10px] active:opacity-70">
        <View className="min-w-0 flex-1">
          <Text className="font-mb text-[16px] leading-[22px] text-foreground">{title}</Text>
          {detail ? <Text className="font-m text-[13px] leading-[18px] text-muted-foreground">{detail}</Text> : null}
        </View>
        <Icon name={open ? "up" : "down"} size={18} color={colors.mutedForeground} weight={2} />
      </Pressable>
      {open ? <View className="px-[16px] pb-[16px]">{children}</View> : null}
    </View>
  );
}

/** The contract's text for reading. In a bilingual contract the translation sits under each Romanian paragraph. */
export function ContractText({ rows, languageName }: { rows: readonly ContractTextRow[]; languageName?: string | null }) {
  return (
    <View>
      {rows.map((row, i) =>
        row.ro === "" ? (
          <View key={i} className="h-[12px]" />
        ) : (
          <View key={i} className="gap-[2px] pb-[4px]">
            <Text selectable className="font-m text-[15px] leading-[22px] text-foreground">
              {row.ro}
            </Text>
            {row.translated ? (
              <View className="mb-[4px] border-l-[2px] border-brass pl-[10px]">
                <Text selectable accessibilityLabel={languageName ? `${languageName}: ${row.translated}` : row.translated} className="font-m text-[15px] leading-[22px] text-muted-foreground">
                  {row.translated}
                </Text>
              </View>
            ) : null}
          </View>
        ),
      )}
    </View>
  );
}
