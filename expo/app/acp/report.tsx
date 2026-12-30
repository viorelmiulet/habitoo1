import { useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { Linking, RefreshControl, ScrollView, Share, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AcpChoice, AcpTick } from "@/components/app/AcpParts";
import { CollabStatus } from "@/components/app/CollabParts";
import { RowsSkeleton } from "@/components/app/DevelopmentParts";
import { SectionName } from "@/components/app/OwnerListingParts";
import { OwnerProblemView } from "@/components/app/OwnerProblemView";
import { TopBar, TopBarTitle } from "@/components/app/TopBar";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { useToast, ToastLift } from "@/components/ui/Toast";
import { ACP_GENERATING, ACP_OPEN, ACP_SHARE, acpLock, acpOtherReportsLine, type AcpReport, type AcpReports, acpReportsOf, acpShareText, acpTone } from "@/lib/acp";
import { success } from "@/lib/haptics";
import { readable } from "@/lib/layout";
import type { OwnerProblem } from "@/lib/owner-listings";
import { acpLoadProblem, ownerActionProblem, useStore } from "@/lib/store";
import { useThemeColors } from "@/lib/theme";

/** „Raport pentru client”: the PDF of a version, made by the site's generator, opened or shared by its temporary address. */
export default function AcpReportScreen() {
  const { id, title } = useLocalSearchParams<{ id: string; title?: string }>();
  const { fetchAcpReports, generateAcpReport, openAcpReport } = useStore();
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const [data, setData] = useState<AcpReports | null>(null);
  const [problem, setProblem] = useState<OwnerProblem | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [version, setVersion] = useState(id);
  const [appendix, setAppendix] = useState(false);
  const [sending, setSending] = useState(false);
  const [opening, setOpening] = useState<string | null>(null);
  const lock = useRef(acpLock());

  const load = useCallback(
    (quiet: boolean) =>
      fetchAcpReports(id)
        .then((answer) => {
          setProblem(null);
          setData(answer);
        })
        .catch((error: unknown) => {
          if (!quiet) setProblem(acpLoadProblem(error, "reports"));
        }),
    [id, fetchAcpReports],
  );

  useFocusEffect(
    useCallback(() => {
      void load(false);
    }, [load]),
  );

  const generate = () => {
    if (!lock.current.take()) return;
    setSending(true);
    generateAcpReport(version, appendix)
      .then((answer) => {
        if (answer.ok) success();
        if (answer.ok) toast.show({ message: answer.message });
        else toast.error(answer.message);
      })
      .catch((error: unknown) => toast.error(ownerActionProblem(error, "Raportul nu a putut fi generat.")))
      .then(() => load(true))
      .finally(() => {
        lock.current.free();
        setSending(false);
      });
  };

  /** The address lives for ten minutes and only for this tap: it goes to the browser or the share sheet and is not kept. */
  const hand = (report: AcpReport, share: boolean) => {
    if (opening) return;
    setOpening(report.id);
    openAcpReport(report.id)
      .then(async ({ url }) => {
        if (share) await Share.share({ message: acpShareText(title || report.title, url) }).catch(() => undefined);
        else await Linking.openURL(url);
      })
      .catch((error: unknown) => toast.error(ownerActionProblem(error, "Raportul nu a putut fi deschis.")))
      .finally(() => setOpening(null));
  };

  const chosen = data ? acpReportsOf(data.reports, version) : { mine: [], others: 0 };
  const others = acpOtherReportsLine(chosen.others);
  const line = data?.versions.find((v) => v.id === version)?.line ?? null;

  return (
    <View className="flex-1 bg-background">
      <TopBar>
        <TopBarTitle>Raport pentru client</TopBarTitle>
      </TopBar>
      {problem && !data ? (
        <OwnerProblemView problem={problem} onRetry={() => void load(false)} />
      ) : (
        <ScrollView
          contentInsetAdjustmentBehavior="never"
          contentContainerStyle={[readable, { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 24, gap: 10 }]}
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
        >
          {data ? (
            <>
              <Text className="font-m text-[14px] leading-[20px] text-muted-foreground">{data.note}</Text>
              <SectionName>Versiunea analizei</SectionName>
              <View accessibilityRole="radiogroup" className="gap-[6px]">
                {data.versions.map((v) => (
                  <AcpChoice key={v.id} label={v.label} on={v.id === version} onPress={() => setVersion(v.id)} />
                ))}
              </View>
              {line ? <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">{line}</Text> : null}
              <AcpTick label={data.appendixLabel} on={appendix} onPress={() => setAppendix((was) => !was)} />
              <View className="pt-[6px]">
                <SectionName>Rapoarte</SectionName>
              </View>
              {chosen.mine.length === 0 ? <Text className="font-m text-[15px] leading-[21px] text-muted-foreground">{data.empty}</Text> : null}
              {chosen.mine.map((report) => (
                <View key={report.id} className="gap-[8px] rounded-[18px] bg-card p-[14px]">
                  <Text className="font-mb text-[15px] leading-[21px] text-foreground">{report.title}</Text>
                  <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">{report.line}</Text>
                  {report.error ? <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-destructive">{report.error}</Text> : null}
                  <CollabStatus label={report.stateLabel} tone={acpTone(report.tone)} />
                  {report.hasFile ? (
                    <View className="flex-row gap-[8px]">
                      <Button className="min-h-[44px] flex-1" disabled={opening !== null} accessibilityLabel={`${ACP_OPEN}: ${report.title}`} onPress={() => hand(report, false)}>
                        {ACP_OPEN}
                      </Button>
                      <Button variant="tinted" className="min-h-[44px] flex-1" disabled={opening !== null} accessibilityLabel={`${ACP_SHARE}: ${report.title}`} onPress={() => hand(report, true)}>
                        {ACP_SHARE}
                      </Button>
                    </View>
                  ) : null}
                </View>
              ))}
              {others ? <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">{others}</Text> : null}
            </>
          ) : (
            <RowsSkeleton label="Se încarcă rapoartele" />
          )}
        </ScrollView>
      )}
      {data ? (
        <View className="border-t border-border bg-background px-[20px] pt-[10px]" style={{ paddingBottom: insets.bottom + 12 }}>
          <ToastLift />
          <Button className="min-h-[52px]" disabled={sending} accessibilityState={{ disabled: sending, busy: sending }} onPress={generate}>
            {sending ? ACP_GENERATING : data.generateLabel}
          </Button>
        </View>
      ) : null}
    </View>
  );
}
