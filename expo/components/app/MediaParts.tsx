import { Image } from "expo-image";
import { useState } from "react";
import { ActivityIndicator, Linking, Pressable, View } from "react-native";

import { ResultStatus, SmallButton } from "@/components/app/ResultParts";
import { Segments } from "@/components/app/Segments";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import {
  CLIPS_OPEN_PROPERTY,
  type Clip,
  type FloorPlan,
  MEDIA_AFTER,
  MEDIA_BEFORE,
  MEDIA_CAMERA_ASK,
  MEDIA_CAMERA_DENIED,
  MEDIA_DELETE,
  MEDIA_OLD_APP,
  MEDIA_OPEN,
  MEDIA_SHARE,
  STUDIO_OPEN_VIDEO,
  STUDIO_VIDEO_READY,
  type StudioItem,
} from "@/lib/media";
import { askForCamera, cameraAccess, canPickPhotos, canUseCamera, type PhotoSource, type PickedPhoto, pickOnePhoto } from "@/lib/photo-pick";
import { useThemeColors } from "@/lib/theme";
import { cn } from "@/lib/utils";

// The pieces Studio AI, Floor Planner and „Clipurile mele” share. Every status, cost and sentence about a result
// comes written by the CRM.

/** A picture inside a card: whole, never cropped, on a quiet ground; a tap opens it. */
export function MediaFrame({ url, label, ratio = 4 / 3, onOpen, empty }: { url: string | null; label: string; ratio?: number; onOpen?: (() => void) | undefined; empty?: string }) {
  const frame = (
    <View className="w-full items-center justify-center overflow-hidden rounded-[14px] bg-muted" style={{ aspectRatio: ratio }}>
      {url ? (
        <Image source={{ uri: url }} contentFit="contain" transition={200} accessibilityLabel={label} style={{ width: "100%", height: "100%" }} />
      ) : (
        <Text className="px-[14px] text-center font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">{empty ?? "Fără imagine"}</Text>
      )}
    </View>
  );
  if (!url || !onOpen) return frame;
  return (
    <Pressable accessibilityRole="imagebutton" accessibilityLabel={`${MEDIA_OPEN}: ${label}`} onPress={onOpen} className="active:opacity-80">
      {frame}
    </Pressable>
  );
}

/** The place of a result that is on its way or did not arrive. */
export function MediaWaiting({ running, text, ratio = 4 / 3 }: { running: boolean; text: string; ratio?: number }) {
  const colors = useThemeColors();
  return (
    <View accessibilityRole={running ? "progressbar" : "alert"} accessibilityLabel={text} className="w-full items-center justify-center gap-[8px] rounded-[14px] bg-muted p-[14px]" style={{ aspectRatio: ratio }}>
      {running ? <ActivityIndicator color={colors.mutedForeground} /> : null}
      <Text className={cn("text-center font-ms text-[14px] leading-[20px]", running ? "text-foreground" : "text-destructive")}>{text}</Text>
    </View>
  );
}

/** Choosing one photograph, from the library or the camera, with the camera's question asked once before the system's. */
export function PhotoChoice({ photo, onChange, disabled, pickLabel, shootLabel, changeLabel, readyLabel }: { photo: PickedPhoto | null; onChange: (photo: PickedPhoto | null) => void; disabled?: boolean; pickLabel: string; shootLabel: string; changeLabel: string; readyLabel: string }) {
  const [note, setNote] = useState<"ask" | "denied" | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [opening, setOpening] = useState(false);

  const pick = async (source: PhotoSource) => {
    if (opening || disabled) return;
    setNote(null);
    setProblem(null);
    setOpening(true);
    try {
      const picked = await pickOnePhoto(source);
      if (picked) onChange(picked);
    } catch {
      setProblem("Fotografia nu a putut fi deschisă. Încearcă din nou.");
    } finally {
      setOpening(false);
    }
  };
  const openCamera = async () => {
    const access = await cameraAccess();
    if (access === "granted") return pick("camera");
    setNote(access);
  };
  const continueToCamera = async () => {
    setNote(null);
    if (await askForCamera()) return pick("camera");
    setNote("denied");
  };

  if (!canPickPhotos) return <Text className="font-m text-[14px] leading-[20px] text-muted-foreground">{MEDIA_OLD_APP}</Text>;
  return (
    <View className="gap-[10px]">
      {photo ? <MediaFrame url={photo.uri} label={readyLabel} /> : null}
      <View className="gap-[8px]">
        <Button variant="tinted" className="min-h-[48px]" disabled={disabled || opening} onPress={() => void pick("library")}>
          {photo ? changeLabel : pickLabel}
        </Button>
        {canUseCamera ? (
          <Button variant="tinted" className="min-h-[48px]" disabled={disabled || opening} onPress={() => void openCamera()}>
            {shootLabel}
          </Button>
        ) : null}
      </View>
      {note === "ask" ? (
        <View className="gap-[10px] rounded-[14px] bg-secondary p-[12px]">
          <Text className="font-m text-[14px] leading-[20px] text-foreground">{MEDIA_CAMERA_ASK}</Text>
          <Button className="min-h-[48px]" onPress={() => void continueToCamera()}>
            Continuă
          </Button>
        </View>
      ) : null}
      {note === "denied" ? (
        <View className="gap-[10px] rounded-[14px] bg-secondary p-[12px]">
          <Text className="font-m text-[14px] leading-[20px] text-foreground">{MEDIA_CAMERA_DENIED}</Text>
          <Button variant="tinted" className="min-h-[48px]" onPress={() => void Linking.openSettings().catch(() => undefined)}>
            Deschide setările
          </Button>
        </View>
      ) : null}
      {problem ? <Text className="font-m text-[14px] leading-[20px] text-destructive">{problem}</Text> : null}
    </View>
  );
}

