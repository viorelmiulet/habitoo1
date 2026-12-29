import { useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { FlatList, RefreshControl, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Empty } from "@/components/app/Empty";
import { OwnerProblemView } from "@/components/app/OwnerProblemView";
import { type DecideAsk, DecideModal, PlatformLine, PlatformNote, PlatformStatus, RequestsSkeleton } from "@/components/app/PlatformParts";
import { Rise, useRise } from "@/components/app/Rise";
import { Segments } from "@/components/app/Segments";
import { TopBar, TopBarTitle } from "@/components/app/TopBar";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import { readable } from "@/lib/layout";
import type { OwnerProblem } from "@/lib/owner-listings";
import { PLATFORM_FILTERS, type PlatformDecision, type PlatformFilter, type PlatformSubscriptionRow, type PlatformSubscriptions, shownSubscriptions, SUBSCRIPTIONS_TITLE } from "@/lib/platform";
import { platformLoadProblem, problemText, useStore } from "@/lib/store";
import { useThemeColors } from "@/lib/theme";
import { cn } from "@/lib/utils";

/**
 * Cereri abonament: what each agency asks for beside what it has now, with „Activează” and „Respinge”. Each asks
 * first; the CRM decides again whether the request can still be answered. `focus` is the request a notification opened.
 */
export default function SubscriptionsScreen() {
  const { focus } = useLocalSearchParams<{ focus?: string }>();
  const rise = useRise();
  const { fetchPlatformSubscriptions, decidePlatformSubscription } = useStore();
  const insets = useSafeAreaInsets();
  const colors = useThemeColors();
  const toast = useToast();
  const [list, setList] = useState<PlatformSubscriptions | null>(null);
  const [problem, setProblem] = useState<OwnerProblem | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [filter, setFilter] = useState<PlatformFilter>("pending");
  const [asking, setAsking] = useState<{ row: PlatformSubscriptionRow; decision: PlatformDecision } | null>(null);
  const [busy, setBusy] = useState(false);
  /** What the CRM said about a request that had already been answered, by the request it is about. */
  const [already, setAlready] = useState<{ id: string; message: string } | null>(null);
  /** The requests answered on this visit: they stay in view until the screen is left. */
  const [answered, setAnswered] = useState<string[]>([]);
  const sending = useRef(false);
  const turn = useRef(0);

  const load = useCallback(
    (mode: "first" | "refresh" | "quiet") => {
      const mine = ++turn.current;
      if (mode === "first") setProblem(null);
      else if (mode === "refresh") setRefreshing(true);
      fetchPlatformSubscriptions()
        .then((answer) => {
          if (mine !== turn.current) return;
          setList(answer);
          setProblem(null);
        })
        .catch((error: unknown) => {
          if (mine !== turn.current) return;
          if (mode === "refresh") toast.show({ message: problemText(error, "Cererile nu au putut fi reîmprospătate.") });
          else if (mode === "first") setProblem(platformLoadProblem(error, "requests"));
        })
        .finally(() => {
          if (mine === turn.current) setRefreshing(false);
        });
    },
    [fetchPlatformSubscriptions, toast],
  );
  const seen = useRef(false);
  useFocusEffect(
    useCallback(() => {
      load(seen.current ? "quiet" : "first");
      seen.current = true;
    }, [load]),
  );

  const decide = (reason: string) => {
    // One answer at a time: a second tap while the first is on its way sends nothing.
    if (!asking || sending.current) return;
    sending.current = true;
    setBusy(true);
    const { row, decision } = asking;
    decidePlatformSubscription(row.id, decision, reason)
      .then((result) => {
        setList((before) => (before ? { ...before, requests: before.requests.map((r) => (r.id === result.request.id ? result.request : r)), pending: before.requests.filter((r) => (r.id === result.request.id ? result.request.pending : r.pending)).length } : before));
        setAlready(result.done ? null : { id: row.id, message: result.message });
        setAnswered((before) => (before.includes(row.id) ? before : [...before, row.id]));
        setAsking(null);
        if (result.done) toast.show({ message: result.message });
        load("quiet");
      })
      .catch((error: unknown) => toast.show({ message: problemText(error, "Cererea nu a putut fi rezolvată. Încearcă din nou.") }))
      .finally(() => {
        sending.current = false;
        setBusy(false);
      });
  };

  const rows = list ? shownSubscriptions(list.requests, filter, [...answered, focus]) : [];
  const ask: DecideAsk | null = asking ? (asking.decision === "approve" ? asking.row.approve : asking.row.reject) : null;
  const empty = filter === "pending" ? list?.empty : list?.emptyAll;

  return (
    <View className="flex-1 bg-background">
      <TopBar icon="platform-subscriptions" title={SUBSCRIPTIONS_TITLE}>
        <TopBarTitle>{SUBSCRIPTIONS_TITLE}</TopBarTitle>
      </TopBar>
      {problem ? (
        <OwnerProblemView problem={problem} onRetry={() => load("first")} />
      ) : (
        <FlatList
          data={rows}
          keyExtractor={(request) => request.id}
          contentInsetAdjustmentBehavior="never"
          contentContainerStyle={[readable, { flexGrow: 1, paddingHorizontal: 18, paddingBottom: insets.bottom + 24 }]}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load("refresh")} tintColor={colors.mutedForeground} />}
          ListHeaderComponent={
            list ? (
              <View className="pb-[14px]">
                <Segments label="Ce cereri se văd" options={PLATFORM_FILTERS} value={filter} onChange={setFilter} />
              </View>
            ) : undefined
          }
          ListEmptyComponent={!list ? <RequestsSkeleton label="Se încarcă cererile de abonament" /> : <Empty title={empty?.title ?? ""} description={empty?.description} />}
          ItemSeparatorComponent={Gap}
          renderItem={({ item, index }) => (
            <Rise by={rise} index={index}>
              <SubscriptionCard
                request={item}
                marked={item.id === focus}
                note={already?.id === item.id ? already.message : null}
                busy={busy}
                onDecide={(decision) => setAsking({ row: item, decision })}
              />
            </Rise>
          )}
        />
      )}
      <DecideModal ask={ask} busy={busy} onConfirm={decide} onCancel={() => (busy ? undefined : setAsking(null))} />
    </View>
  );
}

