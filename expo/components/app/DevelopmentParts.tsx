import { ToastHost } from "@/components/ui/Toast";
import { useRef } from "react";
import { Modal, Pressable, View } from "react-native";

import { CollabStatus } from "@/components/app/CollabParts";
import { Photo } from "@/components/app/Photo";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { DEVELOPMENT_CANCEL, type Development, type DevelopmentJob, type DevelopmentUnit, developmentUnitsLine, jobProgress } from "@/lib/developments";
import { cn } from "@/lib/utils";

// The pieces the Ansambluri screens share: a development's row, a unit's row, a background job's card, the question
// asked before a bulk operation and the note in the brass of a warning.

const STATUS_TONE: Record<string, string> = { active: "success", draft: "primary" };

export function DevelopmentStatus({ status, label }: { status: string; label: string }) {
  return <CollabStatus label={label} tone={STATUS_TONE[status] ?? "neutral"} />;
}

/** One development in the list: its main photo, name, place, how many units are active and the price range. */
export function DevelopmentCard({ development, onPress }: { development: Development; onPress: () => void }) {
  const units = developmentUnitsLine(development.activeUnits, development.totalUnits);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[development.name, development.place, units, development.price, development.statusLabel].filter(Boolean).join(", ")}
      onPress={onPress}
      className="flex-row gap-[12px] rounded-[18px] bg-card p-[10px] active:opacity-80"
    >
      <Photo url={development.photoUrl} flat label={development.photoUrl ? "Fotografia ansamblului" : "Ansamblu fără fotografie"} style={{ width: 104, height: 104, borderRadius: 12 }} />
      <View className="min-w-0 flex-1 gap-[2px]">
        <Text className="font-mx text-[17px] leading-[23px] text-foreground" numberOfLines={2}>
          {development.name}
        </Text>
        {development.place ? (
          <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground" numberOfLines={1}>
            {development.place}
          </Text>
        ) : null}
        <Text className="font-ms text-[14px] leading-[19px] text-foreground" numberOfLines={1}>
          {units}
        </Text>
        {development.price ? (
          <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground" numberOfLines={1}>
            {development.price}
          </Text>
        ) : null}
        <View className="mt-[4px]">
          <DevelopmentStatus status={development.status} label={development.statusLabel} />
        </View>
      </View>
    </Pressable>
  );
}

/** One unit of the development; a tap opens it as a property. */
export function UnitRow({ unit, onPress }: { unit: DevelopmentUnit; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[unit.title, unit.reference, unit.facts, unit.price, unit.statusLabel, unit.publication, unit.copy ? "copie alocată" : null].filter(Boolean).join(", ")}
      onPress={onPress}
      className="flex-row gap-[12px] rounded-[18px] bg-card p-[10px] active:opacity-80"
    >
      <Photo url={unit.photoUrl} flat label={unit.photoUrl ? "Fotografia unității" : "Unitate fără fotografie"} style={{ width: 64, height: 64, borderRadius: 12 }} />
      <View className="min-w-0 flex-1 gap-[2px]">
        <Text className="font-mb text-[15px] leading-[20px] text-foreground" numberOfLines={2}>
          {unit.title}
        </Text>
        {unit.facts ? (
          <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground" numberOfLines={1}>
            {unit.facts}
          </Text>
        ) : null}
        {unit.price ? (
          <Text className="font-ms text-[14px] leading-[19px] text-foreground" numberOfLines={1}>
            {unit.price}
          </Text>
        ) : null}
        <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground" numberOfLines={1}>
          {unit.publication}
        </Text>
        <View className="mt-[4px] flex-row flex-wrap items-center gap-[6px]">
          <CollabStatus label={unit.statusLabel} tone="neutral" />
          {unit.copy ? <CollabStatus label="Copie" tone="info" /> : null}
          {unit.reference ? <Text className="font-ms text-[12px] leading-[16px] text-muted-foreground">{unit.reference}</Text> : null}
        </View>
      </View>
    </Pressable>
  );
}

/** How far a job has come: a thin bar that fills from the left. */
export function ProgressBar({ value, label }: { value: number; label: string }) {
  const percent = Math.round(value * 100);
  return (
    <View accessibilityRole="progressbar" accessibilityLabel={label} accessibilityValue={{ min: 0, max: 100, now: percent }} className="h-[6px] overflow-hidden rounded-full bg-muted">
      <View className="h-[6px] rounded-full bg-brass-text" style={{ width: `${percent}%` }} />
    </View>
  );
}

