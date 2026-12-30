import { useState } from "react";
import { Rise, useRise } from "@/components/app/Rise";
import { Linking, Platform, Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Icon } from "@/components/app/Icon";
import { SwitchPill } from "@/components/app/SwitchPill";
import { TopBar, TopBarTitle } from "@/components/app/TopBar";
import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import { readable } from "@/lib/layout";
import { REMINDERS_DETAIL, REMINDERS_LABEL, REMINDERS_OPEN_SETTINGS, remindersPlate, remindersView } from "@/lib/reminders";
import { reportReminderPermission, setRemindersWanted, useReminderPermission, useRemindersWanted } from "@/lib/reminders-store";
import { brand, useThemeColors } from "@/lib/theme";

/** What the phone tells the agent about, and when. Today: the reminders before viewings, scheduled on this phone. */
export default function NotificationSettingsScreen() {
  const rise = useRise();
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const native = Platform.OS === "ios" || Platform.OS === "android";
  const [asking, setAsking] = useState(false);
  // Only while this screen stays open: the agent has just declined the phone's prompt.
  const [refused, setRefused] = useState(false);
  const reminders = remindersView({ wanted: useRemindersWanted(), native, permission: useReminderPermission(), refused });
  const plate = remindersPlate(reminders, native);

  const switchReminders = (on: boolean) => {
    if (!native) return setRemindersWanted(on);
    setRefused(false);
    if (!on) {
      setRemindersWanted(false);
      // The switch was on, so the reminders module is already loaded.
      import("@/lib/reminders-os").then((os) => os.cancelViewingReminders()).catch(() => undefined);
      return;
    }
    // The only place the phone is asked for permission. Asking alone declares nothing: the reminders module
    // (`reminders-os`) loads only once the choice is saved as on.
    setAsking(true);
    import("@/lib/os/notifications")
      .then((os) => os.askNotificationPermission())
      .then((allowed) => {
        if (!allowed) return setRefused(true);
        reportReminderPermission("granted");
        setRemindersWanted(true);
      })
      .catch(() => toast.show({ message: "Mementourile nu au putut fi pornite" }))
      .finally(() => setAsking(false));
  };

  return (
    <View className="flex-1 bg-background">
      <TopBar icon="notification-settings" title="Setări notificări">
        <TopBarTitle>Setări notificări</TopBarTitle>
      </TopBar>
      <ScrollView contentInsetAdjustmentBehavior="never" contentContainerStyle={[readable, { paddingHorizontal: 20, paddingTop: 12, paddingBottom: insets.bottom + 24, gap: 12 }]}>
        {/* In the dark appearance the plate has an edge; its padding gives the point back, so nothing below moves. */}
        <Rise by={rise} index={0}>
        <View className="flex-row items-center gap-[12px] rounded-[20px] bg-plate px-[16px] py-[14px] dark:border dark:border-border dark:px-[15px] dark:py-[13px]">
          <View className="h-[40px] w-[40px] items-center justify-center rounded-full" style={{ backgroundColor: plate.active ? brand.brass : "rgba(255, 255, 255, 0.12)" }}>
            <Icon name={plate.active ? "check" : "bell"} size={22} color={plate.active ? brand.navy : brand.onPlate} weight={plate.active ? 2.6 : 1.9} />
          </View>
          <View className="min-w-0 flex-1">
            <Text className="font-mb text-[16px] leading-[22px] text-on-plate">{plate.title}</Text>
            <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-on-plate-muted">{plate.detail}</Text>
          </View>
        </View>
        </Rise>

        <Rise by={rise} index={1} style={{ gap: 8 }}>
          <Text accessibilityRole="header" className="mt-[4px] font-mb text-[13px] leading-[18px] text-muted-foreground">
            Ce vrei să primești
          </Text>
          <View className="rounded-[20px] bg-card pl-[14px] pr-[12px]">
            <View className="min-h-[62px] flex-row items-center gap-[12px] py-[8px]">
              <View className="min-w-0 flex-1">
                <Text className="font-mb text-[16px] leading-[21px] text-foreground">{REMINDERS_LABEL}</Text>
                <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">{REMINDERS_DETAIL}</Text>
              </View>
              <SwitchPill label={`${REMINDERS_LABEL}, ${REMINDERS_DETAIL}`} value={reminders.on} disabled={asking} onChange={switchReminders} />
            </View>
          </View>
          {reminders.note ? <Text className="mx-[2px] font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">{reminders.note}</Text> : null}
        </Rise>

        {reminders.settings ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => Linking.openSettings().catch(() => toast.show({ message: "Setările nu au putut fi deschise" }))}
            className="h-[48px] flex-row items-center justify-center gap-[8px] rounded-[14px] bg-secondary active:opacity-80"
          >
            <Icon name="sliders" size={18} color={colors.foreground} weight={2} />
            <Text className="font-mb text-[15px] leading-[20px] text-foreground">{REMINDERS_OPEN_SETTINGS}</Text>
          </Pressable>
        ) : null}
      </ScrollView>
    </View>
  );
}
