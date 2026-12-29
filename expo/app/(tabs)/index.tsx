import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Pressable, ScrollView, useWindowDimensions, View } from "react-native";

import { Icon } from "@/components/app/Icon";
import { LoadError } from "@/components/app/LoadError";
import { SkeletonBlock, SkeletonRows } from "@/components/app/Skeleton";
import { useNow } from "@/components/native";
import { TabActionFab } from "@/components/tab-action";
import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import { success, tick } from "@/lib/haptics";
import type { AiOverview } from "@/lib/ai";
import { daySummary, daySummaryParts, greeting, soonLabel, type WaitingRow, waitingRows } from "@/lib/home";
import { GRID_GAP, GRID_LEAD, type GridItem, gridCellWidth, gridColumns, homeGrid } from "@/lib/home-grid";
import { badgeText } from "@/lib/inbox";
import { readable, READABLE_WIDTH } from "@/lib/layout";
import { isSampleData } from "@/lib/sample-data";
import { clock, initials, isSameDay, longDate, nextViewing, type Viewing } from "@/lib/schedule";
import { call, directions, useTabPadding } from "@/lib/screen";
import { problemText, useStore } from "@/lib/store";
import { tabAction } from "@/lib/tabs";
import { brand, useChrome, useThemeColors, useWaitingTones } from "@/lib/theme";
import { cn } from "@/lib/utils";

const TABULAR = { fontVariant: ["tabular-nums" as const] };

/** Where a viewing takes place, in the fewest words. */
const place = (viewing: Viewing) => viewing.property?.zone || viewing.property?.title || viewing.title;

