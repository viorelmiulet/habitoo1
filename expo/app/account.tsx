import { router } from "expo-router";
import { useState } from "react";
import { Linking, Platform, Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Avatar } from "@/components/app/Avatar";
import { Icon, type IconName } from "@/components/app/Icon";
import { LoadError } from "@/components/app/LoadError";
import { Segments } from "@/components/app/Segments";
import { TopBar, TopBarTitle } from "@/components/app/TopBar";
import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import { getMobileLinks } from "@/lib/api.gen";
import { ACCOUNT_DELETION, accountDeletionShown } from "@/lib/account-deletion";
import { AI_CONSENT_ROW, AI_CONSENT_ROW_VALUE } from "@/lib/ai-consent";
import { useAiConsentKnown } from "@/lib/ai-consent-gate";
import { APPEARANCE_HINT, APPEARANCE_OPTIONS } from "@/lib/appearance";
import { setAppearance, useAppearance } from "@/lib/appearance-store";
import { readable } from "@/lib/layout";
import { REMINDERS_SECTION, remindersPlate, remindersView } from "@/lib/reminders";
import { useReminderPermission, useRemindersWanted } from "@/lib/reminders-store";
import { useStore } from "@/lib/store";
import { leaveThisPhone } from "@/lib/sign-in-gate";
import { PLATFORM_NAME } from "@/lib/platform";
import { SOCIAL_CHANNELS, SOCIAL_FOLLOW_LABEL, socialChannelLabel } from "@/lib/social-channels";
import { useWorkspace } from "@/lib/use-workspace";
import { canSwitchWorkspace, SWITCH_FAILED, switchRow } from "@/lib/workspace";
import { useThemeColors } from "@/lib/theme";
import { HABI_MINE, habiLookName } from "@/lib/habi-look";
import { tourCopy, tourForAccount } from "@/lib/habi-tour";
import { askForTour } from "@/lib/habi-tour-store";
import { useMyHabi } from "@/lib/habi-look-store";
import { useHabiNamed } from "@/lib/use-habi-name";
import { useHabiRoom } from "@/lib/habi-bubble-store";

/** A small name above a group, as the model writes them. */
function GroupLabel({ children }: { children: string }) {
  return (
    <Text accessibilityRole="header" className="mt-[6px] font-mb text-[13px] leading-[18px] text-muted-foreground">
      {children}
    </Text>
  );
}

