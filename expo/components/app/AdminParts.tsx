import { useState } from "react";
import { Linking, Pressable, View } from "react-native";

import { Avatar } from "@/components/app/Avatar";
import { CollabStatus } from "@/components/app/CollabParts";
import { Icon } from "@/components/app/Icon";
import { Photo } from "@/components/app/Photo";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { TICKET_ATTACH, TICKET_OLD_APP, TICKET_SHOOT, type TeamMember, type TicketImage, type TicketLimits, type TicketMessage, type TicketRow, ticketTime, withImages, withoutImage } from "@/lib/admin";
import { MEDIA_CAMERA_ASK, MEDIA_CAMERA_DENIED } from "@/lib/media";
import { askForCamera, cameraAccess, canPickPhotos, canUseCamera, pickOnePhoto, pickPhotos } from "@/lib/photo-pick";
import { resultTone } from "@/lib/results";
import { useThemeColors } from "@/lib/theme";
import { cn } from "@/lib/utils";

/** The badges the CRM wrote for a person or a ticket, wrapping. */
export function Badges({ badges }: { badges: readonly { label: string; tone: string }[] }) {
  return (
    <View className="flex-row flex-wrap gap-[6px]">
      {badges.map((badge) => (
        <CollabStatus key={badge.label} label={badge.label} tone={resultTone(badge.tone)} />
      ))}
    </View>
  );
}

/** One person of the team: initials, name, role line, contact and badges. */
export function MemberRow({ member, onPress }: { member: TeamMember; onPress: () => void }) {
  const colors = useThemeColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${member.name}. ${member.subtitle}. ${member.badges.map((badge) => badge.label).join(", ")}`}
      onPress={onPress}
      className={cn("gap-[10px] rounded-[20px] bg-card p-[14px] active:opacity-80", member.active ? undefined : "opacity-70")}
    >
      <View className="flex-row items-center gap-[12px]">
        <Avatar name={member.name} size={44} />
        <View className="min-w-0 flex-1">
          <Text className="font-mb text-[16px] leading-[22px] text-foreground" numberOfLines={1}>
            {member.name}
          </Text>
          <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground" numberOfLines={1}>
            {member.subtitle}
          </Text>
        </View>
        <Icon name="right" size={16} color={colors.mutedForeground} weight={2} />
      </View>
      <View className="gap-[2px]">
        <Text className="font-m text-[14px] leading-[20px] text-muted-foreground" numberOfLines={1}>
          {member.email ?? "—"}
        </Text>
        <Text className="font-m text-[14px] leading-[20px] text-muted-foreground">{member.phone || "—"}</Text>
      </View>
      <Badges badges={member.badges} />
    </Pressable>
  );
}

/** A card with a small title, for a group of fields or lines. */
export function AdminCard({ title, description, children }: { title: string; description?: string | null; children: React.ReactNode }) {
  return (
    <View className="gap-[12px] rounded-[20px] bg-card p-[16px]">
      <View className="gap-[2px]">
        <Text accessibilityRole="header" className="font-mb text-[16px] leading-[22px] text-foreground">
          {title}
        </Text>
        {description ? <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">{description}</Text> : null}
      </View>
      {children}
    </View>
  );
}

/** One ticket in the list: subject, state, category, when it last moved and who opened it. */
export function TicketCard({ ticket, onPress }: { ticket: TicketRow; onPress: () => void }) {
  const when = ticketTime(ticket.lastMessageAt, new Date());
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${ticket.subject}. ${ticket.status.label}. ${ticket.category}. ${when}${ticket.staffReplied ? ". Răspuns suport" : ""}`}
      onPress={onPress}
      className="gap-[8px] rounded-[20px] bg-card p-[14px] active:opacity-80"
    >
      <View className="flex-row items-start gap-[10px]">
        <Text className="min-w-0 flex-1 font-mb text-[16px] leading-[22px] text-foreground" numberOfLines={2}>
          {ticket.subject}
        </Text>
        <CollabStatus label={ticket.status.label} tone={resultTone(ticket.status.tone)} />
      </View>
      <Text className="font-m text-[14px] leading-[20px] text-muted-foreground">{ticket.category}</Text>
      <View className="flex-row flex-wrap items-center justify-between gap-[6px]">
        <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">{ticket.openedBy}</Text>
        <Text className={cn("font-m dark:font-ms text-[13px] leading-[18px]", ticket.staffReplied ? "font-mb text-brass-text" : "text-muted-foreground")}>{ticket.staffReplied ? `Răspuns suport · ${when}` : when}</Text>
      </View>
    </Pressable>
  );
}

