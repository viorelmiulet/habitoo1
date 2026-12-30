import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { Pressable, RefreshControl, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AcpBadges, AcpLines, AcpNote } from "@/components/app/AcpParts";
import { RowsSkeleton } from "@/components/app/DevelopmentParts";
import { OwnerProblemView } from "@/components/app/OwnerProblemView";
import { TopBar, TopBarTitle } from "@/components/app/TopBar";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { useToast, ToastLift } from "@/components/ui/Toast";
import { ACP_CREATING, ACP_OPEN, acpLock, type AcpVersions } from "@/lib/acp";
import { success } from "@/lib/haptics";
import { readable } from "@/lib/layout";
import type { OwnerProblem } from "@/lib/owner-listings";
import { acpLoadProblem, ownerActionProblem, useStore } from "@/lib/store";
import { useThemeColors } from "@/lib/theme";

/** „Versiuni analiză”: every snapshot of one analysis; an older one opens as it was, a new one is made from today's market. */
export default function AcpVersionsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { fetchAcpVersions, createAcpVersion } = useStore();
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const [data, setData] = useState<AcpVersions | null>(null);
  const [problem, setProblem] = useState<OwnerProblem | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [sending, setSending] = useState(false);
  const lock = useRef(acpLock());

  const load = useCallback(
    (quiet: boolean) =>
      fetchAcpVersions(id)
        .then((answer) => {
          setProblem(null);
          setData(answer);
        })
        .catch((error: unknown) => {
          if (!quiet) setProblem(acpLoadProblem(error, "versions"));
        }),
    [id, fetchAcpVersions],
  );

  useFocusEffect(
    useCallback(() => {
      void load(false);
    }, [load]),
  );

  /** As on the site: the new version opens, also when its run could not finish, and the message says which. */
  const recalculate = () => {
    if (!lock.current.take()) return;
    setSending(true);
    createAcpVersion(id)
      .then((answer) => {
        if (answer.ok) success();
        if (answer.ok) toast.show({ message: answer.message });
        else toast.error(answer.message);
        router.replace({ pathname: "/acp/[id]", params: { id: answer.id } });
      })
      .catch((error: unknown) => toast.error(ownerActionProblem(error, "Recalcularea nu a putut fi finalizată.")))
      .finally(() => {
        lock.current.free();
        setSending(false);
      });
  };

  return (
    <View className="flex-1 bg-background">
      <TopBar>
        <TopBarTitle>Versiuni analiză</TopBarTitle>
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
              {data.historic ? <AcpNote>{data.historic}</AcpNote> : null}
              {data.empty ? <Text className="font-m text-[15px] leading-[21px] text-muted-foreground">{data.empty}</Text> : null}
              {data.versions.map((version) => (
                <Pressable
                  key={version.id}
                  accessibilityRole="button"
                  accessibilityState={{ disabled: version.current }}
                  accessibilityLabel={[version.title, version.current ? "afișată" : ACP_OPEN, version.line].join(", ")}
                  disabled={version.current}
                  onPress={() => router.push({ pathname: "/acp/[id]", params: { id: version.id } })}
                  className="gap-[8px] rounded-[18px] bg-card p-[14px] active:opacity-80"
                >
                  <View className="flex-row items-center justify-between gap-[8px]">
                    <Text className="flex-1 font-mb text-[16px] leading-[22px] text-foreground">{version.title}</Text>
                    {version.current ? null : <Text className="font-mb text-[14px] leading-[19px] text-brass-text">{ACP_OPEN}</Text>}
                  </View>
                  <AcpBadges badges={version.badges} />
                  <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">{version.line}</Text>
                  <AcpLines bare lines={version.rows} />
                </Pressable>
              ))}
            </>
          ) : (
            <RowsSkeleton label="Se încarcă versiunile" />
          )}
        </ScrollView>
      )}
      {data ? (
        <View className="border-t border-border bg-background px-[20px] pt-[10px]" style={{ paddingBottom: insets.bottom + 12 }}>
          <ToastLift />
          <Button className="min-h-[52px]" disabled={sending} accessibilityState={{ disabled: sending, busy: sending }} onPress={recalculate}>
            {sending ? ACP_CREATING : data.newVersionLabel}
          </Button>
        </View>
      ) : null}
    </View>
  );
}