function SubscriptionCard({ request, marked, note, busy, onDecide }: { request: PlatformSubscriptionRow; marked: boolean; note: string | null; busy: boolean; onDecide: (decision: PlatformDecision) => void }) {
  return (
    <View className={cn("gap-[12px] rounded-[20px] border bg-card p-[16px]", marked ? "border-primary" : "border-card")}>
      <View className="gap-[6px]">
        <Text accessibilityRole="header" className="font-mx text-[17px] leading-[23px] text-foreground">
          {request.agencyName}
        </Text>
        <PlatformStatus label={request.statusLabel} tone={request.statusTone} />
      </View>
      <View className="gap-[10px]">
        <PlatformLine label="Plan cerut" value={request.requestedPlan} />
        <PlatformLine label="Plan actual" value={request.currentPlan} />
        <PlatformLine label="Preț" value={request.price} />
        <PlatformLine label="Solicitant" value={request.requester} />
        {request.note ? <PlatformLine label="Mesajul agenției" value={request.note} /> : null}
      </View>
      {request.resolved ? <Text className="font-m text-[14px] leading-[20px] text-muted-foreground">{request.resolved}</Text> : null}
      {note ? <PlatformNote tone="warning">{note}</PlatformNote> : null}
      {request.approve && request.reject ? (
        <View className="flex-row gap-[10px]">
          <Button variant="tinted" className="min-h-[48px] flex-1" disabled={busy} accessibilityLabel={`Respinge cererea agenției ${request.agencyName}`} onPress={() => onDecide("reject")}>
            Respinge
          </Button>
          <Button className="min-h-[48px] flex-1" disabled={busy} accessibilityLabel={`Activează abonamentul agenției ${request.agencyName}`} onPress={() => onDecide("approve")}>
            Activează
          </Button>
        </View>
      ) : null}
    </View>
  );
}

function Gap() {
  return <View className="h-[12px]" />;
}
