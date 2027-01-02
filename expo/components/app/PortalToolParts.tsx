import { useEffect, useRef, useState } from "react";
import { Modal, Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Icon } from "@/components/app/Icon";
import { PlatformLine, PlatformStatus } from "@/components/app/PlatformParts";
import { ActionRow, SwitchRow } from "@/components/app/PlatformControlParts";
import { PortalLogos } from "@/components/app/PortalLogos";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { ToastHost, useToast } from "@/components/ui/Toast";
import { TOOL_TEXT, type ToolItem, type ToolRow, type ToolSecret, type ToolView, canRevoke } from "@/lib/portal-tools";
import { canGuardScreen, guardScreen } from "@/lib/screen-guard";
import { copyText } from "@/lib/share-files";
import { useThemeColors } from "@/lib/theme";
import { cn } from "@/lib/utils";

// The pieces the administrator's portal tools share (SA2): a row of a section, a row of a list and the window that
// shows a new key once. Every word of a row comes written by the CRM.

/**
 * A new key, shown once. The key is only what this window was given: it is drawn, it can be copied, and when the
 * window closes the screen that held it forgets it. Nothing here writes it to storage, to a log or to a notification.
 * While it is open, screenshots are blocked where the phone allows; it closes only from its own button.
 */
export function SecretSheet({ secret, onClose }: { secret: ToolSecret | null; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const [copied, setCopied] = useState(false);
  const open = secret !== null;
  useEffect(() => {
    if (!open) return;
    setCopied(false);
    void guardScreen(true);
    return () => void guardScreen(false);
  }, [open]);
  if (!secret) return null;
  const copy = () =>
    copyText(secret.value).then((done) => {
      if (done) setCopied(true);
      else toast.error(TOOL_TEXT.copyFailed);
    });
  return (
    <Modal visible transparent animationType="fade" onRequestClose={() => undefined}>
      <View className="flex-1 items-center justify-end bg-black/60 p-[20px]">
        <View accessibilityViewIsModal className="w-full gap-[12px] rounded-[22px] bg-card p-[18px]" style={{ maxWidth: 480, marginBottom: insets.bottom + 12, maxHeight: "88%" }}>
          <Text accessibilityRole="header" className="font-mb text-[18px] leading-[24px] text-foreground">
            {secret.title}
          </Text>
          <View accessibilityRole="alert" className="rounded-[14px] bg-[#f5ecd9] p-[12px] dark:bg-[#463b25]">
            <Text className="font-mb text-[15px] leading-[21px] text-[#7a5a12] dark:text-[#e3c888]">{secret.warning}</Text>
            {secret.note ? <Text className="font-m text-[14px] leading-[20px] text-[#7a5a12] dark:text-[#e3c888]">{secret.note}</Text> : null}
          </View>
          <ScrollView style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 10 }}>
            <View className="rounded-[14px] bg-secondary p-[12px]">
              <Text selectable accessibilityLabel="Cheia nouă" className="font-ms text-[15px] leading-[22px] text-foreground" style={{ fontVariant: ["tabular-nums"] }}>
                {secret.value}
              </Text>
            </View>
            {secret.extra.map((entry) => (
              <PlatformLine key={entry.label} label={entry.label} value={entry.value} />
            ))}
            {canGuardScreen ? <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">{TOOL_TEXT.guarded}</Text> : null}
          </ScrollView>
          <Button className="min-h-[52px]" accessibilityLabel={copied ? secret.copied : secret.copy} onPress={copy}>
            {copied ? secret.copied : secret.copy}
          </Button>
          <Button variant="tinted" className="min-h-[48px]" onPress={onClose}>
            {secret.close}
          </Button>
        </View>
      </View>
      <ToastHost edge="top" open />
    </Modal>
  );
}

