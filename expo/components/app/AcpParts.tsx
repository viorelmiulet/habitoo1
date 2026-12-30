import { useState } from "react";
import { Pressable, View } from "react-native";

import { CollabStatus } from "@/components/app/CollabParts";
import { Icon } from "@/components/app/Icon";
import { Photo } from "@/components/app/Photo";
import { Text } from "@/components/ui/Text";
import { ACP_DETAILS, type AcpComparable, type AcpDetail, type AcpOverride, acpOverride, type AcpSummary, acpTone } from "@/lib/acp";
import { tick } from "@/lib/haptics";
import { useThemeColors } from "@/lib/theme";
import { cn } from "@/lib/utils";

// The pieces the ACP screens share. Every figure and sentence drawn here is text the CRM wrote; nothing is computed.

export function AcpBadges({ badges }: { badges: readonly { label: string; tone: string }[] }) {
  if (badges.length === 0) return null;
  return (
    <View className="flex-row flex-wrap gap-[6px]">
      {badges.map((badge) => (
        <CollabStatus key={badge.label} label={badge.label} tone={acpTone(badge.tone)} />
      ))}
    </View>
  );
}

/** One saved analysis: its title, the site's line under it, the estimated value and the status. */
export function AcpRow({ analysis, onPress }: { analysis: AcpSummary; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[analysis.title, analysis.line, analysis.value, analysis.statusLabel].filter(Boolean).join(", ")}
      onPress={onPress}
      className="gap-[4px] rounded-[18px] bg-card p-[14px] active:opacity-80"
    >
      <Text className="font-mb text-[16px] leading-[22px] text-foreground" numberOfLines={2}>
        {analysis.title}
      </Text>
      <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">{analysis.line}</Text>
      <View className="mt-[4px] flex-row flex-wrap items-center justify-between gap-[8px]">
        <CollabStatus label={analysis.statusLabel} tone={acpTone(analysis.tone)} />
        {analysis.value ? <Text className="font-mx text-[17px] leading-[23px] text-foreground">{analysis.value}</Text> : null}
      </View>
    </Pressable>
  );
}

/** The four answers of an analysis; the estimated value leads, at its full width. */
export function AcpResult({ result }: { result: AcpDetail["result"] }) {
  return (
    <View className="gap-[10px]">
      {result.map((item) => (
        <View key={item.label} accessible accessibilityLabel={[item.label, item.value, item.hint].filter(Boolean).join(", ")} className="gap-[2px] rounded-[18px] bg-card p-[14px]">
          <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">{item.label}</Text>
          <Text className={item.strong ? "font-mx tracking-[-0.75px] text-[30px] leading-[36px] text-brass-text" : "font-mx tracking-[-0.5px] text-[20px] leading-[26px] text-foreground"} adjustsFontSizeToFit={item.strong} numberOfLines={item.strong ? 1 : 2}>
            {item.value}
          </Text>
          {item.hint ? <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">{item.hint}</Text> : null}
        </View>
      ))}
    </View>
  );
}

/** A plain note: an error of the run, or why there is no estimate. */
export function AcpNote({ children, danger }: { children: string; danger?: boolean }) {
  return (
    <View accessibilityRole="alert" className="rounded-[16px] bg-card p-[14px]">
      <Text className={cn("font-ms text-[14px] leading-[20px]", danger ? "text-destructive" : "text-foreground")}>{children}</Text>
    </View>
  );
}

/** Label and value rows in one card; `bare` when they already sit inside a card. */
export function AcpLines({ lines, bare }: { lines: readonly { label: string; value: string }[]; bare?: boolean }) {
  return (
    <View className={bare ? undefined : "overflow-hidden rounded-[18px] bg-card px-[14px] py-[6px]"}>
      {lines.map((line, i) => (
        <View key={`${i}-${line.label}`} className="min-h-[36px] flex-row items-center justify-between gap-[12px] py-[4px]">
          <Text className="flex-1 font-m text-[14px] leading-[19px] text-muted-foreground">{line.label}</Text>
          <Text className="max-w-[60%] text-right font-ms text-[14px] leading-[19px] text-foreground">{line.value}</Text>
        </View>
      ))}
    </View>
  );
}

/** „Distribuția prețurilor ajustate”: one bar per comparable used; the widths come from the CRM. */
export function AcpChart({ chart }: { chart: AcpDetail["chart"] }) {
  return (
    <View className="gap-[10px] rounded-[18px] bg-card p-[14px]">
      {chart.rows.map((row) => (
        <View key={row.key} accessible accessibilityLabel={`${row.title}, ${row.value} pe metru pătrat`} className="gap-[4px]">
          <View className="flex-row items-center justify-between gap-[8px]">
            <Text className="flex-1 font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground" numberOfLines={1}>
              {row.title}
            </Text>
            <Text className="font-ms text-[13px] leading-[18px] text-foreground">{row.value}</Text>
          </View>
          <View className="h-[8px] overflow-hidden rounded-full bg-muted">
            <View className="h-[8px] rounded-full bg-brass-text" style={{ width: `${Math.max(0, Math.min(100, row.share))}%` }} />
          </View>
        </View>
      ))}
      {chart.note ? <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">{chart.note}</Text> : null}
    </View>
  );
}

function SmallButton({ label, onPress, disabled, strong }: { label: string; onPress: () => void; disabled?: boolean; strong?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: Boolean(disabled) }}
      disabled={disabled}
      onPress={onPress}
      className={cn("min-h-[44px] min-w-[44px] items-center justify-center rounded-full px-[14px] active:opacity-70", strong ? "bg-primary/15" : "bg-secondary")}
      style={disabled ? { opacity: 0.5 } : undefined}
    >
      <Text className={cn("font-mb text-[14px] leading-[19px]", strong ? "text-foreground dark:text-brass-text" : "text-foreground")}>{label}</Text>
    </Pressable>
  );
}