/** What is left this month and what the next generation costs, as the CRM wrote them. */
export function CreditsLine({ line }: { line: string | null | undefined }) {
  if (!line) return null;
  return <Text className="text-center font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">{line}</Text>;
}

function Actions({ canOpen, canDelete, openLabel, onOpen, onShare, onDelete, what }: { canOpen: boolean; canDelete: boolean; openLabel?: string; onOpen: () => void; onShare: () => void; onDelete: () => void; what: string }) {
  if (!canOpen && !canDelete) return null;
  return (
    <View className="flex-row flex-wrap gap-[8px]">
      {canOpen ? <SmallButton strong label={openLabel ?? MEDIA_OPEN} accessibilityLabel={`${openLabel ?? MEDIA_OPEN}: ${what}`} onPress={onOpen} /> : null}
      {canOpen ? <SmallButton label={MEDIA_SHARE} accessibilityLabel={`${MEDIA_SHARE}: ${what}`} onPress={onShare} /> : null}
      {canDelete ? <SmallButton label={MEDIA_DELETE} accessibilityLabel={`${MEDIA_DELETE}: ${what}`} onPress={onDelete} /> : null}
    </View>
  );
}

/** One Studio AI result: what it is, its state, the picture or the clip, „Înainte / După” for an improved photo, and what can be done with it. */
export function StudioCard({ item, onOpen, onShare, onDelete }: { item: StudioItem; onOpen: (url: string) => void; onShare: (item: StudioItem) => void; onDelete: (item: StudioItem) => void }) {
  const [side, setSide] = useState<"after" | "before">("after");
  const shown = item.compare && side === "before" ? item.sourceUrl : item.outputUrl;
  const what = `${item.kindLabel}, ${item.date}`;
  return (
    <View testID={`studio-${item.id}`} className="gap-[10px] rounded-[20px] bg-card p-[14px]">
      <View className="flex-row items-start gap-[10px]">
        <View className="min-w-0 flex-1">
          <Text className="font-mb text-[16px] leading-[22px] text-foreground">{item.kindLabel}</Text>
          <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">{item.date}</Text>
        </View>
        <ResultStatus label={item.statusLabel} tone={item.tone} />
      </View>
      {item.compare ? (
        <Segments
          label="Înainte și după"
          ground="card"
          value={side}
          onChange={setSide}
          options={[
            { value: "before", label: MEDIA_BEFORE },
            { value: "after", label: MEDIA_AFTER },
          ]}
        />
      ) : null}
      {item.done && item.video ? (
        <View className="gap-[10px]">
          <MediaFrame url={item.sourceUrl} label="Fotografia din care a fost făcut clipul" ratio={16 / 9} empty={STUDIO_VIDEO_READY} />
          <Text className="font-m text-[14px] leading-[20px] text-muted-foreground">{STUDIO_VIDEO_READY}</Text>
        </View>
      ) : item.done ? (
        <MediaFrame url={shown} label={side === "before" && item.compare ? `${MEDIA_BEFORE}: fotografia încărcată` : `${item.kindLabel}: rezultatul`} ratio={1} onOpen={shown ? () => onOpen(shown) : undefined} />
      ) : (
        <MediaWaiting running={item.running} text={item.running ? item.statusLabel : (item.error ?? item.statusLabel)} ratio={16 / 9} />
      )}
      {item.prompt ? (
        <Text className="font-m text-[14px] leading-[20px] text-muted-foreground" numberOfLines={3}>
          {item.prompt}
        </Text>
      ) : null}
      <Actions
        what={what}
        canOpen={item.done && Boolean(item.outputUrl)}
        canDelete={item.canDelete}
        {...(item.video ? { openLabel: STUDIO_OPEN_VIDEO } : {})}
        onOpen={() => (item.outputUrl ? onOpen(item.outputUrl) : undefined)}
        onShare={() => onShare(item)}
        onDelete={() => onDelete(item)}
      />
    </View>
  );
}

