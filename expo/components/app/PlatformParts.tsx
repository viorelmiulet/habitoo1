import { useCallback, useEffect, useRef, useState } from "react";
import { KeyboardAvoidingView, Linking, Modal, Platform, Pressable, View } from "react-native";

import { CollabStatus } from "@/components/app/CollabParts";
import { Icon, type IconName } from "@/components/app/Icon";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";
import { useToast, ToastHost } from "@/components/ui/Toast";
import { PLATFORM_LINK_FAILED, type PlatformHome, type PlatformLink, reasonMissing } from "@/lib/platform";
import { call, whatsapp } from "@/lib/screen";
import { problemText, useStore } from "@/lib/store";
import { useThemeColors } from "@/lib/theme";
import { cn } from "@/lib/utils";
import { whatsappNumber } from "@/lib/whatsapp";

/** The addresses of the site's SuperAdmin pages, as the CRM last gave them: kept while the app is open. */
let lastLinks: PlatformHome["links"] | null = null;
export function rememberPlatformLinks(links: PlatformHome["links"]): void {
  lastLinks = links;
}

/** Opens a SuperAdmin page of the site in the browser. The address always comes from the CRM, never from the app. */
export function useOpenPlatformLink(): (link: PlatformLink) => void {
  const { fetchPlatformHome } = useStore();
  const toast = useToast();
  return useCallback(
    (link: PlatformLink) => {
      const failed = () => toast.error(PLATFORM_LINK_FAILED);
      if (lastLinks) {
        Linking.openURL(lastLinks[link]).catch(failed);
        return;
      }
      fetchPlatformHome()
        .then((home) => {
          rememberPlatformLinks(home.links);
          return Linking.openURL(home.links[link]);
        })
        .catch((error: unknown) => toast.error(problemText(error, PLATFORM_LINK_FAILED)));
    },
    [fetchPlatformHome, toast],
  );
}

const PILL: Record<string, string> = { waiting: "primary", good: "success", bad: "danger" };

/** A request's state, in the colour the CRM names for it; a tone the app does not know stays neutral. */
export function PlatformStatus({ label, tone }: { label: string; tone: string }) {
  return <CollabStatus label={label} tone={PILL[tone] ?? "neutral"} />;
}

/** A label and its value on two lines, for a request's details. */
export function PlatformLine({ label, value }: { label: string; value: string }) {
  return (
    <View className="gap-[1px]">
      <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">{label}</Text>
      <Text selectable className="font-ms text-[15px] leading-[21px] text-foreground">
        {value}
      </Text>
    </View>
  );
}

/** What the CRM answered when a request had already been settled by someone else: said in place, not only in a toast. */
export function PlatformNote({ children, tone = "neutral" }: { children: string; tone?: "neutral" | "warning" }) {
  return (
    <View accessibilityRole="alert" className={cn("rounded-[16px] p-[14px]", tone === "warning" ? "bg-[#f5ecd9] dark:bg-[#463b25]" : "bg-secondary")}>
      <Text className={cn("font-ms text-[14px] leading-[20px]", tone === "warning" ? "text-[#7a5a12] dark:text-[#e3c888]" : "text-foreground")}>{children}</Text>
    </View>
  );
}

export interface DecideAsk {
  question: string;
  warning: string | null;
  confirm: string;
  busy: string;
  reasonLabel?: string;
  reasonRequired?: boolean;
  reasonMax?: number;
}

/**
 * The question before an approval or a rejection. Nothing is sent until the administrator confirms, „Renunță” changes
 * nothing, and while the answer is on its way both buttons are off, so a second tap cannot send it again.
 */
