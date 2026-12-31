import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { Linking, Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { LoadError } from "@/components/app/LoadError";
import { TopBar, TopBarTitle } from "@/components/app/TopBar";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { ToastLift, useToast } from "@/components/ui/Toast";
import { AI_CONSENT_LOAD_FAILED, AI_CONSENT_ROW, AI_CONSENT_SAVE_FAILED, AI_CONSENT_SAVED, AI_CONSENT_WITHDRAWN } from "@/lib/ai-consent";
import { settleAiConsent } from "@/lib/ai-consent-gate";
import type { GetMobileAiConsentOutput } from "@/lib/api.gen";
import { readable } from "@/lib/layout";
import { problemText } from "@/lib/problems";
import { useStore } from "@/lib/store";

/**
 * „Acord pentru AI”: what leaves, who receives it and what for, before the first function with AI and any time from
 * Cont. Opened by a waiting function (`ask`), it answers that function: „Accept” lets it go on, anything else stops it.
 */
export default function AiConsentScreen() {
  const { fetchAiConsent, saveAiConsent } = useStore();
  const { ask } = useLocalSearchParams<{ ask?: string }>();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const [view, setView] = useState<GetMobileAiConsentOutput | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const answered = useRef(false);

  const load = useCallback(() => {
    setProblem(null);
    fetchAiConsent()
      .then(setView)
      .catch((error: unknown) => setProblem(problemText(error, AI_CONSENT_LOAD_FAILED)));
  }, [fetchAiConsent]);
  useEffect(load, [load]);

  // Leaving the screen any other way (back, a swipe) is „Nu acum” for a function that waits.
  useEffect(
    () => () => {
      if (!answered.current) settleAiConsent(false);
    },
    [],
  );

  const choose = (accept: boolean) => {
    if (!view || saving) return;
    setSaving(true);
    saveAiConsent(accept, view.version)
      .then((next) => {
        setView(next);
        if (ask) {
          answered.current = true;
          settleAiConsent(next.accepted);
          router.back();
          return;
        }
        toast.show({ message: next.accepted ? AI_CONSENT_SAVED : AI_CONSENT_WITHDRAWN });
      })
      .catch((error: unknown) => {
        toast.error(problemText(error, AI_CONSENT_SAVE_FAILED));
        // The text may have changed meanwhile: the screen shows today's.
        load();
      })
      .finally(() => setSaving(false));
  };

  const notNow = () => {
    answered.current = true;
    settleAiConsent(false);
    router.back();
  };

  return (
    <View className="flex-1 bg-background">
      <TopBar>
        <TopBarTitle>{AI_CONSENT_ROW}</TopBarTitle>
      </TopBar>
      <ScrollView contentInsetAdjustmentBehavior="never" contentContainerStyle={[readable, { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 24, gap: 14 }]}>
        {problem ? (
          <View className="mx-[-20px]">
            <LoadError message={problem} onRetry={load} />
          </View>
        ) : !view ? (
          <View accessibilityLabel="Se încarcă" className="gap-[12px]">
            <View className="h-[56px] rounded-[12px] bg-muted" />
            <View className="h-[160px] rounded-[20px] bg-muted" />
            <View className="h-[160px] rounded-[20px] bg-muted" />
          </View>
        ) : (
          <>
            <Text accessibilityRole="header" className="font-mx text-[22px] leading-[28px] tracking-[-0.55px] text-foreground">
              {view.title}
            </Text>
            <Text className="font-m text-[15px] leading-[21px] text-foreground">{view.intro}</Text>
            <View accessibilityLiveRegion="polite" className="rounded-[14px] bg-secondary px-[14px] py-[10px]">
              <Text className="font-ms text-[14px] leading-[20px] text-foreground">{view.status}</Text>
            </View>

            {view.sections.slice(0, 1).map((section) => (
              <Section key={section.title} title={section.title} lines={section.lines} bullets />
            ))}

            <View className="gap-[10px] rounded-[20px] bg-card p-[16px]">
              <Text accessibilityRole="header" className="font-mb text-[16px] leading-[22px] text-foreground">
                {view.providersTitle}
              </Text>
              {view.providers.map((provider) => (
                <View key={provider.name} className="gap-[2px]">
                  <Text className="font-mb text-[15px] leading-[21px] text-foreground">{provider.name}</Text>
                  <Text className="font-m text-[15px] leading-[21px] text-muted-foreground">{provider.receives}</Text>
                </View>
              ))}
            </View>

            {view.sections.slice(1).map((section) => (
              <Section key={section.title} title={section.title} lines={section.lines} />
            ))}

            <Pressable accessibilityRole="link" onPress={() => Linking.openURL(view.privacyUrl).catch(() => toast.error("Pagina nu a putut fi deschisă"))} className="min-h-[44px] justify-center active:opacity-70">
              <Text className="font-ms text-[15px] leading-[21px] text-brass-text underline">{view.privacyLabel}</Text>
            </Pressable>
          </>
        )}
      </ScrollView>
      {view && !problem ? (
        <View className="border-t border-border bg-background px-[20px] pt-[12px]" style={{ paddingBottom: insets.bottom + 12 }}>
          <ToastLift />
          <View style={readable} className="gap-[8px]">
            {view.accepted ? (
              <Button variant="tinted" className="min-h-[52px]" disabled={saving} onPress={() => choose(false)}>
                {view.withdraw}
              </Button>
            ) : (
              <>
                <Button className="min-h-[52px]" disabled={saving} onPress={() => choose(true)}>
                  {view.accept}
                </Button>
                <Button variant="ghost" className="min-h-[48px]" disabled={saving} onPress={notNow}>
                  {view.decline}
                </Button>
              </>
            )}
          </View>
        </View>
      ) : null}
    </View>
  );
}

function Section({ title, lines, bullets }: { title: string; lines: string[]; bullets?: boolean }) {
  return (
    <View className="gap-[10px] rounded-[20px] bg-card p-[16px]">
      <Text accessibilityRole="header" className="font-mb text-[16px] leading-[22px] text-foreground">
        {title}
      </Text>
      {lines.map((line) => (
        <View key={line} className="flex-row gap-[10px]">
          {bullets ? <Text className="font-mb text-[15px] leading-[21px] text-muted-foreground">•</Text> : null}
          <Text className="flex-1 font-m text-[15px] leading-[21px] text-foreground">{line}</Text>
        </View>
      ))}
    </View>
  );
}