/** One message of the discussion: who and when above, the text in a bubble, its pictures beneath. */
export function TicketBubble({ message, onOpenImage }: { message: TicketMessage; onOpenImage: (url: string) => void }) {
  const own = !message.staff;
  return (
    <View className={cn("gap-[4px]", own ? "items-end" : "items-start")}>
      <Text className="font-m dark:font-ms text-[12px] leading-[16px] text-muted-foreground">
        {message.sender} · {ticketTime(message.at, new Date())}
      </Text>
      <View className={cn("max-w-[88%] rounded-[16px] px-[12px] py-[9px]", own ? "bg-primary" : "bg-card")}>
        <Text className={cn("font-m text-[15px] leading-[21px]", own ? "text-primary-foreground" : "text-foreground")}>{message.body}</Text>
      </View>
      {message.images.length > 0 ? (
        <View className={cn("max-w-[88%] flex-row flex-wrap gap-[6px]", own ? "justify-end" : undefined)}>
          {message.images.map((url, i) => (
            <Pressable key={`${message.id}-${i}`} accessibilityRole="button" accessibilityLabel={`Imaginea ${i + 1} din ${message.images.length}, deschide`} onPress={() => onOpenImage(url)} className="active:opacity-80">
              <Photo url={url} style={{ width: 96, height: 96, borderRadius: 12 }} />
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );
}

/** The pictures chosen for a message, each with its remove button, and the two ways to add more. */
export function TicketImages({ images, limits, disabled, onChange }: { images: TicketImage[]; limits: TicketLimits; disabled?: boolean; onChange: (images: TicketImage[]) => void }) {
  const colors = useThemeColors();
  const [note, setNote] = useState<"ask" | "denied" | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [opening, setOpening] = useState(false);
  const full = images.length >= limits.images;

  const add = async (source: "library" | "camera") => {
    if (opening || disabled || full) return;
    setNote(null);
    setProblem(null);
    setOpening(true);
    try {
      const picked = source === "camera" ? [await pickOnePhoto("camera")].filter((photo) => photo !== null) : await pickPhotos("library");
      const next = withImages(images, picked.map((photo) => ({ uri: photo.uri, bytes: null })), limits);
      if (picked.length > 0) onChange(next.images);
      if (next.left > 0) setProblem(`Poți atașa cel mult ${limits.images} imagini la un mesaj.`);
    } catch {
      setProblem("Imaginea nu a putut fi deschisă. Încearcă din nou.");
    } finally {
      setOpening(false);
    }
  };
  const openCamera = async () => {
    const access = await cameraAccess();
    if (access === "granted") return add("camera");
    setNote(access);
  };
  const continueToCamera = async () => {
    setNote(null);
    if (await askForCamera()) return add("camera");
    setNote("denied");
  };

  if (!canPickPhotos) return <Text className="font-m text-[14px] leading-[20px] text-muted-foreground">{TICKET_OLD_APP}</Text>;
  return (
    <View className="gap-[10px]">
      {images.length > 0 ? (
        <View className="flex-row flex-wrap gap-[8px]">
          {images.map((image, i) => (
            <View key={`${image.uri}-${i}`}>
              <Photo url={image.uri} label={`Imaginea ${i + 1}`} style={{ width: 72, height: 72, borderRadius: 12 }} />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Scoate imaginea ${i + 1}`}
                disabled={disabled}
                onPress={() => onChange(withoutImage(images, i))}
                hitSlop={10}
                className="absolute right-[-8px] top-[-8px] h-[28px] w-[28px] items-center justify-center rounded-full bg-foreground active:opacity-70"
              >
                <Icon name="x" size={14} color={colors.background} weight={2.6} />
              </Pressable>
            </View>
          ))}
        </View>
      ) : null}
      <View className="flex-row flex-wrap gap-[8px]">
        <Button variant="tinted" className="min-h-[48px] flex-1 basis-[140px]" disabled={disabled || opening || full} onPress={() => void add("library")}>
          {TICKET_ATTACH}
        </Button>
        {canUseCamera ? (
          <Button variant="tinted" className="min-h-[48px] flex-1 basis-[140px]" disabled={disabled || opening || full} onPress={() => void openCamera()}>
            {TICKET_SHOOT}
          </Button>
        ) : null}
      </View>
      <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">{limits.imageNote}</Text>
      {note === "ask" ? (
        <View className="gap-[10px] rounded-[14px] bg-secondary p-[12px]">
          <Text className="font-m text-[14px] leading-[20px] text-foreground">{MEDIA_CAMERA_ASK.replace("ce vrei să trimiți la generare", "ce vrei să arăți suportului")}</Text>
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
      {problem ? (
        <Text accessibilityRole="alert" className="font-m text-[14px] leading-[20px] text-destructive">
          {problem}
        </Text>
      ) : null}
    </View>
  );
}

/** The shape of rows that are on their way. */
export function AdminSkeleton({ label, rows = 4 }: { label: string; rows?: number }) {
  return (
    <View accessibilityLabel={label} className="gap-[12px]">
      {Array.from({ length: rows }, (_, i) => (
        <View key={i} className="h-[96px] rounded-[20px] bg-card" />
      ))}
    </View>
  );
}
