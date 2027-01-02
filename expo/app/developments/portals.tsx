import { useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { FlatList, KeyboardAvoidingView, Linking, Platform, Pressable, RefreshControl, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ConfirmModal, ProgressBar, Warning } from "@/components/app/DevelopmentParts";
import { Empty } from "@/components/app/Empty";
import { Icon } from "@/components/app/Icon";
import { SectionName } from "@/components/app/OwnerListingParts";
import { OwnerProblemView } from "@/components/app/OwnerProblemView";
import { PortalLogos } from "@/components/app/PortalLogos";
import { PortalSearchEmpty, PortalSearchField } from "@/components/app/PortalSearch";
import { TopBar, TopBarTitle } from "@/components/app/TopBar";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { useToast, ToastLift } from "@/components/ui/Toast";
import {
  cardAnnouncement,
  cardTicked,
  cardToggle,
  DEVELOPMENT_BACKGROUND_NOTE,
  DEVELOPMENT_CONFIRM,
  DEVELOPMENT_POLL_MS,
  DEVELOPMENT_PORTALS_HINT,
  DEVELOPMENT_SAVE,
  DEVELOPMENT_SAVING,
  type DevelopmentPortalCard,
  type DevelopmentPortals,
  jobProgress,
  keepDraft,
  portalChanges,
  portalChangesLine,
  type PortalDraft,
  portalInitialsOf,
  portalsBusy,
} from "@/lib/developments";
import { success, tick } from "@/lib/haptics";
import { readable } from "@/lib/layout";
import { portalGrid } from "@/lib/listing";
import { searchPortals } from "@/lib/portal-search";
import type { OwnerProblem } from "@/lib/owner-listings";
import { developmentLoadProblem, ownerActionProblem, useStore } from "@/lib/store";
import { brand, useThemeColors } from "@/lib/theme";
import { cn } from "@/lib/utils";

type Ask = { question: string; run: () => Promise<unknown> };

/** The development's portals: the site's ticks, states and messages. A portal in work is locked; the others stay free. */
export default function DevelopmentPortalsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const store = useStore();
  const { fetchDevelopmentPortals } = store;
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const viewport = useWindowDimensions();
  const grid = portalGrid(viewport.width, viewport.fontScale);
  const [data, setData] = useState<DevelopmentPortals | null>(null);
  const [problem, setProblem] = useState<OwnerProblem | null>(null);
  const [draft, setDraft] = useState<PortalDraft>({});
  const [failed, setFailed] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [ask, setAsk] = useState<Ask | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [query, setQuery] = useState("");
  const lock = useRef(false);

  const load = useCallback(
    (quiet: boolean) =>
      fetchDevelopmentPortals(id)
        .then((answer) => {
          setProblem(null);
          setData(answer);
          // A tick the agent changed stays theirs only where it still differs and the portal is still free.
          setDraft((was) => keepDraft(answer.cards, was));
        })
        .catch((error: unknown) => {
          if (!quiet) setProblem(developmentLoadProblem(error, "portals"));
        }),
    [id, fetchDevelopmentPortals],
  );

  useFocusEffect(
    useCallback(() => {
      void load(false);
    }, [load]),
  );

  const busy = portalsBusy(data);
  useEffect(() => {
    if (!busy) return;
    const timer = setInterval(() => void load(true), DEVELOPMENT_POLL_MS);
    return () => clearInterval(timer);
  }, [busy, load]);

  /** One request at a time: a second tap while the first is on its way does nothing. */
  const run = (work: () => Promise<{ message: string | null } | null>, fallback: string) => {
    if (lock.current) return;
    lock.current = true;
    setSending(true);
    setFailed(null);
    work()
      .then(async (answer) => {
        if (!answer) return;
        success();
        if (answer.message) toast.show({ message: answer.message });
        await load(true);
      })
      .catch((error: unknown) => setFailed(ownerActionProblem(error, fallback)))
      .finally(() => {
        lock.current = false;
        setSending(false);
        setAsk(null);
      });
  };

  // MA1: the search only hides cards; `changes` below is built from every card.
  const search = searchPortals(data?.cards ?? [], query);
  const changes = data ? portalChanges(data.cards, draft) : [];
  const save = (confirmed: boolean) =>
    run(async () => {
      const answer = await store.saveDevelopmentPortals(id, changes, confirmed);
      // A withdrawal comes back as the site's question: nothing was saved yet.
      if (answer.question) {
        const question = answer.question;
        setTimeout(() => setAsk({ question, run: async () => save(true) }), 0);
        return null;
      }
      if (answer.saved) setDraft({});
      return answer;
    }, "Portalurile nu au putut fi salvate. Încearcă din nou.");

  // Without the right to edit every card carries the same reason: it is said once, above the cards.
  const readOnly = data && !data.canEdit ? (data.cards[0]?.locked ?? null) : null;

  const card = (portal: DevelopmentPortalCard) => {
    const ticked = cardTicked(portal, draft);
    const why = portal.locked !== readOnly ? portal.locked : portal.working;
    const changed = ticked !== portal.checked;
    return (
      <View className="rounded-card bg-card" style={{ width: grid.card, borderWidth: ticked ? 2 : 1, borderColor: ticked ? brand.brass : colors.border, padding: ticked ? 11 : 12 }}>
        <Pressable
          accessibilityRole="checkbox"
          accessibilityLabel={cardAnnouncement(portal, ticked)}
          accessibilityState={{ checked: ticked, disabled: sending || portal.locked !== null }}
          aria-checked={ticked}
          disabled={sending || portal.locked !== null}
          className="min-h-[44px] gap-[8px] active:opacity-70"
          onPress={() => {
            const next = cardToggle(portal, draft);
            if (!next) return;
            tick();
            setDraft(next);
            setFailed(null);
          }}
        >
          <View className="flex-row items-start justify-between gap-[8px]">
            <PortalLogos logos={portal.logos} initials={portalInitialsOf(portal.name)} />
            <View className={cn("h-[26px] w-[26px] items-center justify-center rounded-full", portal.locked ? "opacity-40" : "")} style={ticked ? { backgroundColor: brand.brass } : { borderWidth: 1.5, borderColor: colors.mutedForeground }}>
              {ticked ? <Icon name="check" size={16} weight={2.4} color={brand.navy} /> : null}
            </View>
          </View>
          <Text className="font-mb text-[16px] leading-[21px] text-foreground">{portal.name}</Text>
          {portal.lines.map((line) => (
            <Text key={line} className="font-m text-[14px] leading-[19px] text-muted-foreground">
              {line}
            </Text>
          ))}
          {why ? <Text className={cn("font-ms text-[14px] leading-[19px]", portal.working ? "text-brass-text" : "text-muted-foreground")}>{why}</Text> : null}
          {changed ? <Text className="font-ms text-[14px] leading-[19px] text-brass-text">{ticked ? "Se publică la salvare." : "Se retrage la salvare."}</Text> : null}
          {portal.error ? (
            <Text selectable className="font-m text-[14px] leading-[19px] text-destructive">
              {portal.error}
            </Text>
          ) : null}
        </Pressable>
        {portal.resume ? (
          <Pressable
            accessibilityRole="button"
            disabled={sending}
            className="mt-[8px] min-h-[44px] items-center justify-center rounded-[12px] bg-primary/15 px-[10px] py-[6px] active:opacity-70"
            onPress={() => {
              const resume = portal.resume;
              if (resume) setAsk({ question: resume.question, run: async () => run(() => store.resumeDevelopmentPortal(id, portal.id), "Reluarea nu a putut fi pornită.") });
            }}
          >
            <Text className="text-center font-mb text-[14px] leading-[19px] text-foreground dark:text-brass-text">{portal.resume.label}</Text>
          </Pressable>
        ) : null}
        {portal.link ? (
          <Pressable accessibilityRole="link" className="min-h-[44px] justify-center self-start active:opacity-60" onPress={() => void Linking.openURL(portal.link?.url ?? "").catch(() => undefined)}>
            <Text className="font-ms text-[15px] leading-[20px] text-brass-text">{portal.link.label}</Text>
          </Pressable>
        ) : null}
      </View>
    );
  };

  const storia = data?.storia ?? null;
  const pending = portalChangesLine(changes.length);

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"} className="bg-background">
      <TopBar>
        <TopBarTitle>Portaluri</TopBarTitle>
      </TopBar>
      {problem && !data ? (
        <OwnerProblemView problem={problem} onRetry={() => void load(false)} />
      ) : (
        <FlatList
          data={search.visible}
          keyboardShouldPersistTaps="handled"
          key={grid.columns}
          numColumns={grid.columns}
          columnWrapperStyle={grid.columns > 1 ? { gap: grid.gap } : undefined}
          keyExtractor={(portal) => portal.id}
          contentInsetAdjustmentBehavior="never"
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              tintColor={colors.mutedForeground}
              onRefresh={() => {
                setRefreshing(true);
                void load(true).finally(() => setRefreshing(false));
              }}
            />
          }
          contentContainerStyle={{ width: "100%", maxWidth: grid.content, alignSelf: "center", padding: grid.margin, paddingBottom: 24, flexGrow: 1, gap: grid.gap }}
          ListHeaderComponent={
            data ? (
              <View className="gap-[10px]">
                {data.canEdit && data.cards.length > 0 ? <Text className="font-m text-[15px] leading-[21px] text-muted-foreground">{DEVELOPMENT_PORTALS_HINT}</Text> : null}
                {readOnly ? <Text className="font-m text-[15px] leading-[21px] text-muted-foreground">{readOnly}</Text> : null}
                {data.running.map((job) => (
                  <View key={job.id} className="gap-[8px] rounded-[18px] bg-card p-[14px]">
                    <Text accessibilityLiveRegion="polite" className="font-ms text-[14px] leading-[20px] text-foreground">
                      {job.line}
                    </Text>
                    <ProgressBar value={jobProgress({ ...job, running: true })} label={job.line} />
                  </View>
                ))}
                {data.running.length > 0 ? <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">{DEVELOPMENT_BACKGROUND_NOTE}</Text> : null}
                {data.notes.map((note) => (
                  <Warning key={note}>{note}</Warning>
                ))}
                {search.shown ? <PortalSearchField value={query} onChange={setQuery} /> : null}
              </View>
            ) : (
              <View accessibilityLabel="Se încarcă portalurile" className="flex-row flex-wrap" style={{ gap: grid.gap }}>
                {[0, 1, 2, 3].map((i) => (
                  <View key={i} className="h-[150px] rounded-card bg-card" style={{ width: grid.card }} />
                ))}
              </View>
            )
          }
          ListEmptyComponent={!data ? undefined : search.empty ? <PortalSearchEmpty onReset={() => setQuery("")} /> : <Empty title="Niciun portal pentru ansambluri" description="Portalurile agenției se activează și se conectează din Setări, pe site. Apoi apar aici." />}
          renderItem={({ item }) => card(item)}
          ListFooterComponent={
            data ? (
              <View className="gap-[14px] pt-[8px]" style={readable}>
                {data.last ? (
                  <View className="gap-[6px] rounded-[18px] bg-card p-[14px]">
                    <Text accessibilityRole="header" className="font-mb text-[15px] leading-[21px] text-foreground">
                      {data.last.title}
                    </Text>
                    <Text className="font-m text-[14px] leading-[20px] text-foreground">{data.last.line}</Text>
                    {data.last.errors.map((error, i) => (
                      <Text key={`${i}-${error}`} selectable className="font-m dark:font-ms text-[13px] leading-[18px] text-destructive">
                        {error}
                      </Text>
                    ))}
                  </View>
                ) : null}
                {storia ? (
                  <View className="gap-[8px] rounded-[18px] bg-card p-[14px]">
                    <SectionName>{storia.title}</SectionName>
                    <Text className="font-mb text-[16px] leading-[22px] text-foreground">{storia.status}</Text>
                    {storia.alerts.map((alert) => (
                      <Text key={alert} selectable className="font-m text-[14px] leading-[20px] text-destructive">
                        {alert}
                      </Text>
                    ))}
                    {storia.gate ? <Text className="font-m text-[14px] leading-[20px] text-muted-foreground">{storia.gate}</Text> : null}
                    <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">{storia.note}</Text>
                    {storia.units.map((unit) => (
                      <Text key={unit.id} className="font-m text-[14px] leading-[20px] text-foreground">
                        {unit.kind}: {unit.status}
                        {unit.error ? ` — ${unit.error}` : ""}
                      </Text>
                    ))}
                    {storia.canPublish ? (
                      <Button variant="tinted" className="min-h-[48px]" disabled={sending} onPress={() => run(() => store.requestDevelopmentStoria(id, false), "Operațiunea Storia nu a putut fi înscrisă.")}>
                        Publică pe Storia
                      </Button>
                    ) : null}
                    {storia.canWithdraw ? (
                      <Button variant="ghost" className="min-h-[48px]" disabled={sending} onPress={() => setAsk({ question: storia.withdrawQuestion, run: async () => run(() => store.requestDevelopmentStoria(id, true), "Operațiunea Storia nu a putut fi înscrisă.") })}>
                        Retrage de pe Storia
                      </Button>
                    ) : null}
                  </View>
                ) : null}
                <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">{data.contact}</Text>
              </View>
            ) : undefined
          }
        />
      )}
      {data?.canEdit && data.cards.length > 0 ? (
        <View className="gap-[6px] border-t border-border bg-background px-[20px] pt-[10px]" style={{ paddingBottom: insets.bottom + 12 }}>
          <ToastLift />
          {failed ? (
            <Text accessibilityRole="alert" className="font-ms text-[14px] leading-[19px] text-destructive">
              {failed}
            </Text>
          ) : pending ? (
            <Text className="font-ms text-[14px] leading-[19px] text-muted-foreground">{pending}</Text>
          ) : null}
          <Button className="min-h-[52px]" disabled={sending || changes.length === 0} accessibilityState={{ disabled: sending || changes.length === 0 }} style={changes.length === 0 ? { opacity: 0.5 } : undefined} onPress={() => save(false)}>
            {sending ? DEVELOPMENT_SAVING : DEVELOPMENT_SAVE}
          </Button>
        </View>
      ) : null}
      <ConfirmModal question={ask?.question ?? null} confirm={DEVELOPMENT_CONFIRM} busy={sending} onCancel={() => setAsk(null)} onConfirm={() => void ask?.run()} />
    </KeyboardAvoidingView>
  );
}
