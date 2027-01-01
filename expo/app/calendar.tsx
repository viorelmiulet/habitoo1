import { router } from "expo-router";
import { TopBar, TopBarButton, TopBarTitle } from "@/components/app/TopBar";
import { Rise, useRise } from "@/components/app/Rise";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, FlatList, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ActivityRow } from "@/components/app/ActivityRow";
import { Choices } from "@/components/app/Choices";
import { LoadError } from "@/components/app/LoadError";
import { SkeletonRows } from "@/components/app/Skeleton";
import { Empty } from "@/components/app/Empty";
import { Segments } from "@/components/app/Segments";
import { SwitchPill } from "@/components/app/SwitchPill";
import { useNow } from "@/components/native";
import { MonthGrid, type YearMonth } from "@/components/ui/MonthGrid";
import { Text } from "@/components/ui/Text";
import { type Activity, type ActivityStatus, dayKey, dayMarks, isOverdue, monthRange } from "@/lib/agenda";
import { readable } from "@/lib/layout";
import { dayTitle, startOfDay } from "@/lib/schedule";
import { problemText, useStore } from "@/lib/store";
import { space, useThemeColors } from "@/lib/theme";
import { useHabiRoom } from "@/lib/habi-bubble-store";

type View_ = "month" | "list";
type Row = { kind: "title"; key: string; text: string } | { kind: "activity"; key: string; activity: Activity; showDay: boolean };

const VIEWS: { label: string; value: View_ }[] = [
  { label: "Calendar", value: "month" },
  { label: "Activități", value: "list" },
];
const STATUS_FILTERS: { value: ActivityStatus | "all"; label: string }[] = [
  { value: "planned", label: "Planificate" },
  { value: "done", label: "Finalizate" },
  { value: "cancelled", label: "Anulate" },
  { value: "all", label: "Toate" },
];
const ARROWS = { previous: "Luna anterioară", next: "Luna următoare" };

/** "Azi", "Mâine" or the day's date. */
const dayName = (date: Date, now: Date) => (dayKey(date) === dayKey(now) ? "Azi" : dayTitle(date, now));

const addMonths = ({ year, month }: YearMonth, n: number): YearMonth => {
  const d = new Date(year, month + n, 1);
  return { year: d.getFullYear(), month: d.getMonth() };
};