export default function TodayScreen() {
  const store = useStore();
  const colors = useThemeColors();
  const chrome = useChrome();
  const pad = useTabPadding();
  const now = useNow("minute");
  const toast = useToast();

  const next = nextViewing(store.viewings, now);
  // The plate carries the next viewing; the list under it holds the rest of the day.
  const today = store.viewings.filter((v) => isSameDay(v.at, now) && v.id !== next?.id);
  const allAhead = today.every((v) => !v.done && v.at.getTime() >= now.getTime());
  const waiting = waitingRows(store.inbox, now, store.waiting);
  const viewingTime = next && isSameDay(next.at, now) ? clock(next.at) : null;
  const profileName = store.profile?.name?.trim() || null;
  // The bell counts what the Notificări screen lists as unread.
  const unread = badgeText(store.inbox.notifications);

  // The grid: everything beyond the bottom bar. „Agenți” and „Setări agenție” only for the agency's administrator (the
  // made-up records show them); Studio AI and Floor Planner leave it when the CRM says the agency has them switched off.
  const { fetchAiOverview } = store;
  const [overview, setOverview] = useState<AiOverview | null>(lastOverview);
  useFocusEffect(
    useCallback(() => {
      let live = true;
      fetchAiOverview()
        .then((answer) => {
          lastOverview = answer;
          if (live) setOverview(answer);
        })
        .catch(() => undefined);
      return () => {
        live = false;
      };
    }, [fetchAiOverview]),
  );
  const groups = homeGrid({ isAdmin: store.profile?.isAdmin === true || isSampleData(), ai: overview });
  // Four on a row; fewer when the phone's text size is set so large that a name would no longer fit under its icon.
  const { width: windowWidth, fontScale } = useWindowDimensions();
  const gridWidth = Math.min(windowWidth, READABLE_WIDTH) - 40;
  const cell = gridCellWidth(gridWidth, gridColumns(gridWidth, fontScale));

  const setDone = (viewing: Viewing, done: boolean) => {
    if (done) success();
    else tick();
    store
      .setViewingDone(viewing.id, done)
      .then(() => {
        if (done) {
          toast.show({
            message: "Vizionare bifată",
            action: { label: "Anulează", onPress: () => void store.setViewingDone(viewing.id, false).catch(() => undefined) },
          });
        }
      })
      .catch((error: unknown) => toast.show({ message: problemText(error, "Vizionarea nu a putut fi salvată") }));
  };

  return (
    <View className="flex-1 bg-background">
      <ScrollView contentContainerStyle={[readable, pad, { paddingHorizontal: 20, gap: 16 }]}>
        <View className="gap-[6px]">
          <View className="flex-row items-center gap-[10px]">
            <Text className="flex-1 font-ms text-[13px] leading-[18px] text-muted-foreground">{longDate(now).toLowerCase()}</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={unread ? `Notificări, ${unread} necitite` : "Notificări"}
              onPress={() => router.push("/notifications")}
              className="h-[44px] w-[44px] items-center justify-center rounded-full bg-card active:opacity-70"
            >
              <Icon name="bell" size={22} color={colors.foreground} />
              {unread ? (
                <View className="absolute right-[-3px] top-[-3px] h-[20px] min-w-[24px] items-center justify-center rounded-full border-2 border-background bg-destructive px-[2px]">
                  <Text className="font-mx text-[11px] leading-[16px] text-destructive-foreground">{unread}</Text>
                </View>
              ) : null}
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Cont"
              onPress={() => router.push("/account")}
              className="h-[44px] w-[44px] items-center justify-center rounded-full active:opacity-70"
              style={{ backgroundColor: chrome.accent }}
            >
              {profileName ? (
                <Text className="font-mx text-[15px] leading-[21px]" style={{ color: chrome.onAccent }}>
                  {initials(profileName)}
                </Text>
              ) : (
                <Icon name="user" size={22} color={chrome.onAccent} />
              )}
            </Pressable>
          </View>
          <Text accessibilityRole="header" className="font-mx text-[25px] leading-[32px] tracking-[-0.5px] text-foreground">
            {greeting(now, profileName)}
          </Text>
          {store.state === "ready" ? (
            <Text accessibilityLabel={daySummary(store.inbox.newLeads, viewingTime)} className="font-m text-[15px] leading-[22px] text-muted-foreground">
              {daySummaryParts(store.inbox.newLeads, viewingTime).map((part, i) =>
                part.strong ? (
                  <Text key={i} className="font-mb text-[15px] leading-[22px] text-foreground">
                    {part.text}
                  </Text>
                ) : (
                  part.text
                ),
              )}
            </Text>
          ) : null}
        </View>

        {store.state === "loading" ? (
          <View className="mx-[-20px]">
            <SkeletonBlock className="mx-margin h-[170px]" />
            <SkeletonRows className="mt-inset" count={3} />
          </View>
        ) : store.state !== "ready" ? (
          <View className="mx-[-20px]">
            <LoadError message={store.problem ?? "Datele agenției nu au putut fi încărcate."} onRetry={store.state === "error" ? store.reload : undefined} />
          </View>
        ) : (
          <>
            {next ? <NextPlate viewing={next} now={now} /> : <EmptyPlate hasData={store.viewings.some((v) => isSameDay(v.at, now))} />}

            {waiting.length > 0 ? (
              <View className="gap-[8px]">
                <SectionLabel>Te așteaptă</SectionLabel>
                <View className="overflow-hidden rounded-[20px] bg-card">
                  {waiting.map((row, i) => (
                    <View key={row.key}>
                      {i > 0 ? <View className="ml-[66px] h-[1px] bg-border" /> : null}
                      <WaitingRowView row={row} />
                    </View>
                  ))}
                </View>
              </View>
            ) : null}

            {today.length > 0 ? (
              <View className="gap-[8px]">
                <SectionLabel>{allAhead ? "Mai târziu azi" : "Programul de azi"}</SectionLabel>
                <View className="overflow-hidden rounded-[20px] bg-card">
                  {today.map((viewing, i) => (
                    <View key={viewing.id}>
                      {i > 0 ? <View className="ml-[76px] h-[1px] bg-border" /> : null}
                      <AgendaRow viewing={viewing} onToggle={() => setDone(viewing, !viewing.done)} />
                    </View>
                  ))}
                </View>
              </View>
            ) : null}
          </>
        )}

        {/* Shown whatever happens to the day's data above: the functions do not depend on it. */}
        <View className="gap-[16px]">
          <View className="flex-row">
            <GridCell item={GRID_LEAD} width={cell} />
          </View>
          {groups.map((group) => (
            <View key={group.title} className="gap-[10px]">
              <SectionLabel>{group.title}</SectionLabel>
              <View className="flex-row flex-wrap" style={{ gap: GRID_GAP }}>
                {group.items.map((item) => (
                  <GridCell key={item.key} item={item} width={cell} />
                ))}
              </View>
            </View>
          ))}
        </View>
      </ScrollView>
      <TabActionFab action={tabAction} />
    </View>
  );
}

