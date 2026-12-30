import { useState } from "react";
import { ScrollView, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Habi } from "@/components/app/Habi";
import { HabiButton, HabiPicker } from "@/components/app/HabiPicker";
import { TopBar, TopBarTitle } from "@/components/app/TopBar";
import { Text } from "@/components/ui/Text";
import { ToastLift, useToast } from "@/components/ui/Toast";
import { HABI_BACK_TO_STANDARD, HABI_MINE, HABI_MINE_HINT, HABI_SAVE, HABI_SAVE_RETRY, HABI_SAVED, HABI_SAVING, HABI_STANDARD, type HabiLook, habiLookName, type HabiState, sameHabiLook } from "@/lib/habi-look";
import { celebrateHabi, useHabiJoy, useMyHabi } from "@/lib/habi-look-store";
import { READABLE_WIDTH } from "@/lib/layout";
import { useStore } from "@/lib/store";

const SIDE = 16;

/**
 * „Asistentul meu”, from the account screen: the preview, the options, „Salvează” and „Revino la Habi standard”.
 * A change that is not saved stays on this screen; the rest of the app shows the saved one.
 */
export default function MyHabiScreen() {
  const store = useStore();
  const toast = useToast();
  const insets = useSafeAreaInsets();
  const { width: windowWidth } = useWindowDimensions();
  const width = Math.min(windowWidth, READABLE_WIDTH) - SIDE * 2;
  const saved = useMyHabi(store.profile?.userId).look;
  const [look, setLook] = useState<HabiLook>(saved);
  const [state, setState] = useState<HabiState>("hi");
  const [saving, setSaving] = useState(false);
  const joy = useHabiJoy();
  const same = sameHabiLook(look, saved);
  const { saveHabi } = store;

  const save = () => {
    setSaving(true);
    saveHabi({ kind: "look", look, first: false })
      .then(() => celebrateHabi())
      .catch(() => toast.error(HABI_SAVE_RETRY))
      .finally(() => setSaving(false));
  };

  return (
    <View className="flex-1 bg-background">
      <TopBar>
        <TopBarTitle>{HABI_MINE}</TopBarTitle>
      </TopBar>
      <ScrollView contentContainerStyle={{ paddingTop: 12, paddingHorizontal: SIDE, paddingBottom: 24, alignItems: "center" }}>
        <View style={{ width }}>
          <Text className="mb-[20px] font-m text-[16px] leading-[23.2px] text-muted-foreground">{HABI_MINE_HINT}</Text>
          <View className="mb-[20px] items-center gap-[18px] rounded-[28px] bg-card px-[24px] py-[30px]">
            <Habi look={look} state={joy ? "ok" : state} width={180} />
            <Text accessibilityLiveRegion="polite" className="text-center font-mx text-[20px] leading-[29px] text-foreground">
              {habiLookName(look)}
            </Text>
          </View>
          <HabiPicker
            look={look}
            width={width}
            disabled={saving}
            onChange={(next) => {
              setLook(next);
              setState("idle");
            }}
          />
        </View>
      </ScrollView>
      <View className="border-t border-border bg-background px-[16px] pt-[12px]" style={{ paddingBottom: insets.bottom + 12 }}>
        <ToastLift />
        <View className="flex-row flex-wrap gap-[10px] self-center" style={{ width }}>
          <HabiButton kind="gold" disabled={same || saving} onPress={save}>
            {same ? HABI_SAVED : saving ? HABI_SAVING : HABI_SAVE}
          </HabiButton>
          <HabiButton
            kind="quiet"
            disabled={saving || sameHabiLook(look, HABI_STANDARD)}
            onPress={() => {
              setLook(HABI_STANDARD);
              setState("idle");
            }}
          >
            {HABI_BACK_TO_STANDARD}
          </HabiButton>
        </View>
      </View>
    </View>
  );
}