/** The chosen 3D plan: the sketch, the plan under it, the note the site shows, and what can be done with it. */
export function PlanResult({ plan, labels, note, runningNote, onOpen, onShare, onDelete }: { plan: FloorPlan; labels: { sketch: string; result: string; noSketch: string }; note: string; runningNote: string; onOpen: (url: string) => void; onShare: (plan: FloorPlan) => void; onDelete: (plan: FloorPlan) => void }) {
  const sketch = plan.sourceUrl;
  const output = plan.outputUrl;
  return (
    <View testID="plan-result" className="gap-[10px] rounded-[20px] bg-card p-[14px]">
      <View className="flex-row items-start gap-[10px]">
        <View className="min-w-0 flex-1">
          <Text accessibilityRole="header" className="font-mb text-[16px] leading-[22px] text-foreground">
            {labels.result}
          </Text>
          <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">{plan.date}</Text>
        </View>
        <ResultStatus label={plan.statusLabel} tone={plan.tone} />
      </View>
      {plan.done && output ? <MediaFrame url={output} label="Planul 3D generat" onOpen={() => onOpen(output)} /> : <MediaWaiting running={plan.running} text={plan.running ? runningNote : (plan.error ?? plan.statusLabel)} />}
      {plan.done ? <Text className="font-m text-[14px] leading-[20px] text-muted-foreground">{note}</Text> : null}
      <Text className="font-ms text-[14px] leading-[20px] text-foreground">{labels.sketch}</Text>
      <MediaFrame url={sketch} label="Schița încărcată" empty={labels.noSketch} onOpen={sketch ? () => onOpen(sketch) : undefined} />
      <Actions what={`${labels.result}, ${plan.date}`} canOpen={plan.done && Boolean(output)} canDelete={plan.canDelete} onOpen={() => (output ? onOpen(output) : undefined)} onShare={() => onShare(plan)} onDelete={() => onDelete(plan)} />
    </View>
  );
}

/** A row of the plans' history: a small picture, when it was made and how it ended. */
export function PlanRow({ plan, selected, onPress }: { plan: FloorPlan; selected: boolean; onPress: () => void }) {
  const thumb = plan.outputUrl ?? plan.sourceUrl;
  return (
    <Pressable
      testID={`plan-${plan.id}`}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={`Plan din ${plan.date}, ${plan.statusLabel}`}
      onPress={onPress}
      className={cn("min-h-[72px] flex-row items-center gap-[12px] rounded-[18px] border bg-card p-[10px] active:opacity-70", selected ? "border-brass-text" : "border-transparent")}
    >
      <View className="h-[54px] w-[72px] items-center justify-center overflow-hidden rounded-[10px] bg-muted">
        {thumb ? <Image source={{ uri: thumb }} contentFit="cover" style={{ width: "100%", height: "100%" }} /> : null}
      </View>
      <View className="min-w-0 flex-1 gap-[4px]">
        <Text className="font-ms text-[15px] leading-[21px] text-foreground" numberOfLines={1}>
          {plan.date}
        </Text>
        <ResultStatus label={plan.statusLabel} tone={plan.tone} />
        {!plan.running && !plan.done && plan.error ? (
          <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-destructive" numberOfLines={2}>
            {plan.error}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}

/** One generated clip, as the site lists it: the property, the file, when and how it was made, and its music. */
export function ClipCard({ clip, onOpenProperty }: { clip: Clip; onOpenProperty: (id: string) => void }) {
  const propertyId = clip.propertyId;
  return (
    <View testID={`clip-${clip.id}`} className="gap-[8px] rounded-[20px] bg-card p-[14px]">
      <Text className="font-mb text-[16px] leading-[22px] text-foreground">{clip.title}</Text>
      <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">{clip.fileName}</Text>
      <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">{clip.line}</Text>
      <View className="gap-[2px] border-t border-border pt-[8px]">
        <Text className="font-ms text-[14px] leading-[20px] text-foreground">{clip.music}</Text>
        {clip.musicDetail ? <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">{clip.musicDetail}</Text> : null}
        {clip.license ? <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">{clip.license}</Text> : null}
      </View>
      {propertyId ? (
        <View className="flex-row">
          <SmallButton strong label={CLIPS_OPEN_PROPERTY} accessibilityLabel={`${CLIPS_OPEN_PROPERTY}: ${clip.title}`} onPress={() => onOpenProperty(propertyId)} />
        </View>
      ) : null}
    </View>
  );
}