/**
 * One comparable: what it is, why it was used or left out, its adjusted price and score, the buttons the CRM offers
 * for it, and — a tap away — its scores and adjustments.
 */
export function ComparableCard({ comparable, pending, onOverride, onOpen }: { comparable: AcpComparable; pending: boolean; onOverride: (override: AcpOverride) => void; onOpen: (url: string) => void }) {
  const [open, setOpen] = useState(false);
  const colors = useThemeColors();
  return (
    <View className={cn("gap-[10px] rounded-[18px] p-[12px]", comparable.selected ? "bg-card" : "bg-secondary")}>
      <View className="flex-row gap-[12px]">
        <Photo url={comparable.imageUrl} flat label={comparable.imageUrl ? "Fotografia comparabilului" : "Comparabil fără fotografie"} style={{ width: 64, height: 64, borderRadius: 12 }} />
        <View className="min-w-0 flex-1 gap-[2px]">
          <Text className="font-mb text-[15px] leading-[20px] text-foreground" numberOfLines={2}>
            {comparable.title}
          </Text>
          <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground" numberOfLines={2}>
            {comparable.source}
          </Text>
          <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">{comparable.facts}</Text>
        </View>
      </View>
      <AcpBadges badges={comparable.badges} />
      <View className="flex-row items-end justify-between gap-[12px]">
        <View className="min-w-0 flex-1">
          <Text className="font-mx text-[18px] leading-[24px] text-foreground">{comparable.price}</Text>
          <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">{comparable.listed}</Text>
          {comparable.perSqm ? <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">{comparable.perSqm}</Text> : null}
        </View>
        <View accessible accessibilityLabel={`Scor ${comparable.score} din 100`} className="items-end">
          <Text className="font-mx tracking-[-0.5px] text-[20px] leading-[26px] text-foreground">{String(comparable.score)}</Text>
          <Text className="font-m dark:font-ms text-[12px] leading-[16px] text-muted-foreground">scor / 100</Text>
        </View>
      </View>
      <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">{comparable.reason}</Text>
      {comparable.review ? <Text className="font-ms text-[13px] leading-[18px] text-foreground">{comparable.review}</Text> : null}
      {comparable.time ? <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">{comparable.time}</Text> : null}
      <View className="flex-row flex-wrap gap-[8px]">
        {comparable.actions.map((action) => {
          const override = acpOverride(action.override);
          return override ? <SmallButton key={action.override} label={action.label} strong={override !== "auto"} disabled={pending} onPress={() => onOverride(override)} /> : null;
        })}
        {comparable.url ? <SmallButton label="Vezi anunțul" onPress={() => onOpen(comparable.url ?? "")} /> : null}
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={() => {
          tick();
          setOpen((was) => !was);
        }}
        className="min-h-[44px] flex-row items-center justify-between gap-[8px] active:opacity-70"
      >
        <Text className="flex-1 font-ms text-[14px] leading-[19px] text-foreground">{ACP_DETAILS}</Text>
        <Icon name={open ? "up" : "down"} size={16} color={colors.mutedForeground} weight={2} />
      </Pressable>
      {open ? (
        <View className="gap-[10px]">
          <View className="gap-[2px]">
            <Text accessibilityRole="header" className="font-mb text-[13px] leading-[18px] text-muted-foreground">
              Scoruri
            </Text>
            {comparable.scores.map((score) => (
              <View key={score.label} className="flex-row justify-between gap-[12px] py-[2px]">
                <Text className="flex-1 font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">{score.label}</Text>
                <Text className="font-ms text-[13px] leading-[18px] text-foreground">{score.value}</Text>
              </View>
            ))}
          </View>
          <View className="gap-[4px]">
            <Text accessibilityRole="header" className="font-mb text-[13px] leading-[18px] text-muted-foreground">
              Ajustări
            </Text>
            {comparable.adjustmentsEmpty ? <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">{comparable.adjustmentsEmpty}</Text> : null}
            {comparable.adjustments.map((adjustment) => (
              <View key={adjustment.label} className="flex-row justify-between gap-[12px] py-[2px]">
                <Text className="flex-1 font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">
                  <Text className="font-ms text-[13px] leading-[18px] text-foreground">{adjustment.label}</Text> — {adjustment.basis}
                </Text>
                <Text className={cn("font-ms text-[13px] leading-[18px]", adjustment.positive ? "text-[#17663a] dark:text-[#8fd9ad]" : "text-destructive")}>{adjustment.amount}</Text>
              </View>
            ))}
            {comparable.adjustmentsTotal ? <Text className="font-ms text-[13px] leading-[18px] text-foreground">{comparable.adjustmentsTotal}</Text> : null}
          </View>
        </View>
      ) : null}
    </View>
  );
}

/** A tick box with a name and what it means: a source of comparables, or the report's appendix. */
export function AcpTick({ label, description, on, onPress }: { label: string; description?: string; on: boolean; onPress: () => void }) {
  const colors = useThemeColors();
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked: on }}
      aria-checked={on}
      accessibilityLabel={description ? `${label}, ${description}` : label}
      onPress={() => {
        tick();
        onPress();
      }}
      className="min-h-[56px] flex-row items-center gap-[12px] rounded-[14px] bg-card px-[14px] py-[10px] active:opacity-70"
    >
      <View className={cn("h-[24px] w-[24px] items-center justify-center rounded-[7px]", on ? "bg-primary" : "border-[1.5px] border-border")}>{on ? <Icon name="check" size={15} color={colors.primaryForeground} weight={2.6} /> : null}</View>
      <View className="min-w-0 flex-1">
        <Text className="font-ms text-[15px] leading-[20px] text-foreground">{label}</Text>
        {description ? <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">{description}</Text> : null}
      </View>
    </Pressable>
  );
}

/** A row picked one at a time: a property on the new-analysis form, a version on the report screen. */
export function AcpChoice({ label, detail, on, onPress }: { label: string; detail?: string | null; on: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ checked: on }}
      aria-checked={on}
      accessibilityLabel={detail ? `${label}, ${detail}` : label}
      onPress={() => {
        tick();
        onPress();
      }}
      className="min-h-[56px] flex-row items-center gap-[12px] rounded-[14px] bg-card px-[14px] py-[10px] active:opacity-70"
    >
      <View className={cn("h-[22px] w-[22px] items-center justify-center rounded-full border-[1.5px]", on ? "border-brass-text" : "border-border")}>{on ? <View className="h-[12px] w-[12px] rounded-full bg-brass-text" /> : null}</View>
      <View className="min-w-0 flex-1">
        <Text className="font-ms text-[15px] leading-[20px] text-foreground" numberOfLines={2}>
          {label}
        </Text>
        {detail ? <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">{detail}</Text> : null}
      </View>
    </Pressable>
  );
}