/** The name of a group on this screen. */
function SectionLabel({ children }: { children: string }) {
  return (
    <Text accessibilityRole="header" className="font-mb text-[15px] leading-[20px] text-foreground">
      {children}
    </Text>
  );
}

/** The agency's door plate: where the agent is due next. */
function NextPlate({ viewing, now }: { viewing: Viewing; now: Date }) {
  const { property, person } = viewing;
  const title = property?.title ?? viewing.title;
  const address = property?.address ?? "";
  const phone = person?.phone ?? null;
  return (
    <View
      className="gap-[12px] rounded-[24px] bg-plate p-[16px] dark:border dark:border-border"
      style={{ shadowColor: brand.navy, shadowOpacity: 0.18, shadowRadius: 16, shadowOffset: { width: 0, height: 8 }, elevation: 4 }}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Următoarea vizionare la ${clock(viewing.at)}, ${title}${address ? `, ${address}` : ""}`}
        disabled={!property}
        onPress={() => property && router.push(`/property/${property.id}`)}
        className="gap-[12px] active:opacity-80"
      >
        <View className="flex-row items-center justify-between">
          <Text className="font-ms text-[13px] leading-[18px] text-on-plate-muted">Următoarea vizionare</Text>
          <Text className="font-ms text-[13px] leading-[18px] text-brass">{soonLabel(viewing.at, now)}</Text>
        </View>
        <View className="flex-row items-center gap-[14px]">
          <Text className="font-mx text-[42px] leading-[46px] tracking-[-1.26px] text-brass" style={TABULAR}>
            {clock(viewing.at)}
          </Text>
          <View className="min-w-0 flex-1">
            <Text className="font-mb text-[16px] leading-[22px] text-on-plate" numberOfLines={2}>
              {title}
            </Text>
            {address ? (
              <Text className="font-m text-[14px] leading-[19px] text-on-plate-muted" numberOfLines={1}>
                {address}
              </Text>
            ) : null}
            {person ? (
              <Text className="font-m text-[14px] leading-[19px] text-on-plate-muted" numberOfLines={1}>
                cu {person.name}
              </Text>
            ) : null}
          </View>
        </View>
      </Pressable>

      {address || phone ? (
        <View className="flex-row gap-[8px]">
          {address ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => directions(address)}
              className="h-[46px] flex-1 flex-row items-center justify-center gap-[8px] rounded-[14px] bg-brass active:opacity-80"
            >
              <Icon name="pin" size={18} color={brand.navy} weight={2} />
              <Text className="font-mb text-[16px] leading-[22px] text-[#0e1e2b]">Traseu</Text>
            </Pressable>
          ) : null}
          {person && phone ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Sună-l pe ${person.name}`}
              onPress={() => call(phone)}
              className="h-[46px] flex-1 flex-row items-center justify-center gap-[8px] rounded-[14px] bg-white/[0.12] active:bg-white/20"
            >
              <Icon name="phone" size={18} color={brand.onPlate} weight={2} />
              <Text className="font-mb text-[16px] leading-[22px] text-on-plate">Sună</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

/** What the CRM last said about the AI functions, kept while the app is open so the grid does not blink. */
let lastOverview: AiOverview | null = null;

/** One function of the app: its symbol in a circle and its short name under it, on as many lines as its words need. The whole cell opens it. */
function GridCell({ item, width }: { item: GridItem; width: number }) {
  const colors = useThemeColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={item.name}
      onPress={() => router.push(item.params ? { pathname: item.pathname, params: item.params } : item.pathname)}
      className="min-h-[44px] items-center gap-[6px] py-[4px] active:opacity-70"
      style={{ width }}
    >
      <View className="h-[52px] w-[52px] items-center justify-center rounded-full bg-card">
        <Icon name={item.icon} size={24} color={colors.foreground} weight={1.9} />
      </View>
      <Text className="self-stretch text-center font-ms text-[12px] leading-[16px] text-foreground">{item.label}</Text>
    </Pressable>
  );
}

