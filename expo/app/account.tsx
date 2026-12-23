import { SymbolView } from "expo-symbols";
import { useState } from "react";
import { Linking, Platform, Pressable, ScrollView, Switch, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Avatar } from "@/components/app/Avatar";
import { LoadError } from "@/components/app/LoadError";
import { SectionTitle } from "@/components/app/SectionTitle";
import { SegmentedControl } from "@/components/native";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import { getMobileLinks } from "@/lib/api.gen";
import { APPEARANCE_HINT, APPEARANCE_OPTIONS } from "@/lib/appearance";
import { setAppearance, useAppearance } from "@/lib/appearance-store";
import { readable } from "@/lib/layout";
import { REMINDERS_DETAIL, REMINDERS_LABEL, REMINDERS_OPEN_SETTINGS, REMINDERS_SECTION, remindersView } from "@/lib/reminders";
import { reportReminderPermission, setRemindersWanted, useReminderPermission, useRemindersWanted } from "@/lib/reminders-store";
import { useStore } from "@/lib/store";
import { signOut } from "@/lib/supabase-auth";
import { symbolProps } from "@/lib/symbols";
import { radius, space, useThemeColors } from "@/lib/theme";

export default function AccountScreen() {
  const store = useStore();
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const [leaving, setLeaving] = useState(false);
  const appearance = useAppearance();
  const profile = store.profile;
  const native = Platform.OS === "ios" || Platform.OS === "android";
  const [asking, setAsking] = useState(false);
  // Only while this screen stays open: the agent has just declined the phone's prompt.
  const [refused, setRefused] = useState(false);
  const reminders = remindersView({ wanted: useRemindersWanted(), native, permission: useReminderPermission(), refused });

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

  const open = (pick: "webAppUrl" | "privacyUrl") => {
    getMobileLinks()
      .then((links) => Linking.openURL(links[pick]))
      .catch(() => toast.show({ message: "Pagina nu a putut fi deschisă" }));
  };

  const leave = () => {
    setLeaving(true);
    signOut().catch(() => {
      setLeaving(false);
      toast.show({ message: "Nu am putut ieși din cont" });
    });
  };

  return (
    <ScrollView
      className="flex-1 bg-background"
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={[readable, { paddingHorizontal: space.margin, paddingTop: space.stack, paddingBottom: insets.bottom + space.group }]}
    >
      {profile ? (
        <View className="flex-row items-center gap-inset bg-plate p-inset" style={{ borderRadius: radius.hero }}>
          <Avatar name={profile.name} size={56} />
          <View className="flex-1">
            <Text className="font-mx text-[22px] leading-[28px] tracking-tight text-on-plate">{profile.name}</Text>
            {profile.agencyName ? <Text className="font-m text-[15px] leading-[20px] text-on-plate-muted">{profile.agencyName}</Text> : null}
            {profile.email ? <Text className="font-m text-[15px] leading-[20px] text-on-plate-muted">{profile.email}</Text> : null}
          </View>
        </View>
      ) : store.problem ? (
        <View className="-mx-margin">
          <LoadError message={store.problem} onRetry={store.state === "error" ? store.reload : undefined} />
        </View>
      ) : null}

      <SectionTitle className="mt-group">Aspect</SectionTitle>
      <SegmentedControl options={APPEARANCE_OPTIONS} value={appearance} onChange={setAppearance} />
      <Text className="mt-stack font-m text-[13px] leading-[18px] text-muted-foreground">{APPEARANCE_HINT}</Text>

      <SectionTitle className="mt-group">{REMINDERS_SECTION}</SectionTitle>
      <View className="rounded-card bg-card px-inset py-item">
        <View className="min-h-[44px] flex-row items-center gap-item">
          <View className="flex-1">
            <Text className="font-ms text-[17px] leading-[22px]">{REMINDERS_LABEL}</Text>
            <Text className="font-m text-[13px] leading-[18px] text-muted-foreground">{REMINDERS_DETAIL}</Text>
          </View>
          <Switch accessibilityLabel={`${REMINDERS_LABEL}, ${REMINDERS_DETAIL}`} value={reminders.on} disabled={asking} trackColor={{ true: colors.primary }} onValueChange={switchReminders} />
        </View>
      </View>
      {reminders.note ? <Text className="mt-stack font-m text-[13px] leading-[18px] text-muted-foreground">{reminders.note}</Text> : null}
      {reminders.settings ? (
        <Button variant="tinted" className="mt-stack min-h-[48px]" onPress={() => Linking.openSettings().catch(() => toast.show({ message: "Setările nu au putut fi deschise" }))}>
          {REMINDERS_OPEN_SETTINGS}
        </Button>
      ) : null}

      <SectionTitle className="mt-group">Habitoo pe web</SectionTitle>
      <View className="overflow-hidden rounded-card bg-card">
        <Pressable accessibilityRole="link" onPress={() => open("webAppUrl")} className="min-h-[52px] flex-row items-center justify-between px-inset active:bg-secondary">
          <Text className="flex-1 font-ms">Deschide Habitoo în browser</Text>
          <SymbolView {...symbolProps("chevron.right")} size={14} tintColor={colors.mutedForeground} />
        </Pressable>
        <View className="ml-inset h-hairline bg-border" />
        <Pressable accessibilityRole="link" onPress={() => open("privacyUrl")} className="min-h-[52px] flex-row items-center justify-between px-inset active:bg-secondary">
          <Text className="flex-1 font-ms">Politica de confidențialitate</Text>
          <SymbolView {...symbolProps("chevron.right")} size={14} tintColor={colors.mutedForeground} />
        </Pressable>
      </View>

      <Button variant="tinted" className="mt-group min-h-[52px]" onPress={leave} disabled={leaving}>
        {leaving ? "Se închide sesiunea…" : "Ieși din cont"}
      </Button>
    </ScrollView>
  );
}