/** The last allocation or unit operation: what it is, how far it came and what it left behind, in the site's words. */
export function JobCard({ job }: { job: DevelopmentJob }) {
  return (
    <View className="gap-[8px] rounded-[18px] bg-card p-[14px]">
      <Text accessibilityRole="header" className="font-mb text-[15px] leading-[21px] text-foreground">
        {job.title}
      </Text>
      <Text accessibilityLiveRegion="polite" className={cn("font-m text-[14px] leading-[20px]", job.failed ? "text-destructive" : "text-foreground")}>
        {job.line}
      </Text>
      {job.running ? <ProgressBar value={jobProgress(job)} label={job.line} /> : null}
      {job.error ? <Text className="font-m text-[14px] leading-[20px] text-destructive">{job.error}</Text> : null}
      {job.details.map((detail, i) => (
        <Text key={`${i}-${detail}`} selectable className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">
          {detail}
        </Text>
      ))}
    </View>
  );
}

/** A note in the brass of a warning. */
export function Warning({ children }: { children: string }) {
  return (
    <View accessibilityRole="alert" className="rounded-[16px] bg-[#f5ecd9] p-[14px] dark:bg-[#463b25]">
      <Text className="font-ms text-[14px] leading-[20px] text-[#4d3a0c] dark:text-[#f0dcae]">{children}</Text>
    </View>
  );
}

/** The question before a bulk operation: nothing starts until the agent says yes, and „Renunță” changes nothing. */
export function ConfirmModal({ question, warning, confirm, busy, busyLabel, onConfirm, onCancel }: { question: string | null; warning?: string | null; confirm: string; busy?: boolean; busyLabel?: string; onConfirm: () => void; onCancel: () => void }) {
  // While the sheet fades out its words stay, so it never shows as an empty card.
  const last = useRef({ question: "", warning: warning ?? null });
  if (question !== null) last.current = { question, warning: warning ?? null };
  return (
    <Modal visible={question !== null} transparent animationType="fade" onRequestClose={onCancel}>
      <View className="flex-1 items-center justify-end p-[20px]">
        <Pressable accessibilityRole="button" accessibilityLabel={DEVELOPMENT_CANCEL} className="absolute bottom-0 left-0 right-0 top-0 bg-black/50 dark:bg-black/60" onPress={onCancel} />
        <View accessibilityViewIsModal className="mb-[12px] w-full gap-[12px] rounded-[22px] bg-card p-[18px]" style={{ maxWidth: 480 }}>
          <Text accessibilityRole="header" className="font-mb text-[17px] leading-[24px] text-foreground">
            {last.current.question}
          </Text>
          {last.current.warning ? <Warning>{last.current.warning}</Warning> : null}
          <Button className="min-h-[52px]" disabled={busy} onPress={onConfirm}>
            {busy ? (busyLabel ?? "Se pornește…") : confirm}
          </Button>
          <Button variant="tinted" className="min-h-[48px]" disabled={busy} onPress={onCancel}>
            {DEVELOPMENT_CANCEL}
          </Button>
        </View>
      </View>
      {/* Deasupra acestei ferestre, ca mesajele să nu rămână ascunse sub ea. */}
      <ToastHost edge="top" open={question !== null} />
    </Modal>
  );
}

/** The shape of rows that are on their way. */
export function RowsSkeleton({ label, tall }: { label: string; tall?: boolean }) {
  return (
    <View accessibilityLabel={label} className="gap-[10px]">
      {[0, 1, 2, 3].map((i) => (
        <View key={i} className="flex-row gap-[12px] rounded-[18px] bg-card p-[10px]">
          <View className={tall ? "h-[104px] w-[104px] rounded-[12px] bg-muted" : "h-[64px] w-[64px] rounded-[12px] bg-muted"} />
          <View className="flex-1 justify-center gap-[8px]">
            <View className="h-[18px] w-2/5 rounded-full bg-muted" />
            <View className="h-[14px] w-4/5 rounded-full bg-muted" />
            <View className="h-[14px] w-3/5 rounded-full bg-muted" />
          </View>
        </View>
      ))}
    </View>
  );
}