export function DecideModal({ ask, busy, onConfirm, onCancel }: { ask: DecideAsk | null; busy: boolean; onConfirm: (reason: string) => void; onCancel: () => void }) {
  // While the sheet fades out its words stay, so it never shows as an empty card.
  const last = useRef<DecideAsk | null>(null);
  if (ask) last.current = ask;
  const shown = last.current;
  const [reason, setReason] = useState("");
  useEffect(() => {
    if (ask) setReason("");
  }, [ask]);
  const withReason = shown?.reasonLabel !== undefined;
  const blocked = busy || (withReason && reasonMissing({ reasonRequired: shown?.reasonRequired === true }, reason));
  return (
    <Modal visible={ask !== null} transparent animationType="fade" onRequestClose={busy ? undefined : onCancel}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"}>
        <View className="flex-1 items-center justify-end p-[20px]">
          <Pressable accessibilityRole="button" accessibilityLabel="Renunță" disabled={busy} className="absolute bottom-0 left-0 right-0 top-0 bg-black/50 dark:bg-black/60" onPress={onCancel} />
          <View accessibilityViewIsModal className="mb-[12px] w-full gap-[12px] rounded-[22px] bg-card p-[18px]" style={{ maxWidth: 480 }}>
            <Text accessibilityRole="header" className="font-mb text-[17px] leading-[24px] text-foreground">
              {shown?.question ?? ""}
            </Text>
            {shown?.warning ? <Text className="font-m text-[14px] leading-[20px] text-muted-foreground">{shown.warning}</Text> : null}
            {withReason ? (
              <View className="gap-[6px]">
                <Text className="font-ms text-[13px] leading-[18px] text-muted-foreground">{shown?.reasonLabel}</Text>
                <Input
                  accessibilityLabel={shown?.reasonLabel}
                  value={reason}
                  onChangeText={setReason}
                  editable={!busy}
                  multiline
                  maxLength={shown?.reasonMax ?? 1000}
                  textAlignVertical="top"
                  className="min-h-[88px] text-[16px] leading-[22px]"
                />
              </View>
            ) : null}
            <Button className="min-h-[52px]" disabled={blocked} accessibilityState={{ disabled: blocked }} style={blocked ? { opacity: 0.5 } : undefined} onPress={() => onConfirm(reason)}>
              {busy ? (shown?.busy ?? "Se trimite…") : (shown?.confirm ?? "")}
            </Button>
            <Button variant="tinted" className="min-h-[48px]" disabled={busy} onPress={onCancel}>
              Renunță
            </Button>
          </View>
        </View>
      </KeyboardAvoidingView>
      {/* Deasupra acestei ferestre, ca mesajele să nu rămână ascunse sub ea. */}
      <ToastHost edge="top" open={ask !== null} />
    </Modal>
  );
}

/** The shape of request cards that are on their way. */
export function RequestsSkeleton({ label }: { label: string }) {
  return (
    <View accessibilityLabel={label} className="gap-[12px]">
      {[0, 1, 2].map((i) => (
        <View key={i} className="gap-[10px] rounded-[20px] bg-card p-[16px]">
          <View className="h-[20px] w-3/5 rounded-full bg-muted" />
          <View className="h-[14px] w-4/5 rounded-full bg-muted" />
          <View className="h-[14px] w-2/5 rounded-full bg-muted" />
        </View>
      ))}
    </View>
  );
}

/** One way to reach a person: its icon above its name, so three stand side by side on a narrow phone. */
function ContactAction({ icon, label, said, onPress }: { icon: IconName; label: string; said: string; onPress: () => void }) {
  const colors = useThemeColors();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={said} onPress={onPress} className="min-h-[60px] flex-1 items-center justify-center gap-[4px] rounded-[14px] bg-secondary px-[6px] py-[8px] active:opacity-70">
      <Icon name={icon} size={20} color={colors.foreground} weight={1.9} />
      <Text className="text-center font-mb text-[13px] leading-[18px] text-foreground">{label}</Text>
    </Pressable>
  );
}

/** Sună, Email and WhatsApp for a contact; each shows only when there is a number or an address for it. */
export function ContactActions({ name, phone, email, none }: { name: string; phone: string | null; email: string | null; none: string }) {
  const toast = useToast();
  const canWrite = Boolean(whatsappNumber(phone));
  if (!phone && !email) return <Text className="font-m text-[14px] leading-[20px] text-muted-foreground">{none}</Text>;
  return (
    <View className="flex-row gap-[8px]">
      {phone ? <ContactAction icon="phone" label="Sună" said={`Sună pe ${name}`} onPress={() => call(phone)} /> : null}
      {email ? <ContactAction icon="mail" label="Email" said={`Scrie un email lui ${name}`} onPress={() => Linking.openURL(`mailto:${email}`).catch(() => toast.error("Aplicația de email nu a putut fi deschisă"))} /> : null}
      {canWrite ? <ContactAction icon="chat" label="WhatsApp" said={`Scrie pe WhatsApp lui ${name}`} onPress={() => void whatsapp(phone).then((opened) => (opened ? undefined : toast.error("WhatsApp nu a putut fi deschis")))} /> : null}
    </View>
  );
}
