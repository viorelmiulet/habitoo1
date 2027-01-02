import { Stack, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { Linking, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Icon } from "@/components/app/Icon";
import { LoadError } from "@/components/app/LoadError";
import { PortalRow, Question, TickRow } from "@/components/app/PortalHubParts";
import { SkeletonRows } from "@/components/app/Skeleton";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import { success } from "@/lib/haptics";
import { useHabiRoom } from "@/lib/habi-bubble-store";
import { readable } from "@/lib/layout";
import { type HubAction, hubBlocked, type HubDetail, hubRequest, PORTALS_TITLE } from "@/lib/portal-hub";
import { problemText, useStore } from "@/lib/store";
import { brand, space, useThemeColors } from "@/lib/theme";
import { cn } from "@/lib/utils";

const BLOCK_TONE = { plain: "bg-card", bad: "bg-destructive/10", warn: "bg-primary/15" } as const;

/**
 * A portal's page: its state, its steps and texts as on the site, what is missing and the buttons the CRM allows on
 * a phone. Keys, passwords and account connections open on the site; nothing secret is asked here.
 */
export default function AgencyPortalScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { fetchAgencyPortal, actAgencyPortal } = useStore();
  const insets = useSafeAreaInsets();
  const habiRoom = useHabiRoom();
  const colors = useThemeColors();
  const toast = useToast();
  const [portal, setPortal] = useState<HubDetail | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [consent, setConsent] = useState(false);
  const [asking, setAsking] = useState<HubAction | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const sending = useRef(false);

  const load = useCallback(() => {
    setFailed(null);
    fetchAgencyPortal(id)
      .then(setPortal)
      .catch((error: unknown) => setFailed(problemText(error, "Portalul nu s-a încărcat. Încearcă din nou.")));
  }, [fetchAgencyPortal, id]);
  useEffect(load, [load]);

  const run = (action: HubAction, answered: boolean) => {
    const request = hubRequest(id, action, { consent, answered });
    if (!request || sending.current) return;
    sending.current = true;
    setBusy(true);
    setProblem(null);
    actAgencyPortal(request)
      .then((answer) => {
        success();
        setPortal(answer.portal);
        setConsent(false);
        toast.show({ message: answer.message });
      })
      .catch((error: unknown) => setProblem(problemText(error, "Portalul nu a putut fi schimbat. Încearcă din nou.")))
      .finally(() => {
        sending.current = false;
        setBusy(false);
        setAsking(null);
      });
  };
  const press = (action: HubAction) => {
    if (hubBlocked(action, consent)) return;
    if (action.question) setAsking(action);
    else run(action, false);
  };

  return (
    <View className="flex-1 bg-background">
      <Stack.Screen options={{ title: portal?.name ?? PORTALS_TITLE }} />
      {failed && !portal ? (
        <LoadError message={failed} onRetry={load} />
      ) : !portal ? (
        <SkeletonRows className="mt-inset" count={4} />
      ) : (
        <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={[readable, { padding: space.margin, paddingBottom: insets.bottom + space.group + habiRoom, gap: 12 }]}>
          <PortalRow name={portal.name} logos={portal.logos} stateLabel={portal.stateLabel} stateTone={portal.stateTone} />
          {portal.blocks.map((block) => (
            <View key={`${block.title ?? ""}${block.text}`} className={cn("gap-[6px] rounded-card p-inset", BLOCK_TONE[block.tone === "bad" || block.tone === "warn" ? block.tone : "plain"])}>
              {block.title ? (
                <Text accessibilityRole="header" className="font-mb text-[16px] leading-[22px] text-foreground">
                  {block.title}
                </Text>
              ) : null}
              {block.text ? <Text className={cn("font-m text-[15px] leading-[22px]", block.tone === "bad" ? "text-destructive" : "text-foreground")}>{block.text}</Text> : null}
            </View>
          ))}
          {portal.figures ? <Text className="font-mb text-[17px] leading-[23px] text-foreground">{portal.figures}</Text> : null}
          {portal.missing.length > 0 ? (
            <View className="gap-[8px] rounded-card bg-card p-inset">
              <Text accessibilityRole="header" className="font-mb text-[16px] leading-[22px] text-foreground">
                Ce lipsește
              </Text>
              {portal.missing.map((line) => (
                <View key={line} className="flex-row items-start gap-[10px]">
                  <View className="mt-[8px] h-[6px] w-[6px] rounded-full bg-foreground" />
                  <Text className="flex-1 font-m text-[15px] leading-[22px] text-foreground">{line}</Text>
                </View>
              ))}
            </View>
          ) : null}
          {portal.rules.length > 0 ? (
            <View className="gap-[10px] rounded-card bg-card p-inset">
              <Text accessibilityRole="header" className="font-mb text-[16px] leading-[22px] text-foreground">
                Înainte să ceri activarea
              </Text>
              {portal.rules.map((rule) => (
                <View key={rule.label} className="gap-[2px]">
                  <Text className="font-ms text-[13px] leading-[18px] text-muted-foreground">{rule.label}</Text>
                  <Text className="font-m text-[15px] leading-[22px] text-foreground">{rule.text}</Text>
                </View>
              ))}
            </View>
          ) : null}
          {portal.steps.length > 0 ? (
            <View className="gap-[14px] rounded-card bg-card p-inset">
              {portal.steps.map((step) => (
                <View key={step.title} className="flex-row items-start gap-[12px]" accessibilityLabel={`${step.title}${step.done ? ", făcut" : ""}. ${step.detail}`}>
                  <View className="mt-[1px] h-[26px] w-[26px] items-center justify-center rounded-full" style={step.done ? { backgroundColor: brand.brass } : { borderWidth: 1.5, borderColor: colors.mutedForeground }}>
                    {step.done ? <Icon name="check" size={16} weight={2.4} color={brand.navy} /> : null}
                  </View>
                  <View className="min-w-0 flex-1">
                    <Text className="font-mb text-[15px] leading-[21px] text-foreground">{step.title}</Text>
                    {step.detail ? <Text className="font-m text-[14px] leading-[20px] text-muted-foreground">{step.detail}</Text> : null}
                  </View>
                </View>
              ))}
            </View>
          ) : null}
          {portal.consent ? (
            <TickRow label={portal.consent} checked={consent} disabled={busy} onChange={setConsent}>
              <Text className="font-m text-[15px] leading-[22px] text-foreground">{portal.consent}</Text>
            </TickRow>
          ) : null}
          {problem ? (
            <Text accessibilityRole="alert" className="font-ms text-[15px] leading-[21px] text-destructive">
              {problem}
            </Text>
          ) : null}
          {portal.actions.map((action) => {
            const blocked = hubBlocked(action, consent);
            return (
              <View key={action.id} className="gap-[6px]">
                <Button variant={action.style === "primary" ? "default" : action.style === "danger" ? "ghost" : "tinted"} className="min-h-[52px]" disabled={busy || blocked !== null} onPress={() => press(action)}>
                  {busy && !asking ? "Se trimite…" : action.label}
                </Button>
                {blocked && blocked !== action.label ? <Text variant="caption" className="text-center text-[14px] leading-[19px]">{blocked}</Text> : null}
              </View>
            );
          })}
          {portal.links.map((link) => (
            <Button key={link.url} variant="tinted" className="min-h-[48px]" onPress={() => void Linking.openURL(link.url).catch(() => toast.error("Pagina nu a putut fi deschisă."))}>
              {link.label}
            </Button>
          ))}
        </ScrollView>
      )}
      <Question
        open={asking !== null}
        title={asking?.question ?? ""}
        detail={asking?.questionDetail}
        confirm={asking?.confirmLabel ?? asking?.label ?? ""}
        danger
        busy={busy}
        onConfirm={() => (asking ? run(asking, true) : undefined)}
        onClose={() => setAsking(null)}
      />
    </View>
  );
}
