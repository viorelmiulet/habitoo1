import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { FlatList, Linking, RefreshControl, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AcpBadges, AcpChart, AcpLines, AcpNote, AcpResult, ComparableCard } from "@/components/app/AcpParts";
import { CollabStatus } from "@/components/app/CollabParts";
import { RowsSkeleton, Warning } from "@/components/app/DevelopmentParts";
import { SectionName } from "@/components/app/OwnerListingParts";
import { OwnerProblemView } from "@/components/app/OwnerProblemView";
import { TopBar, TopBarTitle } from "@/components/app/TopBar";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { useToast, ToastLift } from "@/components/ui/Toast";
import { ACP_REPORT, ACP_RERUNNING, ACP_TITLE, ACP_VERSIONS, type AcpComparable, type AcpDetail, acpLock, type AcpOverride, acpReviewLabel, acpTone } from "@/lib/acp";
import { success } from "@/lib/haptics";
import { readable } from "@/lib/layout";
import type { OwnerProblem } from "@/lib/owner-listings";
import { acpLoadProblem, ownerActionProblem, useStore } from "@/lib/store";
import { useThemeColors } from "@/lib/theme";

type Busy = "rerun" | "review" | "override" | null;

/** One analysis: the price range, price per square metre, confidence and explanations, then its comparables. */
export default function AcpScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { fetchAcp, rerunAcp, setAcpComparable, reviewAcp } = useStore();
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const [detail, setDetail] = useState<AcpDetail | null>(null);
  const [problem, setProblem] = useState<OwnerProblem | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState<Busy>(null);
  const lock = useRef(acpLock());

  const load = useCallback(
    (quiet: boolean) =>
      fetchAcp(id)
        .then((answer) => {
          setProblem(null);
          setDetail(answer);
        })
        .catch((error: unknown) => {
          if (!quiet) setProblem(acpLoadProblem(error, "analysis"));
        }),
    [id, fetchAcp],
  );

  // Coming back from the versions or the report shows what changed there.
  useFocusEffect(
    useCallback(() => {
      void load(false);
    }, [load]),
  );

  /** One request at a time; what the screen shows afterwards is read again from the server, never worked out here. */
  const run = (kind: Exclude<Busy, null>, work: () => Promise<{ ok: boolean; message: string }>, fallback: string) => {
    if (!lock.current.take()) return;
    setBusy(kind);
    work()
      .then((answer) => {
        if (answer.ok) success();
        if (answer.ok) toast.show({ message: answer.message });
        else toast.error(answer.message);
      })
      .catch((error: unknown) => toast.error(ownerActionProblem(error, fallback)))
      .then(() => load(true))
      .finally(() => {
        lock.current.free();
        setBusy(null);
      });
  };

  const override = (comparable: AcpComparable, value: AcpOverride) => run("override", () => setAcpComparable(id, comparable.key, value), "Comparabilul nu a putut fi actualizat.");
  const open = (url: string) => void Linking.openURL(url).catch(() => toast.error("Anunțul nu a putut fi deschis."));

  const header = detail ? (
    <View className="gap-[14px] pb-[12px]">
      <View className="gap-[6px]">
        <Text className="font-ms text-[13px] leading-[18px] text-muted-foreground">{detail.eyebrow}</Text>
        <Text accessibilityRole="header" className="font-mx tracking-[-0.55px] text-[22px] leading-[28px] text-foreground">
          {detail.title}
        </Text>
        <CollabStatus label={detail.statusLabel} tone={acpTone(detail.tone)} />
      </View>
      {detail.error ? <AcpNote danger>{detail.error}</AcpNote> : null}
      {detail.notice ? <AcpNote>{detail.notice}</AcpNote> : null}
      <AcpResult result={detail.result} />
      <AcpBadges badges={detail.badges} />
      <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">{detail.description}</Text>
      {detail.warning ? (
        <View className="gap-[6px]">
          <Warning>{detail.warning.title}</Warning>
          {detail.warning.causes.map((cause) => (
            <Text key={cause} className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">
              · {cause}
            </Text>
          ))}
        </View>
      ) : null}
      <Button variant="tinted" className="min-h-[48px]" disabled={busy !== null} accessibilityState={{ disabled: busy !== null, busy: busy === "rerun" }} onPress={() => run("rerun", () => rerunAcp(id), "Recalcularea nu a putut fi finalizată.")}>
        {busy === "rerun" ? ACP_RERUNNING : detail.rerunLabel}
      </Button>
      <View className="gap-[6px]">
        <SectionName>Cum s-a calculat</SectionName>
        <View className="gap-[6px] rounded-[18px] bg-card p-[14px]">
          {detail.explanation.map((line, i) => (
            <Text key={`${i}-${line}`} className="font-m text-[14px] leading-[20px] text-foreground">
              {i + 1}. {line}
            </Text>
          ))}
          {detail.notes.map((note) => (
            <Text key={note} className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">
              · {note}
            </Text>
          ))}
        </View>
      </View>
      <View className="gap-[6px]">
        <SectionName>Proprietatea analizată</SectionName>
        <View className="gap-[2px]">
          <Text className="font-mb text-[15px] leading-[21px] text-foreground">{detail.target.title}</Text>
          {detail.target.location ? <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">{detail.target.location}</Text> : null}
        </View>
        <AcpLines lines={detail.target.rows} />
        {detail.target.snapshot ? <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">{detail.target.snapshot}</Text> : null}
        {detail.target.propertyId ? (
          <Button variant="ghost" className="min-h-[44px] self-start" onPress={() => router.push({ pathname: "/property/[id]", params: { id: detail.target.propertyId ?? "" } })}>
            Deschide proprietatea
          </Button>
        ) : null}
      </View>
      <View className="gap-[6px]">
        <SectionName>Distribuția prețurilor ajustate</SectionName>
        {detail.chartEmpty ? <Text className="font-m text-[14px] leading-[20px] text-muted-foreground">{detail.chartEmpty}</Text> : <AcpChart chart={detail.chart} />}
      </View>
      <View className="gap-[8px] pt-[6px]">
        <SectionName>Comparabile</SectionName>
        <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">{detail.comparablesNote}</Text>
        {detail.review ? (
          <View className="gap-[6px]">
            <Button
              variant="tinted"
              className="min-h-[48px]"
              disabled={busy !== null || !detail.review.canRun}
              accessibilityState={{ disabled: busy !== null || !detail.review.canRun, busy: busy === "review" }}
              style={!detail.review.canRun ? { opacity: 0.5 } : undefined}
              onPress={() => run("review", () => reviewAcp(id), "Verificarea AI nu a putut fi făcută.")}
            >
              {acpReviewLabel(detail.review, busy === "review")}
            </Button>
            <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">{detail.review.note}</Text>
          </View>
        ) : null}
        {detail.comparablesEmpty ? <Text className="font-m text-[14px] leading-[20px] text-muted-foreground">{detail.comparablesEmpty}</Text> : null}
      </View>
    </View>
  ) : (
    <RowsSkeleton label="Se încarcă analiza" />
  );

  const footer = detail ? (
    <View className="gap-[14px] pt-[16px]">
      {detail.sources.length > 0 || detail.published.length > 0 ? (
        <View className="gap-[8px]">
          <SectionName>Baza de dovezi</SectionName>
          {detail.sources.length > 0 ? <AcpLines lines={detail.sources.map((source) => ({ label: source.outcome ? `${source.name} · ${source.outcome}` : source.name, value: source.used }))} /> : null}
          {detail.published.map((block) => (
            <View key={block.title} className="gap-[6px]">
              <Text className="font-mb text-[14px] leading-[19px] text-foreground">{block.title}</Text>
              <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">{block.intro}</Text>
              <AcpLines lines={block.lines} />
              {block.note ? <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">{block.note}</Text> : null}
            </View>
          ))}
        </View>
      ) : null}
      <View className="gap-[8px]">
        <SectionName>Ponderi și praguri</SectionName>
        <AcpLines lines={detail.weights} />
        <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">{detail.thresholds}</Text>
      </View>
      <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">{detail.webNote}</Text>
    </View>
  ) : undefined;

  return (
    <View className="flex-1 bg-background">
      <TopBar>
        <TopBarTitle>{ACP_TITLE}</TopBarTitle>
      </TopBar>
      {problem && !detail ? (
        <OwnerProblemView problem={problem} onRetry={() => void load(false)} />
      ) : (
        <FlatList
          data={detail?.comparables ?? []}
          keyExtractor={(comparable) => comparable.key}
          contentInsetAdjustmentBehavior="never"
          contentContainerStyle={[readable, { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 24 }]}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                void load(true).finally(() => setRefreshing(false));
              }}
              tintColor={colors.mutedForeground}
            />
          }
          ListHeaderComponent={header}
          ListFooterComponent={footer}
          ItemSeparatorComponent={Gap}
          renderItem={({ item }) => <ComparableCard comparable={item} pending={busy !== null} onOverride={(value) => override(item, value)} onOpen={open} />}
        />
      )}
      {detail ? (
        <View className="flex-row gap-[10px] border-t border-border bg-background px-[20px] pt-[10px]" style={{ paddingBottom: insets.bottom + 12 }}>
          <ToastLift />
          <Button className="min-h-[52px] flex-1" onPress={() => router.push({ pathname: "/acp/report", params: { id, title: detail.title } })}>
            {ACP_REPORT}
          </Button>
          <Button variant="tinted" className="min-h-[52px] flex-1" onPress={() => router.push({ pathname: "/acp/versions", params: { id } })}>
            {ACP_VERSIONS}
          </Button>
        </View>
      ) : null}
    </View>
  );
}

function Gap() {
  return <View className="h-[10px]" />;
}