export default function AccountScreen() {
  // The last row can be scrolled above Habi's bubble.
  const habiRoom = useHabiRoom();
  const store = useStore();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const [leaving, setLeaving] = useState(false);
  const appearance = useAppearance();
  const profile = store.profile;
  // A platform administrator who also has an agency passes between the two here; the choice stays on the phone.
  const workspace = useWorkspace();
  const passing = canSwitchWorkspace(profile) ? switchRow(workspace, profile?.agencyName) : null;
  const affiliation = workspace === "platform" ? PLATFORM_NAME : profile?.agencyName;
  const [passingNow, setPassingNow] = useState(false);
  const pass = () => {
    if (!profile || passingNow) return;
    setPassingNow(true);
    // The CRM changes the space of this session; only then does the other interface open, on Acasă, with its own data.
    store
      .switchWorkspace(workspace === "platform" ? "agency" : "platform")
      .then(() => router.dismissTo("/"))
      .catch(() => toast.error(SWITCH_FAILED))
      .finally(() => setPassingNow(false));
  };
  // „Asistentul meu”: for an agency account, once the CRM has told the phone about the choice.
  const habi = useMyHabi(profile?.userId);
  const named = useHabiNamed();
  // What the CRM last said about the agreement for AI; unknown until the screen or a function with AI asked.
  const consent = useAiConsentKnown();
  const native = Platform.OS === "ios" || Platform.OS === "android";
  const reminders = remindersPlate(remindersView({ wanted: useRemindersWanted(), native, permission: useReminderPermission() }), native);

  const open = (pick: "webAppUrl" | "privacyUrl") => {
    getMobileLinks()
      .then((links) => Linking.openURL(links[pick]))
      .catch(() => toast.error("Pagina nu a putut fi deschisă"));
  };

  const leave = () => {
    setLeaving(true);
    leaveThisPhone().catch(() => {
      setLeaving(false);
      toast.error("Nu am putut ieși din cont");
    });
  };

  return (
    <View className="flex-1 bg-background">
      <TopBar>
        <TopBarTitle>Cont</TopBarTitle>
      </TopBar>
      <ScrollView contentInsetAdjustmentBehavior="never" contentContainerStyle={[readable, { paddingHorizontal: 20, paddingTop: 12, paddingBottom: insets.bottom + 24 + habiRoom, gap: 12 }]}>
        {profile ? (
          <View className="flex-row items-center gap-[14px] rounded-[24px] border border-plate bg-plate p-[16px] dark:border-border">
            <Avatar name={profile.name} size={56} tone="brass" />
            <View className="min-w-0 flex-1">
              <Text className="font-mx tracking-[-0.5px] text-[20px] leading-[26px] text-on-plate" numberOfLines={2}>
                {profile.name}
              </Text>
              {affiliation ? (
                <Text className="font-m text-[14px] leading-[20px] text-on-plate-muted" numberOfLines={1}>
                  {affiliation}
                </Text>
              ) : null}
              {profile.email ? (
                <Text className="font-m text-[14px] leading-[20px] text-on-plate-muted" numberOfLines={1}>
                  {profile.email}
                </Text>
              ) : null}
            </View>
          </View>
        ) : store.problem ? (
          <View className="mx-[-20px]">
            <LoadError message={store.problem} onRetry={store.state === "error" ? store.reload : undefined} />
          </View>
        ) : null}

        <View className="gap-[8px]">
          <GroupLabel>Aspect</GroupLabel>
          <View className="gap-[8px] rounded-[20px] bg-card p-[12px]">
            <Segments label="Tema aplicației" radio ground="card" options={APPEARANCE_OPTIONS} value={appearance} onChange={setAppearance} />
            <Text className="mx-[2px] font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">{APPEARANCE_HINT}</Text>
          </View>
        </View>

        <View className="gap-[8px]">
          <GroupLabel>Setări</GroupLabel>
          <View className="overflow-hidden rounded-[20px] bg-card pl-[14px] pr-[12px]">
            {passing ? (
              <>
                <SettingRow icon="building" label={passing.label} said={passing.said} onPress={pass} />
                <View className="ml-[48px] h-[1px] bg-border" />
              </>
            ) : null}
            {workspace === "agency" && habi.known ? (
              <>
                <SettingRow icon="sparkles" label={HABI_MINE} value={habiLookName(habi.look)} onPress={() => router.push("/my-habi")} />
                <View className="ml-[48px] h-[1px] bg-border" />
              </>
            ) : null}
            {profile && tourForAccount(workspace, profile.isPlatformAdmin) ? (
              <>
                {/* Acasă comes back in front, and the tour opens on it. */}
                <SettingRow
                  icon="sparkles"
                  label={named(tourCopy.menu)}
                  onPress={() => {
                    askForTour();
                    router.dismissTo("/");
                  }}
                />
                <View className="ml-[48px] h-[1px] bg-border" />
              </>
            ) : null}
            <SettingRow icon="bell" label={REMINDERS_SECTION} value={reminders.active ? "Pornite" : "Oprite"} onPress={() => router.push("/notification-settings")} />
            <View className="ml-[48px] h-[1px] bg-border" />
            <SettingRow icon="globe" label="Deschide Habitoo în browser" link onPress={() => open("webAppUrl")} />
            <View className="ml-[48px] h-[1px] bg-border" />
            {workspace === "agency" ? (
              <>
                <SettingRow icon="sparkles" label={AI_CONSENT_ROW} {...(consent ? { value: consent.accepted ? AI_CONSENT_ROW_VALUE.given : AI_CONSENT_ROW_VALUE.missing } : {})} onPress={() => router.push("/ai-consent")} />
                <View className="ml-[48px] h-[1px] bg-border" />
              </>
            ) : null}
            <SettingRow icon="lock" label="Politica de confidențialitate" link onPress={() => open("privacyUrl")} />
            {accountDeletionShown(Platform.OS) ? (
              <>
                <View className="ml-[48px] h-[1px] bg-border" />
                <SettingRow icon="lock" label={ACCOUNT_DELETION.row} onPress={() => router.push("/delete-account")} />
              </>
            ) : null}
          </View>
        </View>

        <View className="gap-[8px]">
          <GroupLabel>{SOCIAL_FOLLOW_LABEL}</GroupLabel>
          <View className="overflow-hidden rounded-[20px] bg-card pl-[14px] pr-[12px]">
            {SOCIAL_CHANNELS.map((channel, i) => (
              <View key={channel.key}>
                {i > 0 ? <View className="ml-[48px] h-[1px] bg-border" /> : null}
                {/* The phone opens the page in the channel's own app when it is installed, else in the browser. */}
                <SettingRow
                  icon="globe"
                  label={channel.name}
                  said={socialChannelLabel(channel)}
                  link
                  onPress={() => {
                    Linking.openURL(channel.url).catch(() => toast.error("Pagina nu a putut fi deschisă"));
                  }}
                />
              </View>
            ))}
          </View>
        </View>

        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: leaving }}
          disabled={leaving}
          onPress={leave}
          className="mt-[6px] h-[52px] items-center justify-center rounded-[16px] bg-secondary active:opacity-80"
        >
          <Text className="font-mb text-[16px] leading-[22px] text-foreground">{leaving ? "Se închide sesiunea…" : "Ieși din cont"}</Text>
        </Pressable>
      </ScrollView>
    </View>
  );
}

/** One row of the settings card: a round icon, the name, what it is set to, and a chevron. */
function SettingRow({ icon, label, value, said, link, onPress }: { icon: IconName; label: string; value?: string; /** What a screen reader says, when it is more than the label. */ said?: string; link?: boolean; onPress: () => void }) {
  const colors = useThemeColors();
  return (
    <Pressable
      accessibilityRole={link ? "link" : "button"}
      accessibilityLabel={said ?? (value ? `${label}, ${value}` : label)}
      onPress={onPress}
      className="min-h-[56px] flex-row items-center gap-[12px] active:opacity-70"
    >
      <View className="h-[36px] w-[36px] items-center justify-center rounded-full bg-secondary">
        <Icon name={icon} size={18} color={colors.foreground} weight={1.9} />
      </View>
      <Text className="flex-1 font-mb text-[16px] leading-[22px] text-foreground" numberOfLines={1}>
        {label}
      </Text>
      {value ? <Text className="font-ms text-[14px] leading-[19px] text-muted-foreground">{value}</Text> : null}
      <Icon name="right" size={16} color={colors.mutedForeground} weight={2} />
    </Pressable>
  );
}
