import { useEffect, useRef, useState } from "react";
import { KeyboardAvoidingView, Linking, Modal, Platform, Pressable, View } from "react-native";

import { Icon } from "@/components/app/Icon";
import { PlatformLine } from "@/components/app/PlatformParts";
import { SwitchPill } from "@/components/app/SwitchPill";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";
import { ToastHost, useToast } from "@/components/ui/Toast";
import { PLATFORM_LINK_FAILED } from "@/lib/platform";
import { typedOk } from "@/lib/platform-control";
import { useThemeColors } from "@/lib/theme";
import { cn } from "@/lib/utils";

// The pieces the administrator's SA1 screens share: the question before an action, a row that starts one, a switch
// with its explanation and the pages that stay on the site. Every word shown comes written by the CRM.

export interface ControlAsk {
  question: string;
  warning: string | null;
  confirm: string;
  busy: string;
}

/** What the administrator must write before confirming: a reason within limits, or a word typed exactly. */
export type AskText = { kind: "reason"; label: string; hint: string; min: number; max: number } | { kind: "word"; word: string };

/**
 * The question before an action, with the agency's or the person's name written by the CRM. Nothing is sent until the
 * administrator confirms, „Renunță” changes nothing, and while the answer is on its way both buttons are off.
 */
export function AskSheet({ ask, busy, danger, text, onConfirm, onCancel }: { ask: ControlAsk | null; busy: boolean; danger?: boolean; text?: AskText | null; onConfirm: (typed: string) => void; onCancel: () => void }) {
  // While the sheet fades out its words stay, so it never shows as an empty card.
  const last = useRef<{ ask: ControlAsk; danger: boolean; text: AskText | null } | null>(null);
  if (ask) last.current = { ask, danger: danger === true, text: text ?? null };
  const shown = last.current;
  const [typed, setTyped] = useState("");
  useEffect(() => {
    if (ask) setTyped("");
  }, [ask]);
  const needs = shown?.text ?? null;
  const length = typed.trim().length;
  const blocked = busy || (needs?.kind === "reason" ? length < needs.min || length > needs.max : needs?.kind === "word" ? !typedOk(needs.word, typed) : false);
  return (
    <Modal visible={ask !== null} transparent animationType="fade" onRequestClose={busy ? undefined : onCancel}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"}>
        <View className="flex-1 items-center justify-end p-[20px]">
          <Pressable accessibilityRole="button" accessibilityLabel="Renunță" disabled={busy} className="absolute bottom-0 left-0 right-0 top-0 bg-black/50 dark:bg-black/60" onPress={onCancel} />
          <View accessibilityViewIsModal className="mb-[12px] w-full gap-[12px] rounded-[22px] bg-card p-[18px]" style={{ maxWidth: 480 }}>
            <Text accessibilityRole="header" className="font-mb text-[17px] leading-[24px] text-foreground">
              {shown?.ask.question ?? ""}
            </Text>
            {shown?.ask.warning ? <Text className="font-m text-[14px] leading-[20px] text-muted-foreground">{shown.ask.warning}</Text> : null}
            {needs ? (
              <View className="gap-[6px]">
                <Text className="font-ms text-[13px] leading-[18px] text-muted-foreground">{needs.kind === "reason" ? needs.label : `Scrie ${needs.word}`}</Text>
                <Input
                  accessibilityLabel={needs.kind === "reason" ? needs.label : `Scrie ${needs.word} ca să confirmi`}
                  value={typed}
                  onChangeText={setTyped}
                  editable={!busy}
                  multiline={needs.kind === "reason"}
                  autoCapitalize={needs.kind === "word" ? "characters" : "sentences"}
                  autoCorrect={needs.kind === "reason"}
                  maxLength={needs.kind === "reason" ? needs.max : 20}
                  textAlignVertical="top"
                  className={needs.kind === "reason" ? "min-h-[88px] text-[16px] leading-[22px]" : "min-h-[48px] text-[16px] leading-[22px]"}
                />
                {needs.kind === "reason" ? <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">{needs.hint}</Text> : null}
              </View>
            ) : null}
            {shown?.danger ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={busy ? shown.ask.busy : shown.ask.confirm}
                accessibilityState={{ disabled: blocked }}
                disabled={blocked}
                onPress={() => onConfirm(typed)}
                className="min-h-[52px] items-center justify-center rounded-control bg-destructive px-4 active:opacity-80"
                style={blocked ? { opacity: 0.5 } : undefined}
              >
                <Text className="text-center font-mb text-[16px] leading-[22px] text-destructive-foreground">{busy ? shown.ask.busy : shown.ask.confirm}</Text>
              </Pressable>
            ) : (
              <Button className="min-h-[52px]" disabled={blocked} accessibilityState={{ disabled: blocked }} style={blocked ? { opacity: 0.5 } : undefined} onPress={() => onConfirm(typed)}>
                {busy ? (shown?.ask.busy ?? "Se trimite…") : (shown?.ask.confirm ?? "")}
              </Button>
            )}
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

/** A row that starts an action or opens a screen. With a `refusal` it cannot be pressed and says why. */
export function ActionRow({ label, detail, danger, refusal, disabled, first, onPress }: { label: string; detail?: string | null; danger?: boolean; refusal?: string | null; disabled?: boolean; first?: boolean; onPress: () => void }) {
  const colors = useThemeColors();
  const off = disabled === true || Boolean(refusal);
  return (
    <View>
      {first ? null : <View className="h-[1px] bg-border" />}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={refusal ? `${label}. ${refusal}` : detail ? `${label}, ${detail}` : label}
        accessibilityState={{ disabled: off }}
        disabled={off}
        onPress={onPress}
        className="min-h-[52px] flex-row items-center gap-[12px] py-[8px] active:opacity-70"
      >
        <View className="min-w-0 flex-1 gap-[2px]">
          <Text className={cn("font-mb text-[16px] leading-[22px]", refusal ? "text-muted-foreground" : danger ? "text-destructive" : "text-foreground")}>{label}</Text>
          {refusal || detail ? <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">{refusal ?? detail}</Text> : null}
        </View>
        {refusal ? null : <Icon name="right" size={16} color={colors.mutedForeground} weight={2} />}
      </Pressable>
    </View>
  );
}

/** A switch with what it does written under its name. */
export function SwitchRow({ label, detail, value, disabled, first, onChange }: { label: string; detail: string; value: boolean; disabled?: boolean; first?: boolean; onChange: () => void }) {
  return (
    <View>
      {first ? null : <View className="h-[1px] bg-border" />}
      <View className="flex-row items-center gap-[12px] py-[10px]">
        <View className="min-w-0 flex-1 gap-[2px]">
          <Text className="font-mb text-[16px] leading-[22px] text-foreground">{label}</Text>
          <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">{detail}</Text>
        </View>
        <SwitchPill value={value} label={label} disabled={disabled} onChange={onChange} />
      </View>
    </View>
  );
}

/** What stays on the site, said in the CRM's words, with the button that opens that page in the browser. */
export function SiteLinks({ links }: { links: readonly { label: string; note: string; url: string }[] }) {
  const toast = useToast();
  return (
    <View className="gap-[12px]">
      {links.map((link) => (
        <View key={link.label} className="gap-[8px]">
          <Text className="font-m text-[14px] leading-[20px] text-muted-foreground">{link.note}</Text>
          <Button variant="tinted" className="min-h-[48px]" accessibilityLabel={`${link.label}, se deschide în browser`} onPress={() => Linking.openURL(link.url).catch(() => toast.error(PLATFORM_LINK_FAILED))}>
            {link.label}
          </Button>
        </View>
      ))}
    </View>
  );
}

/** Labels with their values, one under another. */
export function Lines({ lines }: { lines: readonly { label: string; value: string }[] }) {
  return (
    <View className="gap-[10px]">
      {lines.map((line) => (
        <PlatformLine key={line.label} label={line.label} value={line.value} />
      ))}
    </View>
  );
}

/** Short facts side by side, wrapping: what a deletion would take with it, the marks of an agency. */
export function Chips({ chips }: { chips: readonly string[] }) {
  return (
    <View className="flex-row flex-wrap gap-[6px]">
      {chips.map((chip) => (
        <View key={chip} className="min-h-[28px] justify-center rounded-full bg-secondary px-[12px]">
          <Text className="font-ms text-[13px] leading-[18px] text-foreground">{chip}</Text>
        </View>
      ))}
    </View>
  );
}
