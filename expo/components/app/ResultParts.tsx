import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, View } from "react-native";

import { Field } from "@/components/app/Choices";
import { CollabStatus } from "@/components/app/CollabParts";
import { SearchField } from "@/components/app/SearchField";
import { Input } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";
import { barWidth, type CommissionReport, type CommissionRow, type Goal, type Reports, resultTone } from "@/lib/results";
import { useChrome, useThemeColors } from "@/lib/theme";
import { roLabel } from "@/lib/words";
import { cn } from "@/lib/utils";

// The pieces the Comisioane, Obiective and Rapoarte screens share. Every figure and bar width drawn here comes
// written by the CRM; nothing is added up or converted on the phone.

export function ResultStatus({ label, tone }: { label: string; tone: string }) {
  return <CollabStatus label={label} tone={resultTone(tone)} />;
}

const valueColor = (tone: string) => {
  const t = resultTone(tone);
  if (t === "success") return "text-[#17663a] dark:text-[#8fd9ad]";
  if (t === "primary") return "text-brass-text";
  return "text-foreground";
};

/** One figure with its name and the lines under it; `half` puts two on a row. */
export function Kpi({ label, value, tone = "neutral", lines = [], half }: { label: string; value: string; tone?: string; lines?: readonly string[]; half?: boolean }) {
  return (
    <View accessible accessibilityLabel={[label, value, ...lines].join(", ")} className={cn("gap-[2px] rounded-[18px] bg-card p-[14px]", half ? "min-w-[140px] flex-1 basis-[45%]" : undefined)}>
      <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">{label}</Text>
      <Text className={cn("font-mx tracking-[-0.55px] text-[22px] leading-[28px]", valueColor(tone))}>{value}</Text>
      {lines.map((line, i) => (
        <Text key={`${i}-${line}`} className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">
          {line}
        </Text>
      ))}
    </View>
  );
}

export function KpiGrid({ children }: { children: React.ReactNode }) {
  return <View className="flex-row flex-wrap gap-[10px]">{children}</View>;
}

function Track({ share, muted }: { share: number; muted?: boolean }) {
  return (
    <View className="h-[8px] overflow-hidden rounded-full bg-muted">
      <View className={cn("h-[8px] rounded-full", muted ? "bg-muted-foreground/60" : "bg-brass-text")} style={{ width: `${barWidth(share)}%` }} />
    </View>
  );
}