/** One row of a section, by its kind. `busy` turns the buttons off while an answer is on its way. */
export function ToolItemRow({ item, first, busy, onAct, onOpen }: { item: ToolItem; first: boolean; busy: boolean; onAct: (item: ToolItem) => void; onOpen: (item: ToolItem) => void }) {
  const toast = useToast();
  const line = first ? null : <View className="h-[1px] bg-border" />;
  if (item.kind === "switch") return <SwitchRow first={first} label={item.label} detail={item.detail ?? ""} value={item.on} disabled={busy || Boolean(item.refusal)} onChange={() => onAct(item)} />;
  if (item.kind === "action") return <ActionRow first={first} label={item.label} detail={item.detail} danger={item.danger} refusal={item.refusal} disabled={busy} onPress={() => onAct(item)} />;
  if (item.kind === "open") return <ActionRow first={first} label={item.label} detail={item.detail} disabled={busy} onPress={() => onOpen(item)} />;
  // The text of a message or of a section: the content itself, in full, selectable.
  if (item.kind === "body")
    return (
      <View>
        {line}
        <Text selectable className="py-[10px] font-m text-[15px] leading-[22px] text-foreground">
          {item.label}
        </Text>
      </View>
    );
  if (item.kind === "text")
    return (
      <View>
        {line}
        <Text accessibilityRole={item.danger ? "alert" : undefined} className={cn("py-[10px] font-m text-[14px] leading-[20px]", item.danger ? "text-destructive" : "text-muted-foreground")}>
          {item.label}
        </Text>
      </View>
    );
  if (item.kind === "copy")
    return (
      <View>
        {line}
        <View className="gap-[8px] py-[10px]">
          <PlatformLine label={item.label} value={item.value ?? ""} />
          <Button variant="tinted" className="min-h-[44px]" accessibilityLabel={`${TOOL_TEXT.copy}: ${item.label}`} onPress={() => copyText(item.value ?? "").then((done) => (done ? toast.show({ message: TOOL_TEXT.copied }) : toast.error(TOOL_TEXT.copyFailed)))}>
            {TOOL_TEXT.copy}
          </Button>
        </View>
      </View>
    );
  if (item.kind === "key")
    return (
      <View>
        {line}
        <View className="flex-row items-center gap-[12px] py-[10px]">
          <View className="min-w-0 flex-1 gap-[2px]">
            <Text className="font-mb text-[15px] leading-[21px] text-foreground" style={{ fontVariant: ["tabular-nums"] }}>
              {item.label}
            </Text>
            {item.detail ? <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">{item.detail}</Text> : null}
          </View>
          {canRevoke(item) ? (
            <Pressable accessibilityRole="button" accessibilityLabel={`${TOOL_TEXT.revoke} ${item.label}`} disabled={busy} onPress={() => onAct(item)} className="min-h-[44px] min-w-[44px] items-center justify-center rounded-full bg-secondary px-[16px] active:opacity-70">
              <Text className="font-mb text-[14px] leading-[20px] text-destructive">{TOOL_TEXT.revoke}</Text>
            </Pressable>
          ) : null}
        </View>
      </View>
    );
  return (
    <View>
      {line}
      <View className="py-[10px]">
        <PlatformLine label={item.label} value={item.value ?? ""} />
      </View>
    </View>
  );
}

/** The logo of a portal, or its initials on a quiet tile. */
export function ToolLogo({ logo, size = 40 }: { logo: NonNullable<ToolView["logo"]>; size?: number }) {
  return <PortalLogos logos={logo.uri ? [logo.uri] : []} initials={logo.initials} size={size} />;
}

/** One row of a list: a portal, an agency, a journal entry. Its details open in place; a row that leads somewhere has the chevron. */
export function ToolRowCard({ row, onOpen }: { row: ToolRow; onOpen: (row: ToolRow) => void }) {
  const colors = useThemeColors();
  const [open, setOpen] = useState(false);
  const last = useRef(row.id);
  if (last.current !== row.id) {
    last.current = row.id;
    if (open) setOpen(false);
  }
  const body = (
    <View className="flex-row items-center gap-[12px]">
      {row.logo ? <ToolLogo logo={row.logo} /> : null}
      <View className="min-w-0 flex-1 gap-[3px]">
        <View className="flex-row items-start gap-[8px]">
          <Text accessibilityRole="header" className="min-w-0 flex-1 font-mx text-[16px] leading-[22px] text-foreground">
            {row.title}
          </Text>
          {row.badge ? <PlatformStatus label={row.badge.label} tone={row.badge.tone} /> : null}
        </View>
        {row.lines.map((line, index) => (
          <Text key={`${index}-${line}`} className="font-m text-[14px] leading-[20px] text-muted-foreground">
            {line}
          </Text>
        ))}
      </View>
      {row.open ? <Icon name="right" size={16} color={colors.mutedForeground} weight={2} /> : null}
    </View>
  );
  return (
    <View className="gap-[10px] rounded-[20px] bg-card p-[16px]">
      {row.open ? (
        <Pressable accessibilityRole="button" accessibilityLabel={`${row.title}${row.badge ? `, ${row.badge.label}` : ""}. Deschide`} onPress={() => onOpen(row)} className="min-h-[44px] justify-center active:opacity-70">
          {body}
        </Pressable>
      ) : (
        body
      )}
      {row.more.length > 0 ? (
        <>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ expanded: open }}
            accessibilityLabel={`${open ? TOOL_TEXT.less : TOOL_TEXT.more}: ${row.title}`}
            onPress={() => setOpen((before) => !before)}
            className="min-h-[44px] flex-row items-center gap-[8px] border-t border-border pt-[8px] active:opacity-70"
          >
            <Text className="flex-1 font-ms text-[14px] leading-[20px] text-foreground">{open ? TOOL_TEXT.less : TOOL_TEXT.more}</Text>
            <View style={{ transform: [{ rotate: open ? "-90deg" : "90deg" }] }}>
              <Icon name="right" size={16} color={colors.mutedForeground} weight={2} />
            </View>
          </Pressable>
          {open ? (
            <View className="gap-[10px]">
              {row.more.map((line) => (
                <PlatformLine key={line.label} label={line.label} value={line.value} />
              ))}
            </View>
          ) : null}
        </>
      ) : null}
    </View>
  );
}
