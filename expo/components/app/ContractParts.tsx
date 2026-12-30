import { ToastHost } from "@/components/ui/Toast";
import { Modal, Pressable, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Icon } from "@/components/app/Icon";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import {
  type ContractParty, type ContractTextRow, type ContractTone, HANDBACK_DONE, HANDBACK_NOTE, HANDBACK_TITLE, HANDOVER_NOTE, HANDOVER_OPEN, HANDOVER_OPENING, handoverRole, handoverTitle,
} from "@/lib/contracts";
import { readable } from "@/lib/layout";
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
          {detail ? <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">{detail}</Text> : null}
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

export type SignHereStage = "hand" | "opening" | "back";

/**
 * „Semnează pe loc”: the screen shown while the phone changes hands. Before the signing page opens it names who signs;
 * after the page closes it covers the contract until the agent has the phone again. It shows no link and no contract data.
 */
export function SignHere({ party, stage, problem, onOpen, onCancel, onBack }: { party: ContractParty; stage: SignHereStage; problem: string | null; onOpen: () => void; onCancel: () => void; onBack: () => void }) {
  const insets = useSafeAreaInsets();
  const colors = useThemeColors();
  const back = stage === "back";
  const opening = stage === "opening";
  return (
    <Modal visible animationType="slide" onRequestClose={back ? onBack : opening ? undefined : onCancel}>
      <View accessibilityViewIsModal className="flex-1 bg-background" style={{ paddingTop: insets.top + 20, paddingBottom: insets.bottom + 20 }}>
        <View className="flex-1 justify-center gap-[12px] px-[20px]" style={readable}>
          <View className="h-[56px] w-[56px] items-center justify-center rounded-full bg-primary/15">
            <Icon name={back ? "check" : "doc"} size={26} color={colors.brassText} weight={2} />
          </View>
          <Text accessibilityRole="header" className="font-mx tracking-[-0.7px] text-[28px] leading-[34px] text-foreground">
            {back ? HANDBACK_TITLE : handoverTitle(party)}
          </Text>
          {back ? null : <Text className="font-mb text-[17px] leading-[24px] text-foreground">{handoverRole(party)}</Text>}
          <Text className="font-m text-[16px] leading-[23px] text-muted-foreground">{back ? HANDBACK_NOTE : HANDOVER_NOTE}</Text>
          {problem && !back ? (
            <Text accessibilityRole="alert" className="font-ms text-[15px] leading-[21px] text-destructive">
              {problem}
            </Text>
          ) : null}
        </View>
        <View className="gap-[8px] px-[20px]" style={readable}>
          {back ? (
            <Button className="min-h-[52px]" onPress={onBack}>
              {HANDBACK_DONE}
            </Button>
          ) : (
            <>
              <Button className="min-h-[52px]" disabled={opening} accessibilityState={{ disabled: opening, busy: opening }} style={opening ? { opacity: 0.5 } : undefined} onPress={onOpen}>
                {opening ? HANDOVER_OPENING : HANDOVER_OPEN}
              </Button>
              <Button variant="tinted" className="min-h-[52px]" disabled={opening} style={opening ? { opacity: 0.5 } : undefined} onPress={onCancel}>
                Renunță
              </Button>
            </>
          )}
        </View>
      </View>
      {/* Deasupra acestei ferestre, ca mesajele să nu rămână ascunse sub ea. */}
      <ToastHost edge="top" />
    </Modal>
  );
}