export function ChartCard({ title, note, empty, children }: { title: string; note?: string | null; empty?: string | null; children?: React.ReactNode }) {
  return (
    <View className="gap-[10px] rounded-[18px] bg-card p-[14px]">
      <View className="gap-[2px]">
        <Text accessibilityRole="header" className="font-mb text-[16px] leading-[22px] text-foreground">
          {title}
        </Text>
        {note ? <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">{note}</Text> : null}
      </View>
      {empty ? <Text className="font-m text-[14px] leading-[20px] text-muted-foreground">{empty}</Text> : children}
    </View>
  );
}

/** A simple bar chart that reads on a phone: one row per value, its number written beside its name. */
export function Bars({ title, note, rows, empty }: { title: string; note?: string | null; rows: readonly { label: string; value: string; share: number; count?: number }[]; empty?: string | null }) {
  return (
    <ChartCard title={title} note={note ?? null} empty={rows.length === 0 ? (empty ?? "Nicio valoare în perioada aleasă.") : null}>
      {rows.map((row, i) => (
        <View key={`${i}-${row.label}`} accessible accessibilityLabel={`${row.label}, ${row.value}`} className="gap-[4px]">
          <View className="flex-row items-center justify-between gap-[8px]">
            <Text className="flex-1 font-m text-[14px] leading-[19px] text-foreground" numberOfLines={1}>
              {row.label}
            </Text>
            <Text className="font-mb text-[14px] leading-[19px] text-foreground">{row.value}</Text>
          </View>
          <Track share={row.share} />
        </View>
      ))}
    </ChartCard>
  );
}

/** „Evoluția pe luni”: the chosen period over last year, month by month, each with its amount written out. */
export function MonthBars({ monthly }: { monthly: CommissionReport["monthly"] }) {
  return (
    <ChartCard title={monthly.title} note={monthly.note}>
      {monthly.rows.map((row, i) => (
        <View key={`${i}-${row.label}`} accessible accessibilityLabel={`${row.label}: ${monthly.currentLabel} ${row.current}, ${monthly.lastYearLabel} ${row.lastYear}`} className="gap-[4px]">
          <Text className="font-mb text-[14px] leading-[19px] text-foreground">{row.label}</Text>
          <View className="flex-row items-center justify-between gap-[8px]">
            <Text className="flex-1 font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">{monthly.currentLabel}</Text>
            <Text className="font-ms text-[13px] leading-[18px] text-foreground">{row.current}</Text>
          </View>
          <Track share={row.currentShare} />
          <View className="flex-row items-center justify-between gap-[8px]">
            <Text className="flex-1 font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">{monthly.lastYearLabel}</Text>
            <Text className="font-ms text-[13px] leading-[18px] text-foreground">{row.lastYear}</Text>
          </View>
          <Track share={row.lastYearShare} muted />
        </View>
      ))}
    </ChartCard>
  );
}

/** „Activitate pe săptămâni”: the week's total as a bar, and what it is made of in words under it. */
export function WeekBars({ weeks }: { weeks: Reports["weeks"] }) {
  return (
    <ChartCard title={weeks.title} empty={weeks.empty}>
      {weeks.rows.map((row, i) => {
        const parts = weeks.series.map((name, n) => `${roLabel(name)} ${row.values[n] ?? 0}`).join(" · ");
        return (
          <View key={`${i}-${row.label}`} accessible accessibilityLabel={`Săptămâna din ${row.label}: ${row.total} activități. ${parts}`} className="gap-[4px]">
            <View className="flex-row items-center justify-between gap-[8px]">
              <Text className="flex-1 font-m text-[14px] leading-[19px] text-foreground">{row.label}</Text>
              <Text className="font-mb text-[14px] leading-[19px] text-foreground">{row.total}</Text>
            </View>
            <Track share={row.share} />
            <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">{parts}</Text>
          </View>
        );
      })}
    </ChartCard>
  );
}

/** One agent of „Activitatea agenților”: the name, then each column's number over its name. */
export function AgentStats({ name, columns, values }: { name: string; columns: readonly string[]; values: readonly number[] }) {
  return (
    <View accessible accessibilityLabel={`${name}: ${columns.map((column, i) => `${column} ${values[i] ?? 0}`).join(", ")}`} className="gap-[8px] rounded-[18px] bg-card p-[14px]">
      <Text className="font-mb text-[16px] leading-[22px] text-foreground">{name}</Text>
      <View className="flex-row flex-wrap gap-x-[8px] gap-y-[10px]">
        {columns.map((column, i) => (
          <View key={column} className="w-[31%]">
            <Text className="font-mx text-[18px] leading-[24px] text-foreground">{values[i] ?? 0}</Text>
            <Text className="font-m dark:font-ms text-[12px] leading-[16px] text-muted-foreground">{column}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

export function LinesCard({ lines }: { lines: readonly { label: string; value: string }[] }) {
  return (
    <View className="overflow-hidden rounded-[18px] bg-card px-[14px] py-[6px]">
      {lines.map((line, i) => (
        <View key={`${i}-${line.label}`} className="min-h-[36px] flex-row items-start justify-between gap-[12px] py-[6px]">
          <Text className="flex-1 font-m text-[14px] leading-[19px] text-muted-foreground">{line.label}</Text>
          <Text selectable className="max-w-[60%] text-right font-ms text-[14px] leading-[19px] text-foreground">
            {line.value}
          </Text>
        </View>
      ))}
    </View>
  );
}

/** One commission in the list: what it is for, the site's line, both amounts in the display currency and the status. */
export function CommissionCard({ commission, onPress }: { commission: CommissionRow; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[commission.title, commission.line, `Comision agenție ${commission.agency}`, `Suma agentului ${commission.agent}`, commission.statusLabel, commission.lock].filter(Boolean).join(", ")}
      onPress={onPress}
      className="gap-[6px] rounded-[18px] bg-card p-[14px] active:opacity-80"
    >
      <Text className="font-mb text-[16px] leading-[22px] text-foreground" numberOfLines={2}>
        {commission.title}
      </Text>
      <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">{commission.line}</Text>
      <View className="flex-row gap-[12px]">
        <View className="flex-1">
          <Text className="font-m dark:font-ms text-[12px] leading-[16px] text-muted-foreground">Comision agenție</Text>
          <Text className="font-mx text-[16px] leading-[22px] text-foreground">{commission.agency}</Text>
        </View>
        <View className="flex-1">
          <Text className="font-m dark:font-ms text-[12px] leading-[16px] text-muted-foreground">Suma agentului</Text>
          <Text className="font-mx text-[16px] leading-[22px] text-foreground">{commission.agent}</Text>
        </View>
      </View>
      <View className="flex-row items-center justify-between gap-[8px]">
        <ResultStatus label={commission.statusLabel} tone={commission.tone} />
        {commission.lock ? <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">{commission.lock}</Text> : null}
      </View>
    </Pressable>
  );
}

/** One goal: what is measured and for whom, how far it came, and the figures the bar stands for. */
export function GoalCard({ goal, onPress }: { goal: Goal; onPress?: (() => void) | undefined }) {
  const tone = resultTone(goal.tone);
  const body = (
    <>
      <View className="flex-row items-start justify-between gap-[10px]">
        <View className="min-w-0 flex-1">
          <Text className="font-mb text-[16px] leading-[22px] text-foreground" numberOfLines={1}>
            {goal.metricLabel}
          </Text>
          <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground" numberOfLines={1}>
            {goal.who}
          </Text>
        </View>
        <ResultStatus label={goal.percent} tone={goal.tone} />
      </View>
      <View accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: barWidth(goal.pct) }} className="h-[8px] overflow-hidden rounded-full bg-muted">
        <View className={cn("h-[8px] rounded-full", tone === "success" ? "bg-[#2f8f57] dark:bg-[#5fc08a]" : "bg-brass-text")} style={{ width: `${barWidth(goal.pct)}%` }} />
      </View>
      <View className="flex-row items-baseline justify-between gap-[8px]">
        <Text className="font-mb text-[14px] leading-[19px] text-foreground">{goal.realized}</Text>
        <Text className="font-m text-[14px] leading-[19px] text-muted-foreground">{goal.target}</Text>
      </View>
      <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">{goal.manual}</Text>
    </>
  );
  const label = `${goal.metricLabel}, ${goal.who}, ${goal.percent}, ${goal.realized} ${goal.target}`;
  if (!onPress) {
    return (
      <View accessible accessibilityLabel={label} className="gap-[8px] rounded-[18px] bg-card p-[14px]">
        {body}
      </View>
    );
  }
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${label}. Editează`} onPress={onPress} className="gap-[8px] rounded-[18px] bg-card p-[14px] active:opacity-80">
      {body}
    </Pressable>
  );
}

/** A day typed as AAAA-LL-ZZ, for a filter that may stay empty. */
export function DayInput({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  const chrome = useChrome();
  return (
    <View className="min-w-[130px] flex-1">
      <Field label={label}>
        <Input value={value} onChangeText={onChange} accessibilityLabel={label} placeholder="AAAA-LL-ZZ" placeholderTextColor={chrome.placeholder} keyboardType="numbers-and-punctuation" autoCorrect={false} maxLength={10} className="bg-card text-[16px] leading-[22px]" />
      </Field>
    </View>
  );
}

export function SmallButton({ label, onPress, strong, accessibilityLabel }: { label: string; onPress: () => void; strong?: boolean; accessibilityLabel?: string }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel ?? label} onPress={onPress} className={cn("min-h-[44px] min-w-[44px] items-center justify-center rounded-full px-[14px] active:opacity-70", strong ? "bg-primary/15" : "bg-secondary")}>
      <Text className={cn("font-mb text-[14px] leading-[19px]", strong ? "text-foreground dark:text-brass-text" : "text-foreground")}>{label}</Text>
    </Pressable>
  );
}

/** An optional link to a property or a contact: what is chosen, or a search that offers a few matches to pick from. */
export function SearchPick({
  label,
  chosen,
  placeholder,
  search,
  onPick,
  onClear,
}: {
  label: string;
  chosen: string | null;
  placeholder: string;
  search: (q: string) => Promise<{ id: string; label: string }[]>;
  onPick: (item: { id: string; label: string }) => void;
  onClear: () => void;
}) {
  const colors = useThemeColors();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<{ id: string; label: string }[] | null>(null);
  const [failed, setFailed] = useState(false);
  const turn = useRef(0);

  useEffect(() => {
    if (!open) return;
    const mine = ++turn.current;
    setFailed(false);
    const timer = setTimeout(
      () => {
        search(query)
          .then((items) => {
            if (mine === turn.current) setFound(items.slice(0, 6));
          })
          .catch(() => {
            if (mine === turn.current) setFailed(true);
          });
      },
      query ? 400 : 0,
    );
    return () => clearTimeout(timer);
  }, [open, query, search]);

  return (
    <Field label={label}>
      {chosen ? (
        <View className="flex-row items-center gap-[8px] rounded-[14px] bg-card py-[4px] pl-[14px] pr-[6px]">
          <Text className="flex-1 font-ms text-[15px] leading-[21px] text-foreground" numberOfLines={2}>
            {chosen}
          </Text>
          <SmallButton label="Scoate" accessibilityLabel={`Scoate: ${label}`} onPress={onClear} />
        </View>
      ) : !open ? (
        <View className="flex-row">
          <SmallButton label="Alege" accessibilityLabel={`Alege: ${label}`} onPress={() => setOpen(true)} />
        </View>
      ) : (
        <View className="gap-[8px]">
          <SearchField value={query} onChangeText={setQuery} placeholder={placeholder} accessibilityLabel={`Caută: ${label}`} />
          {failed ? (
            <Text accessibilityRole="alert" className="font-m text-[14px] leading-[20px] text-destructive">
              Căutarea nu a reușit. Încearcă din nou.
            </Text>
          ) : found === null ? (
            <ActivityIndicator color={colors.mutedForeground} />
          ) : found.length === 0 ? (
            <Text className="font-m text-[14px] leading-[20px] text-muted-foreground">Niciun rezultat.</Text>
          ) : (
            <View className="overflow-hidden rounded-[14px] bg-card">
              {found.map((item) => (
                <Pressable
                  key={item.id}
                  accessibilityRole="button"
                  onPress={() => {
                    setOpen(false);
                    setQuery("");
                    onPick(item);
                  }}
                  className="min-h-[48px] justify-center px-[14px] py-[8px] active:bg-secondary"
                >
                  <Text className="font-ms text-[15px] leading-[21px] text-foreground" numberOfLines={2}>
                    {item.label}
                  </Text>
                </Pressable>
              ))}
            </View>
          )}
          <View className="flex-row">
            <SmallButton label="Renunță" onPress={() => setOpen(false)} />
          </View>
        </View>
      )}
    </Field>
  );
}

export function ResultSkeleton({ label }: { label: string }) {
  return (
    <View accessibilityLabel={label} className="gap-[10px]">
      {[0, 1, 2, 3].map((i) => (
        <View key={i} className="gap-[8px] rounded-[18px] bg-card p-[14px]">
          <View className="h-[18px] w-2/5 rounded-full bg-muted" />
          <View className="h-[26px] w-3/5 rounded-full bg-muted" />
          <View className="h-[14px] w-4/5 rounded-full bg-muted" />
        </View>
      ))}
    </View>
  );
}

export function WebNote({ children }: { children: string }) {
  return <Text className="text-center font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">{children}</Text>;
}
