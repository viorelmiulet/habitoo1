import { Modal, Pressable, ScrollView, View } from "react-native";

import { Icon } from "@/components/app/Icon";
import { PortalLogos } from "@/components/app/PortalLogos";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { ToastHost } from "@/components/ui/Toast";
import { portalInitials } from "@/lib/listing";
import { hubTone } from "@/lib/portal-hub";
import { brand, useThemeColors, useWaitingTones } from "@/lib/theme";
import { cn } from "@/lib/utils";

const TONE_TEXT = { good: "text-foreground", waiting: "text-foreground", bad: "text-destructive", quiet: "text-muted-foreground" } as const;

/** The state of a portal or of a result: a dot in the tone's colour and the CRM's words. */
export function StateLine({ label, tone, className }: { label: string; tone: string; className?: string }) {
  const colors = useThemeColors();
  const waiting = useWaitingTones();
  const kind = hubTone(tone);
  const dot = { good: waiting.green.icon, waiting: colors.brassText, bad: colors.destructive, quiet: colors.mutedForeground }[kind];
  return (
    <View className={cn("flex-row items-center gap-[6px]", className)}>
      <View className="h-[8px] w-[8px] rounded-full" style={{ backgroundColor: dot }} />
      <Text className={cn("flex-1 font-ms text-[14px] leading-[19px]", TONE_TEXT[kind])}>{label}</Text>
    </View>
  );
}

/** A portal in a list: its logo or initials, its name, its state and, when it opens something, a chevron. */
export function PortalRow({ name, logos, stateLabel, stateTone, hint, onPress }: { name: string; logos: readonly string[]; stateLabel: string; stateTone: string; hint?: string | null; onPress?: () => void }) {
  const colors = useThemeColors();
  const body = (
    <>
      <PortalLogos logos={logos} initials={portalInitials(name)} />
      <View className="min-w-0 flex-1 gap-[2px]">
        <Text className="font-mb text-[16px] leading-[22px] text-foreground">{name}</Text>
        <StateLine label={stateLabel} tone={stateTone} />
        {hint ? <Text className="font-m text-[13px] leading-[18px] text-muted-foreground dark:font-ms">{hint}</Text> : null}
      </View>
      {onPress ? <Icon name="right" size={16} color={colors.mutedForeground} weight={2} /> : null}
    </>
  );
  if (!onPress) return <View className="min-h-[64px] flex-row items-center gap-[12px] rounded-card bg-card p-[14px]">{body}</View>;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={[name, stateLabel, hint].filter(Boolean).join(", ")} onPress={onPress} className="min-h-[64px] flex-row items-center gap-[12px] rounded-card bg-card p-[14px] active:opacity-70">
      {body}
    </Pressable>
  );
}

/** A tick the agent sets: a row of at least 44 points with the circle of the publishing cards. */
export function TickRow({ label, checked, disabled, onChange, children }: { label: string; checked: boolean; disabled?: boolean; onChange: (next: boolean) => void; children: React.ReactNode }) {
  const colors = useThemeColors();
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityLabel={label}
      accessibilityState={{ checked, disabled: disabled === true }}
      aria-checked={checked}
      disabled={disabled}
      onPress={() => onChange(!checked)}
      className={cn("min-h-[44px] flex-row items-start gap-[12px] active:opacity-70", disabled ? "opacity-60" : "")}
    >
      <View className="mt-[2px] h-[26px] w-[26px] items-center justify-center rounded-full" style={checked ? { backgroundColor: brand.brass } : { borderWidth: 1.5, borderColor: colors.mutedForeground }}>
        {checked ? <Icon name="check" size={16} weight={2.4} color={brand.navy} /> : null}
      </View>
      <View className="min-w-0 flex-1">{children}</View>
    </Pressable>
  );
}

/** A question before a rare action: what happens, then the answer or „Renunță”. */
export function Question({ open, title, detail, confirm, danger, busy, onConfirm, onClose }: { open: boolean; title: string; detail?: string | null; confirm: string; danger?: boolean; busy?: boolean; onConfirm: () => void; onClose: () => void }) {
  return (
    <Modal visible={open} transparent animationType="fade" onRequestClose={onClose}>
      <View className="flex-1 items-center justify-center p-margin">
        <Pressable accessibilityRole="button" accessibilityLabel="Renunță" className="absolute bottom-0 left-0 right-0 top-0 bg-black/50 dark:bg-black/60" onPress={onClose} />
        <View accessibilityViewIsModal className="max-h-[80%] w-full gap-item rounded-card bg-card p-inset" style={{ maxWidth: 480 }}>
          <Text accessibilityRole="header" className="font-mb text-[19px] leading-[25px]">
            {title}
          </Text>
          {detail ? (
            <ScrollView className="shrink">
              <Text className="font-m text-[16px] leading-[23px] text-foreground">{detail}</Text>
            </ScrollView>
          ) : null}
          <Button className={cn("min-h-[48px]", danger ? "bg-destructive active:bg-destructive/80" : "")} disabled={busy} onPress={onConfirm}>
            {confirm}
          </Button>
          <Button variant="tinted" className="min-h-[48px]" disabled={busy} onPress={onClose}>
            Renunță
          </Button>
        </View>
      </View>
      <ToastHost edge="top" open={open} />
    </Modal>
  );
}
