import { router } from "expo-router";
import { Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Icon } from "@/components/app/Icon";
import { LoadError } from "@/components/app/LoadError";
import { SkeletonBlock, SkeletonRows } from "@/components/app/Skeleton";
import { TopBar, TopBarTitle } from "@/components/app/TopBar";
import { useNow } from "@/components/native";
import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import { success, tick } from "@/lib/haptics";
import { soonLabel, type WaitingRow, waitingRows } from "@/lib/home";
import { readable } from "@/lib/layout";
import { clock, type Viewing } from "@/lib/schedule";
import { call, directions } from "@/lib/screen";
import { problemText, useStore } from "@/lib/store";
import { brand, useChrome, useThemeColors, useWaitingTones } from "@/lib/theme";
import { tickViewing, TODAY_TITLE, todayParts } from "@/lib/today";
import { cn } from "@/lib/utils";
import { useHabiRoom } from "@/lib/habi-bubble-store";

const TABULAR = { fontVariant: ["tabular-nums" as const] };

/** Where a viewing takes place, in the fewest words. */
const place = (viewing: Viewing) => viewing.property?.zone || viewing.property?.title || viewing.title;

/** Astăzi: the next viewing, what waits for the agent and today's programme, as Acasă showed them; opened from „vizionări azi”. */
export default function TodayScreen() {
  // The last row can be scrolled above Habi's bubble.
  const habiRoom = useHabiRoom();
  const store = useStore();
  const insets = useSafeAreaInsets();
  const now = useNow("minute");
  const toast = useToast();

  // The plate carries the next viewing; the list under it holds the rest of the day.
  const { next, rest: today, allAhead, hasToday } = todayParts(store.viewings, now);
  const waiting = waitingRows(store.inbox, now, store.waiting);

  const setDone = (viewing: Viewing, done: boolean) => {
    if (done) success();
    else tick();
    void tickViewing(viewing.id, done, { setViewingDone: store.setViewingDone, show: toast.show, problemText });
  };

  return (
    <View className="flex-1 bg-background">
      <TopBar>
        <TopBarTitle>{TODAY_TITLE}</TopBarTitle>
      </TopBar>
      <ScrollView contentInsetAdjustmentBehavior="never" contentContainerStyle={[readable, { paddingHorizontal: 20, paddingTop: 12, paddingBottom: insets.bottom + 24 + habiRoom, gap: 16 }]}>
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
            {next ? <NextPlate viewing={next} now={now} /> : <EmptyPlate hasData={hasToday} />}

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
      </ScrollView>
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
          <Text className="font-mx tracking-[-1.05px] text-[42px] leading-[46px] text-brass" style={TABULAR}>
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
            <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground" numberOfLines={1}>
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
          <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground" numberOfLines={1}>
            {row.subtitle}
          </Text>
        ) : null}
      </View>
      <Icon name="right" size={16} color={colors.mutedForeground} weight={2} />
    </Pressable>
  );
}
