import { router, Stack, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FlatList, KeyboardAvoidingView, Platform, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Empty } from "@/components/app/Empty";
import { LoadError } from "@/components/app/LoadError";
import { StateLine, TickRow } from "@/components/app/PortalHubParts";
import { PortalLogos } from "@/components/app/PortalLogos";
import { PortalSearchEmpty, PortalSearchField } from "@/components/app/PortalSearch";
import { SkeletonRows } from "@/components/app/Skeleton";
import { SwitchPill } from "@/components/app/SwitchPill";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { ToastLift, useToast } from "@/components/ui/Toast";
import { heldSelection } from "@/lib/bulk-selection";
import { success } from "@/lib/haptics";
import { readable } from "@/lib/layout";
import { portalInitials } from "@/lib/listing";
import { type BulkActivity, bulkApplyLabel, bulkChanged, bulkChosen, bulkExceeded, bulkPolls, bulkRequest, bulkShare, type BulkState } from "@/lib/portal-hub";
import { searchPortals } from "@/lib/portal-search";
import { problemText, useStore } from "@/lib/store";
import { space } from "@/lib/theme";
import { cn } from "@/lib/utils";

/**
 * Publication or withdrawal of several listings at once, through the site's queue. First the portals, with the
 * numbers the CRM read for the chosen listings; „Aplică” is the confirmation. Then the progress and the result on
 * every listing, which keeps running with the app closed.
 */
