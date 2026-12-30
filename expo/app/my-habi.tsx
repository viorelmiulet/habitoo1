import { useRef, useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, type ScrollViewInstance, type TextInputInstance, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Habi } from "@/components/app/Habi";
import { HabiButton, HabiNameField, HabiPicker } from "@/components/app/HabiPicker";
import { TopBar, TopBarTitle } from "@/components/app/TopBar";
import { Text } from "@/components/ui/Text";
import { ToastLift, useToast } from "@/components/ui/Toast";
import { checkHabiName, HABI_BACK_TO_STANDARD, HABI_DEFAULT_NAME, HABI_MINE, HABI_MINE_HINT, HABI_SAVE, HABI_SAVE_RETRY, HABI_SAVED, HABI_SAVING, HABI_STANDARD, type HabiLook, habiLookName, type HabiState, sameHabiLook } from "@/lib/habi-look";
import { celebrateHabi, useHabiJoy, useMyHabi } from "@/lib/habi-look-store";
import { READABLE_WIDTH } from "@/lib/layout";
import { useStore } from "@/lib/store";

const SIDE = 16;

/**
 * „Asistentul meu”, from the account screen: the preview, the options, „Salvează” and „Revino la Habi standard”.
 * A change that is not saved stays on this screen; the rest of the app shows the saved one. Where the CRM knows about
 * names, „Numele” is the first section, the name stands in the preview and „Revino la Habi standard” brings „Habi” back.
 */
export default function MyHabiScreen() {
  const store = useStore();
  const toast = useToast();
  const insets = useSafeAreaInsets();
  const { width: windowWidth } = useWindowDimensions();
  const width = Math.min(windowWidth, READABLE_WIDTH) - SIDE * 2;
  const mine = useMyHabi(store.profile?.userId);
  const saved = mine.look;
  const { named } = mine;
  const [look, setLook] = useState<HabiLook>(saved);
  const [name, setName] = useState<string>(mine.name);
  const [nameError, setNameError] = useState<string | null>(null);
  const scroll = useRef<ScrollViewInstance>(null);
  const field = useRef<TextInputInstance>(null);
  const fieldTop = useRef(0);
  const showField = () => setTimeout(() => scroll.current?.scrollTo({ y: Math.max(0, fieldTop.current - 12), animated: true }), 250);
  const [state, setState] = useState<HabiState>("hi");
  const [saving, setSaving] = useState(false);
  const joy = useHabiJoy();
  const typed = checkHabiName(name);
  // The same when nothing would change: the look, and the name as it would be saved.
  const sameName = !named || (typed.ok ? typed.name === mine.name : name === mine.name);
  const same = sameHabiLook(look, saved) && sameName;
  const standard = sameHabiLook(look, HABI_STANDARD) && (!named || name === HABI_DEFAULT_NAME);
  const { saveHabi } = store;

  const save = () => {
    if (named && !typed.ok) {
      setNameError(typed.error);
      field.current?.focus();
      showField();
      return;
    }
    setSaving(true);
    saveHabi({ kind: "look", look, first: false, ...(named && typed.ok ? { name: typed.name } : {}) })
      .then(() => {
        // What was saved, without the spaces typed around it.
        if (named && typed.ok) setName(typed.name);
        celebrateHabi();
      })
      .catch(() => toast.error(HABI_SAVE_RETRY))
      .finally(() => setSaving(false));
  };

  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={{ flex: 1 }} className="bg-background">
      <TopBar>
        <TopBarTitle>{HABI_MINE}</TopBarTitle>
      </TopBar>
      <ScrollView ref={scroll} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingTop: 12, paddingHorizontal: SIDE, paddingBottom: 24, alignItems: "center" }}>
        <View style={{ width }}>
          <Text className="mb-[20px] font-m text-[16px] leading-[23.2px] text-muted-foreground">{HABI_MINE_HINT}</Text>
          <View className="mb-[20px] items-center gap-[18px] rounded-[28px] bg-card px-[24px] py-[30px]">
            <Habi look={look} state={joy ? "ok" : state} width={180} />
            {named ? (
              <View accessibilityLiveRegion="polite" className="items-center gap-[2px] self-stretch">
                <Text testID="my-habi-name" className="text-center font-mx text-[20px] leading-[29px] text-foreground">
                  {typed.ok ? typed.name : HABI_DEFAULT_NAME}
                </Text>
                <Text testID="my-habi-look" className="text-center font-m text-[16px] leading-[23px] text-muted-foreground">
                  {habiLookName(look)}
                </Text>
              </View>
            ) : (
              <Text accessibilityLiveRegion="polite" className="text-center font-mx text-[20px] leading-[29px] text-foreground">
                {habiLookName(look)}
              </Text>
            )}
          </View>
          {named ? (
            <View onLayout={(event) => (fieldTop.current = event.nativeEvent.layout.y)}>
              <HabiNameField
                value={name}
                error={nameError}
                disabled={saving}
                inputRef={field}
                onFocus={showField}
                onChange={(next) => {
                  setName(next);
                  setNameError(null);
                }}
              />
            </View>
          ) : null}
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
            disabled={saving || standard}
            onPress={() => {
              setLook(HABI_STANDARD);
              setName(HABI_DEFAULT_NAME);
              setNameError(null);
              setState("idle");
            }}
          >
            {HABI_BACK_TO_STANDARD}
          </HabiButton>
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}