function EmptyPlate({ hasData }: { hasData: boolean }) {
  return (
    <View className="rounded-[24px] bg-plate p-[16px] dark:border dark:border-border">
      <Text className="font-mb text-[16px] leading-[22px] text-on-plate">{hasData ? "Ai terminat vizionările de azi" : "Nicio vizionare azi"}</Text>
      <Text className="font-m text-[14px] leading-[19px] text-on-plate-muted">
        {hasData ? "Nu mai ai nimic în programul de azi." : "Vizionările programate în Habitoo apar aici."}
      </Text>
    </View>
  );
}

function AgendaRow({ viewing, onToggle }: { viewing: Viewing; onToggle: () => void }) {
  const colors = useThemeColors();
  const chrome = useChrome();
  const { property, person } = viewing;
  const struck = viewing.done ? { textDecorationLine: "line-through" as const } : undefined;
  return (
    <View className="min-h-[60px] flex-row items-center gap-[12px] pl-[16px] pr-[8px]">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${clock(viewing.at)}, ${place(viewing)}${person ? `, cu ${person.name}` : ""}`}
        disabled={!property}
        onPress={() => property && router.push(`/property/${property.id}`)}
        className="min-h-[60px] flex-1 flex-row items-center gap-[12px] py-[10px] active:opacity-70"
      >
        <Text className={cn("w-[48px] font-mb text-[16px] leading-[21px]", viewing.done ? "text-muted-foreground" : "text-brass-text")} style={TABULAR}>
          {clock(viewing.at)}
        </Text>
        <View className="min-w-0 flex-1">
          <Text className={cn("font-ms text-[15px] leading-[20px]", viewing.done ? "text-muted-foreground" : "text-foreground")} style={struck} numberOfLines={2}>
            {place(viewing)}
          </Text>
          {person ? (
            <Text className="font-m text-[13px] leading-[18px] text-muted-foreground" numberOfLines={1}>
              vizionare cu {person.name}
            </Text>
          ) : null}
        </View>
      </Pressable>
      <Pressable
        accessibilityRole="checkbox"
        accessibilityState={{ checked: viewing.done }}
        accessibilityLabel={viewing.done ? "Vizionare făcută" : "Bifează vizionarea"}
        onPress={onToggle}
        className="h-[44px] w-[44px] items-center justify-center active:opacity-60"
      >
        {viewing.done ? (
          <Icon name="checkcircle" size={26} color={colors.brassText} weight={2} />
        ) : (
          <View className="h-[24px] w-[24px] rounded-full border-2" style={{ borderColor: chrome.ring }} />
        )}
      </Pressable>
    </View>
  );
}

/** One thing waiting for the agent: a tinted circle, up to two lines and a chevron; the whole row opens it. */
function WaitingRowView({ row }: { row: WaitingRow }) {
  const colors = useThemeColors();
  const tone = useWaitingTones()[row.tone];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={row.subtitle ? `${row.title}, ${row.subtitle}` : row.title}
      onPress={() => router.push(row.pathname)}
      className="min-h-[60px] flex-row items-center gap-[12px] px-[14px] active:bg-secondary"
    >
      <View className="h-[40px] w-[40px] items-center justify-center rounded-full" style={{ backgroundColor: tone.circle }}>
        <Icon name={row.icon} size={20} color={tone.icon} weight={1.9} />
      </View>
      <View className="min-w-0 flex-1">
        <Text className="font-mb text-[16px] leading-[21px] text-foreground" numberOfLines={1}>
          {row.title}
        </Text>
        {row.subtitle ? (
          <Text className="font-m text-[13px] leading-[18px] text-muted-foreground" numberOfLines={1}>
            {row.subtitle}
          </Text>
        ) : null}
      </View>
      <Icon name="right" size={16} color={colors.mutedForeground} weight={2} />
    </Pressable>
  );
}