export default function PortalBulkScreen() {
  const { mode } = useLocalSearchParams<{ mode?: string }>();
  const enabled = mode !== "withdraw";
  const { fetchBulkState, startBulk, fetchBulkActivity } = useStore();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const ids = useMemo(() => heldSelection(), []);
  const [state, setState] = useState<BulkState | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [ticked, setTicked] = useState<Record<string, boolean>>({});
  const [promoted, setPromoted] = useState<Record<string, boolean>>({});
  const [query, setQuery] = useState("");
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [jobs, setJobs] = useState<string[] | null>(null);
  const [activity, setActivity] = useState<BulkActivity | null>(null);
  const [activityFailed, setActivityFailed] = useState<string | null>(null);
  const round = useRef(0);
  const started = useRef(false);

  const load = useCallback(() => {
    if (ids.length === 0) return;
    setFailed(null);
    setState(null);
    fetchBulkState(ids, enabled)
      .then(setState)
      .catch((error: unknown) => setFailed(problemText(error, "Starea anunțurilor pe portaluri nu a putut fi citită. Nu am schimbat nimic.")));
  }, [fetchBulkState, ids, enabled]);
  useEffect(load, [load]);

  const readActivity = useCallback(() => {
    if (!jobs) return;
    fetchBulkActivity({ jobIds: jobs, enabled, round: round.current++ })
      .then((answer) => {
        setActivity(answer);
        setActivityFailed(null);
      })
      .catch((error: unknown) => setActivityFailed(problemText(error, "Progresul nu a putut fi citit.")));
  }, [fetchBulkActivity, jobs, enabled]);
  useEffect(readActivity, [readActivity]);
  // While something runs, the progress is read again every few seconds; it stops when everything is finished.
  const polls = jobs !== null && bulkPolls(activity, started.current);
  useEffect(() => {
    if (!polls) return;
    const timer = setInterval(readActivity, 2500);
    return () => clearInterval(timer);
  }, [polls, readActivity]);

  const portals = state?.portals ?? [];
  const search = searchPortals(portals, query);
  const chosen = bulkChosen(portals, ticked);
  const changed = bulkChanged(portals, ticked);
  const exceeded = bulkExceeded(portals, ticked);

  const apply = () => {
    const request = bulkRequest({ ids, state, ticked, promoted, enabled, pressed: true });
    if (!request || sending) return;
    setSending(true);
    setProblem(null);
    startBulk(request)
      .then((answer) => {
        if (!answer.started) {
          // The CRM read the state again and found nothing to change: said, then the numbers are read again.
          toast.show({ message: answer.message });
          load();
          return;
        }
        success();
        started.current = true;
        setJobs(answer.jobIds);
        toast.show({ message: answer.message });
      })
      .catch((error: unknown) => setProblem(problemText(error, "Acțiunea în grup nu a putut fi pornită. Nu am schimbat nimic.")))
      .finally(() => setSending(false));
  };

  const title = state?.title ?? (enabled ? "Publică pe portaluri" : "Retrage de pe portaluri");

  if (jobs) {
    const done = activity !== null && !polls;
    return (
      <View className="flex-1 bg-background">
        <Stack.Screen options={{ title }} />
        <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={[readable, { padding: space.margin, paddingBottom: space.group, gap: 12 }]}>
          {activityFailed && !activity ? <LoadError message={activityFailed} onRetry={readActivity} /> : null}
          {!activity && !activityFailed ? <SkeletonRows count={3} /> : null}
          {activity?.actions.map((action) => (
            <View key={String(action.enabled)} className="gap-[8px] rounded-card bg-card p-inset" accessibilityLiveRegion="polite">
              <Text accessibilityRole="header" className="font-mb text-[17px] leading-[23px] text-foreground">
                {action.title}
              </Text>
              <Text className="font-ms text-[15px] leading-[21px] text-foreground" style={{ fontVariant: ["tabular-nums"] }}>
                {action.line}
              </Text>
              {action.active ? (
                <View accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: action.total, now: action.finished }} className="h-[6px] overflow-hidden rounded-full bg-muted">
                  <View className="h-full rounded-full bg-brass-text" style={{ width: `${Math.round(bulkShare(action) * 100)}%` }} />
                </View>
              ) : null}
              {action.portals.map((portal) => (
                <View key={portal.id} className="gap-[2px]">
                  <Text className={cn("font-ms text-[14px] leading-[20px]", portal.bad ? "text-destructive" : "text-foreground")}>{portal.line}</Text>
                  {portal.reasons.map((reason) => (
                    <Text key={reason} className="pl-[12px] font-m text-[14px] leading-[20px] text-muted-foreground">
                      {reason}
                    </Text>
                  ))}
                </View>
              ))}
            </View>
          ))}
          {activity?.note ? <Text variant="caption" className="text-[14px] leading-[19px]">{activity.note}</Text> : null}
          {activity && activity.listings.length > 0 ? (
            <Text accessibilityRole="header" className="pt-[4px] font-mb text-[16px] leading-[22px] text-foreground">
              Rezultatul pe fiecare anunț
            </Text>
          ) : null}
          {activity?.listings.map((listing) => (
            <View key={listing.id} className="gap-[6px] rounded-card bg-card p-inset">
              <Text className="font-mb text-[15px] leading-[21px] text-foreground">{listing.title}</Text>
              {listing.lines.map((line) => (
                <StateLine key={line.text} label={line.text} tone={line.tone} />
              ))}
            </View>
          ))}
        </ScrollView>
        <View className="gap-[8px] border-t border-border bg-background px-[20px] pt-[10px]" style={{ paddingBottom: insets.bottom + 12 }}>
          <ToastLift />
          <Button className="min-h-[52px]" variant={done ? "default" : "tinted"} onPress={() => router.back()}>
            {done ? "Închide" : "Înapoi la listă"}
          </Button>
        </View>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"} className="bg-background">
      <Stack.Screen options={{ title }} />
      {ids.length === 0 ? (
        <Empty title="Niciun anunț ales" description="Alege anunțurile din lista de proprietăți, apoi apasă „Publică” sau „Retrage”." action={{ label: "Înapoi la listă", onPress: () => router.back() }} />
      ) : failed ? (
        <LoadError message={failed} onRetry={load} />
      ) : !state ? (
        <View accessibilityLabel="Se încarcă starea anunțurilor…">
          <SkeletonRows className="mt-inset" count={4} />
        </View>
      ) : (
        <>
          <FlatList
            data={search.visible}
            keyExtractor={(portal) => portal.id}
            keyboardShouldPersistTaps="handled"
            contentInsetAdjustmentBehavior="automatic"
            contentContainerStyle={[readable, { padding: space.margin, paddingBottom: space.group, flexGrow: 1 }]}
            ListHeaderComponent={
              <View className="gap-item pb-item">
                <Text className="font-ms text-[15px] leading-[21px] text-foreground">{state.description}</Text>
                {search.shown ? <PortalSearchField value={query} onChange={setQuery} /> : null}
              </View>
            }
            ListEmptyComponent={search.empty ? <PortalSearchEmpty onReset={() => setQuery("")} /> : <Empty title="Niciun portal activat" description="Portalurile agenției se activează din Setări agenție → Portaluri." />}
            ItemSeparatorComponent={Separator}
            renderItem={({ item }) => {
              const on = item.selectable && ticked[item.id] === true;
              return (
                <View className={cn("gap-[8px] rounded-card bg-card p-[14px]", item.selectable ? "" : "opacity-60")}>
                  <TickRow label={`${item.name}, ${item.line}`} checked={on} disabled={!item.selectable || sending} onChange={(next) => setTicked((was) => ({ ...was, [item.id]: next }))}>
                    <View className="flex-row items-center gap-[10px]">
                      <PortalLogos logos={item.logos} initials={portalInitials(item.name)} size={32} />
                      <Text className="flex-1 font-mb text-[16px] leading-[22px] text-foreground">{item.name}</Text>
                    </View>
                    <Text className="mt-[4px] font-m text-[14px] leading-[20px] text-foreground" style={{ fontVariant: ["tabular-nums"] }}>
                      {item.line}
                    </Text>
                    {on && item.ineligible ? <Text className="font-m text-[13px] leading-[18px] text-muted-foreground dark:font-ms">{item.ineligible}</Text> : null}
                    {on && item.slots ? <Text className={cn("font-m text-[13px] leading-[18px] dark:font-ms", item.exceeded ? "text-destructive" : "text-muted-foreground")}>{item.slots}</Text> : null}
                  </TickRow>
                  {on && item.promotion ? (
                    <View className="min-h-[44px] flex-row items-center justify-between gap-[12px] pl-[38px]">
                      <Text className="flex-1 font-ms text-[14px] leading-[20px] text-foreground">{state.promoteLabel}</Text>
                      <SwitchPill label={`${item.name}: ${state.promoteLabel}`} value={promoted[item.id] === true} disabled={sending} onChange={(next) => setPromoted((was) => ({ ...was, [item.id]: next }))} />
                    </View>
                  ) : null}
                </View>
              );
            }}
            ListFooterComponent={
              <View className="gap-item pt-item">
                {state.blocked ? (
                  <View className="gap-[4px] rounded-card bg-destructive/10 p-inset">
                    <Text className="font-mb text-[15px] leading-[21px] text-foreground">{state.blocked.title}</Text>
                    {state.blocked.messages.map((message) => (
                      <Text key={message} className="font-m text-[14px] leading-[20px] text-foreground">
                        {message}
                      </Text>
                    ))}
                  </View>
                ) : null}
                {state.warning ? <Text className="rounded-card bg-destructive/10 p-inset font-m text-[14px] leading-[20px] text-foreground">{state.warning}</Text> : null}
              </View>
            }
          />
          <View className="gap-[8px] border-t border-border bg-background px-[20px] pt-[10px]" style={{ paddingBottom: insets.bottom + 12 }}>
            <ToastLift />
            <Text accessibilityRole={problem || exceeded ? "alert" : "text"} accessibilityLiveRegion="polite" className={cn("font-ms text-[14px] leading-[19px]", problem || exceeded ? "text-destructive" : "text-muted-foreground")}>
              {problem ?? exceeded ?? (chosen.length === 0 ? "Bifează portalurile." : chosen.length === 1 ? "1 portal bifat" : `${chosen.length} portaluri bifate`)}
            </Text>
            <Button className="min-h-[52px]" disabled={sending || changed === 0 || exceeded !== null} onPress={apply}>
              {sending ? "Se pornește…" : bulkApplyLabel(changed)}
            </Button>
          </View>
        </>
      )}
    </KeyboardAvoidingView>
  );
}

function Separator() {
  return <View className="h-[8px]" />;
}