/** The agent's calendar and the Activități list, as on the site. */
export default function CalendarScreen() {
  // The last row can be scrolled above Habi's bubble.
  const habiRoom = useHabiRoom();
  const rise = useRise();
  const store = useStore();
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const now = useNow("minute");
  const today = useMemo(() => new Date(), []);
  const thisMonth = useMemo(() => ({ year: today.getFullYear(), month: today.getMonth() }), [today]);
  const [view, setView] = useState<View_>("month");
  const [month, setMonth] = useState<YearMonth>(thisMonth);
  const [selected, setSelected] = useState(dayKey(today));
  const [status, setStatus] = useState<ActivityStatus | "all">("planned");
  const [wholeAgency, setWholeAgency] = useState(false);
  const [monthItems, setMonthItems] = useState<Activity[] | null>(null);
  const [listItems, setListItems] = useState<Activity[] | null>(null);
  const [more, setMore] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const turn = useRef(0);
  const loadingMore = useRef(false);
  const { fetchActivities, agendaVersion } = store;
  const isAdmin = store.profile?.isAdmin === true;
  const mine = !(isAdmin && wholeAgency);

  const load = useCallback(() => {
    const mineTurn = ++turn.current;
    setFailed(null);
    const reading =
      view === "month"
        ? fetchActivities({ ...monthRange(month.year, month.month), mine }).then((page) => {
            if (mineTurn === turn.current) setMonthItems(page.activities);
          })
        : fetchActivities({ ...(status === "all" ? {} : { status }), mine, newestFirst: status !== "planned" }).then((page) => {
            if (mineTurn !== turn.current) return;
            setListItems(page.activities);
            setMore(page.hasMore);
          });
    reading.catch((error: unknown) => {
      if (mineTurn === turn.current) setFailed(problemText(error, "Activitățile nu au putut fi încărcate. Verifică internetul și încearcă din nou."));
    });
    // agendaVersion: a saved, ticked or deleted activity reads the list again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fetchActivities, mine, month, status, view, agendaVersion]);

  useEffect(load, [load]);

  const loadMore = () => {
    if (view !== "list" || !more || loadingMore.current || !listItems) return;
    loadingMore.current = true;
    const mineTurn = turn.current;
    fetchActivities({ ...(status === "all" ? {} : { status }), mine, newestFirst: status !== "planned", offset: listItems.length })
      .then((page) => {
        if (mineTurn !== turn.current) return;
        setListItems((before) => [...(before ?? []), ...page.activities.filter((a) => !(before ?? []).some((b) => b.id === a.id))]);
        setMore(page.hasMore);
      })
      .catch(() => undefined)
      .finally(() => {
        loadingMore.current = false;
      });
  };

  const marks = useMemo(() => dayMarks(monthItems ?? []), [monthItems]);
  const selectedDate = useMemo(() => {
    const [y, m, d] = selected.split("-").map(Number);
    return new Date(y ?? 0, (m ?? 1) - 1, d ?? 1);
  }, [selected]);

  const items = view === "month" ? monthItems : listItems;
  const rows: Row[] = useMemo(() => {
    if (!items) return [];
    if (view === "month") return items.filter((a) => dayKey(new Date(a.at)) === selected).map((activity) => ({ kind: "activity" as const, key: activity.id, activity, showDay: false }));
    const out: Row[] = [];
    const overdue = items.filter((a) => isOverdue(a, now));
    if (overdue.length > 0) {
      out.push({ kind: "title", key: "overdue", text: "Restanțe" });
      for (const activity of overdue) out.push({ kind: "activity", key: activity.id, activity, showDay: true });
    }
    let day = "";
    for (const activity of items) {
      if (isOverdue(activity, now)) continue;
      const key = dayKey(new Date(activity.at));
      if (key !== day) {
        day = key;
        out.push({ kind: "title", key: `day-${key}`, text: dayName(startOfDay(new Date(activity.at)), now) });
      }
      out.push({ kind: "activity", key: activity.id, activity, showDay: false });
    }
    return out;
  }, [items, now, selected, view]);

  const add = () => {
    const at = new Date(selectedDate);
    at.setHours(10, 0, 0, 0);
    router.push({ pathname: "/activity-form", params: view === "month" && selected !== dayKey(today) ? { at: at.toISOString() } : {} });
  };

  return (
    <View className="flex-1 bg-background">
      <TopBar icon="calendar" title="Calendar" trailing={<TopBarButton gold icon="plus" label="Activitate nouă" onPress={add} />}>
        <TopBarTitle>Calendar</TopBarTitle>
      </TopBar>
    <FlatList
      className="flex-1"
      data={rows}
      keyExtractor={(row) => row.key}
      contentInsetAdjustmentBehavior="never"
      contentContainerStyle={[readable, { paddingBottom: insets.bottom + space.group + habiRoom, flexGrow: 1 }]}
      onEndReachedThreshold={0.6}
      onEndReached={loadMore}
      ListHeaderComponent={
        <View>
          <View className="gap-item px-margin">
            <Segments label="Vedere" options={VIEWS} value={view} onChange={setView} />
            {isAdmin ? (
              <View className="min-h-[60px] flex-row items-center gap-item rounded-card bg-card px-inset py-stack">
                <View className="flex-1">
                  <Text className="font-ms text-[16px] leading-[22px]">Toată agenția</Text>
                  <Text variant="caption" className="text-[14px] leading-[19px]">Și activitățile colegilor</Text>
                </View>
                <SwitchPill label="Toată agenția, și activitățile colegilor" value={wholeAgency} onChange={setWholeAgency} />
              </View>
            ) : null}
            {view === "list" ? <Choices label="Filtrează după stare" options={STATUS_FILTERS} value={status} onChange={setStatus} /> : null}
          </View>
          {view === "month" ? (
            <View className="mt-item">
              <MonthGrid
                marks={marks}
                selected={selected}
                onSelect={setSelected}
                onMonthChange={setMonth}
                initialMonth={thisMonth}
                range={{ from: addMonths(thisMonth, -12), to: addMonths(thisMonth, 12) }}
                tint={colors.primary}
                onTint={colors.primaryForeground}
                today={today}
                futureDays
                arrowLabels={ARROWS}
              />
              <Text accessibilityRole="header" className="mt-item px-margin font-mx tracking-[-0.5px] text-[20px] leading-[26px]">
                {dayName(selectedDate, now)}
              </Text>
            </View>
          ) : null}
          {failed ? <LoadError message={failed} onRetry={load} /> : items === null ? <SkeletonRows className="mt-item" count={4} /> : null}
        </View>
      }
      ListEmptyComponent={
        items === null || failed ? undefined : view === "month" ? (
          <Empty title="Nimic în această zi" description="Adaugă o vizionare, un apel sau o sarcină." action={{ label: "Adaugă o activitate", onPress: add }} />
        ) : (
          <Empty
            title={status === "planned" ? "Nicio activitate planificată" : "Nicio activitate aici"}
            description="Activitățile tale din Habitoo apar aici."
            action={{ label: "Adaugă o activitate", onPress: add }}
          />
        )
      }
      ListFooterComponent={view === "list" && more ? <ActivityIndicator className="my-inset" /> : undefined}
      renderItem={({ item, index }) => (
          <Rise by={rise} index={index}>
            {item.kind === "title" ? (
          <Text accessibilityRole="header" className="mt-item px-margin font-mb text-[17px] leading-[22px] text-muted-foreground">
            {item.text}
          </Text>
        ) : (
          <ActivityRow activity={item.activity} now={now} showDay={item.showDay} showAgent={!mine} />
        )}
          </Rise>
        )}
    />
    </View>
  );
}
