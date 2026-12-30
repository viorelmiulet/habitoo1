import { usePathname } from "expo-router";
import { useEffect, useState } from "react";
import { BackHandler, Platform, ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Habi } from "@/components/app/Habi";
import { HabiButton, HabiPicker } from "@/components/app/HabiPicker";
import { Text } from "@/components/ui/Text";
import { ToastLift, useToast } from "@/components/ui/Toast";
import { HABI_CHOOSE_HINT, HABI_CHOOSE_LATER, HABI_CHOOSE_RANDOM, HABI_CHOOSE_TITLE, HABI_CHOOSE_YES, HABI_SAVE_ERROR, HABI_SAYS, HABI_STANDARD, type HabiLook, type HabiState, mustChooseHabi, randomHabiLook } from "@/lib/habi-look";
import { celebrateHabi, useLaunch, useMyHabi } from "@/lib/habi-look-store";
import { READABLE_WIDTH } from "@/lib/layout";
import { useRemindersWanted } from "@/lib/reminders-store";
import { useStore } from "@/lib/store";
import { useWorkspace } from "@/lib/use-workspace";

const SIDE = 16;

/**
 * „Alege-ți asistentul”, once per account, in front of Acasă: the rule is `mustChooseHabi` (lib/habi-look.ts). Once
 * it is on screen it stays until answered; every way out (a choice, „Îl aleg mai târziu”, the back button, a save
 * that fails) leads to Acasă and it is not asked again.
 */
export function ChooseHabiGate({ signedIn }: { signedIn: boolean }) {
  const store = useStore();
  const pathname = usePathname();
  const workspace = useWorkspace();
  const launch = useLaunch();
  const remindersOn = useRemindersWanted();
  const profile = store.profile;
  const userId = signedIn ? profile?.userId : undefined;
  const habi = useMyHabi(userId);
  const [assistantOn, setAssistantOn] = useState<boolean | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const { fetchAiOverview } = store;

  // Asked only when the screen could appear; without internet there is no answer and the app goes on without it.
  const candidate = Boolean(userId) && habi.known && !habi.asked && workspace === "agency";
  useEffect(() => {
    setAssistantOn(null);
    if (!candidate) return;
    let live = true;
    fetchAiOverview()
      .then((answer) => {
        if (live) setAssistantOn(answer.assistantEnabled === true);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [candidate, userId, fetchAiOverview]);

  // Notifications reach the app only on a phone with reminders on; elsewhere there is nothing to wait for.
  const native = Platform.OS === "ios" || Platform.OS === "android";
  const must = mustChooseHabi({
    habi,
    workspace,
    hasAgency: profile?.hasAgency ?? Boolean(profile?.agencyName),
    assistantOn,
    openedFromNotification: launch.fromNotification,
    launchChecked: !(native && remindersOn) || launch.checked,
    pathname,
  });
  useEffect(() => {
    if (must && userId) setOpen(userId);
  }, [must, userId]);

  if (!userId || open !== userId) return null;
  return <ChooseHabi onDone={() => setOpen(null)} />;
}

function ChooseHabi({ onDone }: { onDone: () => void }) {
  const store = useStore();
  const toast = useToast();
  const insets = useSafeAreaInsets();
  const { width: windowWidth } = useWindowDimensions();
  const width = Math.min(windowWidth, READABLE_WIDTH) - SIDE * 2;
  const [look, setLook] = useState<HabiLook>(HABI_STANDARD);
  const [state, setState] = useState<HabiState>("hi");
  const { saveHabi } = store;

  const later = () => {
    onDone();
    // Kept on the phone when it does not get through: the question is not repeated.
    saveHabi({ kind: "later" }, true).catch(() => undefined);
  };
  const yes = () => {
    onDone();
    celebrateHabi();
    saveHabi({ kind: "look", look, first: true }, true).catch(() => toast.error(HABI_SAVE_ERROR));
  };

  useEffect(() => {
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      later();
      return true;
    });
    return () => subscription.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <View accessibilityViewIsModal style={StyleSheet.absoluteFill} className="bg-background">
      <ScrollView contentContainerStyle={{ paddingTop: Math.max(22, insets.top + 12), paddingHorizontal: SIDE, paddingBottom: 24, alignItems: "center" }}>
        <View style={{ width }}>
          <View className="items-center gap-[26px]">
            <Habi look={look} state={state} width={170} />
            <View className="rounded-[22px] bg-card px-[24px] py-[16px]">
              <Text className="text-center font-ms text-[19px] leading-[25.65px] text-foreground">{HABI_SAYS}</Text>
            </View>
          </View>
          <Text accessibilityRole="header" className="mt-[20px] font-mx tracking-[-0.7px] text-[28px] leading-[30.8px] text-foreground">
            {HABI_CHOOSE_TITLE}
          </Text>
          <Text className="mb-[26px] mt-[10px] font-m text-[16px] leading-[23.2px] text-muted-foreground">{HABI_CHOOSE_HINT}</Text>
          <HabiPicker
            look={look}
            width={width}
            onChange={(next) => {
              setLook(next);
              setState("idle");
            }}
          />
        </View>
      </ScrollView>
      {/* The model's three buttons, kept within the thumb's reach while the options scroll. */}
      <View className="border-t border-border bg-background px-[16px] pt-[12px]" style={{ paddingBottom: insets.bottom + 12 }}>
        <ToastLift />
        <View className="flex-row flex-wrap gap-[10px] self-center" style={{ width }}>
          <HabiButton kind="gold" onPress={yes}>
            {HABI_CHOOSE_YES}
          </HabiButton>
          <HabiButton
            kind="quiet"
            onPress={() => {
              setLook(randomHabiLook());
              setState("ok");
            }}
          >
            {HABI_CHOOSE_RANDOM}
          </HabiButton>
          <HabiButton kind="flat" onPress={later}>
            {HABI_CHOOSE_LATER}
          </HabiButton>
        </View>
      </View>
    </View>
  );
}
