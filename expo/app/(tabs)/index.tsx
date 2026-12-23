import { router } from "expo-router";
import { SymbolView } from "expo-symbols";
import { FlatList, Pressable, View } from "react-native";

import { Avatar } from "@/components/app/Avatar";
import { IconButton } from "@/components/app/IconButton";
import { LoadError } from "@/components/app/LoadError";
import { Photo } from "@/components/app/Photo";
import { SectionTitle } from "@/components/app/SectionTitle";
import { SkeletonBlock, SkeletonRows } from "@/components/app/Skeleton";
import { useNow } from "@/components/native";
import { TabActionFab } from "@/components/tab-action";
import { Shelf } from "@/components/ui/Shelf";
import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import type { Lead } from "@/lib/data";
import { badgeText } from "@/lib/inbox";
import { success, tick } from "@/lib/haptics";
import { greeting, HOME_SHORTCUTS, type HomeShortcut } from "@/lib/home";
import { readable } from "@/lib/layout";
import { agoLabel, clock, dayTitle, isSameDay, longDate, nextViewing, startOfDay, untilLabel, type Viewing } from "@/lib/schedule";
import { call, directions, useTabPadding } from "@/lib/screen";
import { problemText, useStore } from "@/lib/store";
import { symbolProps } from "@/lib/symbols";
import { tabAction } from "@/lib/tabs";
import { brand, innerRadius, radius, useThemeColors } from "@/lib/theme";
import { cn } from "@/lib/utils";

const TABULAR = { fontVariant: ["tabular-nums" as const] };

/** Where a viewing takes place, in the fewest words. */
const place = (viewing: Viewing) => viewing.property?.zone || viewing.property?.title || viewing.title;

export default function TodayScreen() {
  const store = useStore();
  const colors = useThemeColors();
  const pad = useTabPadding();
  const now = useNow("minute");
  const toast = useToast();

  const next = nextViewing(store.viewings, now);
  const today = store.viewings.filter((v) => isSameDay(v.at, now));
  const later = store.viewings.filter((v) => !isSameDay(v.at, now));
  const days = [...new Set(later.map((v) => startOfDay(v.at).getTime()))].map((time) => ({
    time,
    viewings: later.filter((v) => startOfDay(v.at).getTime() === time),
  }));
  const newLeads = store.leads.filter((l) => l.stage === "new");
  const profileName = store.profile?.name?.trim() || null;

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

  const header = (
    <View>
      <View className="flex-row items-center justify-between px-margin">
        <Text variant="caption" className="flex-1 font-ms">
          {longDate(now)}
        </Text>
        <View className="flex-row gap-stack">
          <IconButton icon="bell" label="Notificări" badge={badgeText(store.inbox.notifications)} tint={colors.foreground} onPress={() => router.push("/notifications")} />
          {profileName ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Cont"
              onPress={() => router.push("/account")}
              className="h-[44px] w-[44px] items-center justify-center rounded-full active:opacity-70"
            >
              <Avatar name={profileName} size={44} />
            </Pressable>
          ) : (
            <IconButton icon="person" label="Cont" tint={colors.foreground} onPress={() => router.push("/account")} />
          )}
        </View>
      </View>
      <Text variant="title" accessibilityRole="header" className="mt-stack px-margin">
        {greeting(now, profileName)}
      </Text>

      {store.state === "loading" ? (
        <View className="mt-inset">
          <SkeletonBlock className="mx-margin h-[220px]" />
          <SkeletonRows className="mt-group" count={3} />
        </View>
      ) : store.state !== "ready" ? (
        <LoadError message={store.problem ?? "Datele agenției nu au putut fi încărcate."} onRetry={store.state === "error" ? store.reload : undefined} />
      ) : (
        <>
          <View className="mt-inset px-margin">{next ? <NextPlate viewing={next} now={now} /> : <EmptyPlate hasData={today.length > 0} />}</View>
          <View className="mt-item flex-row gap-item px-margin">
            {HOME_SHORTCUTS.map((shortcut) => (
              <ShortcutCard key={shortcut.pathname} shortcut={shortcut} badge={shortcut.badge ? badgeText(store.inbox[shortcut.badge]) : null} />
            ))}
          </View>
          {today.length > 0 ? <SectionTitle className="mt-group px-margin">Programul de azi</SectionTitle> : null}
        </>
      )}
    </View>
  );

  const footer =
    store.state === "ready" ? (
      <View>
        {days.map((day) => (
          <View key={day.time} className="mt-group px-margin">
            <SectionTitle>{dayTitle(new Date(day.time), now)}</SectionTitle>
            <View className="overflow-hidden rounded-card bg-card">
              {day.viewings.map((v, i) => (
                <View key={v.id}>
                  {i > 0 ? <View className="ml-[76px] h-hairline bg-border" /> : null}
                  <AgendaRow viewing={v} />
                </View>
              ))}
            </View>
          </View>
        ))}

        {newLeads.length > 0 ? (
          <View className="mt-group">
            <SectionTitle className="px-margin">Lead-uri noi</SectionTitle>
            <Shelf
              data={newLeads.slice(0, 12)}
              keyExtractor={(l) => l.id}
              itemWidth={264}
              accessibilityLabel="Lead-uri noi"
              renderItem={(lead) => <LeadCard lead={lead} now={now} />}
            />
          </View>
        ) : null}
      </View>
    ) : undefined;

  return (
    <View className="flex-1 bg-background">
      <FlatList
        data={store.state === "ready" ? today : []}
        keyExtractor={(v) => v.id}
        contentContainerStyle={[readable, pad]}
        ListHeaderComponent={header}
        ListFooterComponent={footer}
        renderItem={({ item, index }) => (
          <View
            className={cn("mx-margin overflow-hidden bg-card", index === 0 && "rounded-t-card", index === today.length - 1 && "rounded-b-card")}
          >
            {index > 0 ? <View className="ml-[76px] h-hairline bg-border" /> : null}
            <AgendaRow viewing={item} onToggle={() => setDone(item, !item.done)} />
          </View>
        )}
      />
      <TabActionFab action={tabAction} />
    </View>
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
      className="bg-plate p-inset"
      style={{
        borderRadius: radius.hero,
        shadowColor: brand.navy,
        shadowOpacity: 0.18,
        shadowRadius: 16,
        shadowOffset: { width: 0, height: 8 },
        elevation: 4,
      }}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Următoarea vizionare la ${clock(viewing.at)}, ${title}${address ? `, ${address}` : ""}`}
        disabled={!property}
        onPress={() => property && router.push(`/property/${property.id}`)}
        className="active:opacity-80"
      >
        <View className="flex-row items-center justify-between">
          <Text className="font-ms text-[13px] leading-[18px] text-on-plate-muted">Următoarea vizionare</Text>
          <Text className="font-ms text-[13px] leading-[18px] text-brass">{untilLabel(viewing.at, now)}</Text>
        </View>
        <View className="mt-stack flex-row items-center gap-inset">
          <Text className="font-mx text-[64px] leading-[76px] tracking-tighter text-brass" style={TABULAR}>
            {clock(viewing.at)}
          </Text>
          {property ? <Photo url={property.photoUrl} style={{ flex: 1, height: 76, borderRadius: innerRadius(radius.hero, 16) }} /> : null}
        </View>
        <Text className="mt-stack font-mb text-[17px] leading-[22px] text-on-plate">{title}</Text>
        {address ? <Text className="font-m text-[15px] leading-[20px] text-on-plate-muted">{address}</Text> : null}
        {person ? <Text className="mt-inline font-m text-[15px] leading-[20px] text-on-plate-muted">cu {person.name}</Text> : null}
      </Pressable>

      {address || phone ? (
        <View className="mt-inset flex-row gap-stack">
          {address ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => directions(address)}
              style={{ borderRadius: innerRadius(radius.hero, 16) }}
              className="min-h-[48px] flex-1 flex-row items-center justify-center gap-stack bg-brass active:opacity-80"
            >
              <SymbolView {...symbolProps("location.fill")} size={18} tintColor={brand.navy} />
              <Text className="font-mb text-[17px] leading-[22px] text-[#0e1e2b]">Traseu</Text>
            </Pressable>
          ) : null}
          {person && phone ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Sună-l pe ${person.name}`}
              onPress={() => call(phone)}
              style={{ borderRadius: innerRadius(radius.hero, 16) }}
              className="min-h-[48px] flex-1 flex-row items-center justify-center gap-stack bg-white/10 active:bg-white/20"
            >
              <SymbolView {...symbolProps("phone.fill")} size={18} tintColor={brand.onPlate} />
              <Text className="font-mb text-[17px] leading-[22px] text-on-plate">Sună</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

/** One of the three shortcuts under the plate: a symbol with its name below. */
function ShortcutCard({ shortcut, badge }: { shortcut: HomeShortcut; badge: string | null }) {
  const colors = useThemeColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={badge ? `${shortcut.accessibilityLabel}, ${badge} necitite` : shortcut.accessibilityLabel}
      onPress={() => router.push(shortcut.params ? { pathname: shortcut.pathname, params: shortcut.params } : shortcut.pathname)}
      className="min-h-[72px] flex-1 items-center justify-center gap-inline rounded-card bg-card px-stack py-item active:opacity-70"
    >
      <View>
        <SymbolView {...symbolProps(shortcut.icon)} size={24} tintColor={colors.foreground} />
        {badge ? (
          <View className="absolute right-[-12px] top-[-6px] min-h-[18px] min-w-[18px] items-center justify-center rounded-full bg-brass px-[4px]">
            <Text className="font-mb text-[11px] leading-[14px] text-[#0e1e2b]">{badge}</Text>
          </View>
        ) : null}
      </View>
      <Text className="font-ms text-[13px] leading-[18px] text-foreground">{shortcut.label}</Text>
    </Pressable>
  );
}

function EmptyPlate({ hasData }: { hasData: boolean }) {
  return (
    <View className="bg-plate p-inset" style={{ borderRadius: radius.hero }}>
      <Text className="font-mb text-[22px] leading-[28px] text-on-plate">{hasData ? "Ai terminat vizionările de azi" : "Nicio vizionare azi"}</Text>
      <Text className="mt-inline font-m text-[15px] leading-[20px] text-on-plate-muted">
        {hasData ? "Nu mai ai nimic în programul de azi." : "Vizionările programate în Habitoo apar aici."}
      </Text>
    </View>
  );
}

function AgendaRow({ viewing, onToggle }: { viewing: Viewing; onToggle?: () => void }) {
  const colors = useThemeColors();
  const { property, person } = viewing;
  const struck = viewing.done ? { textDecorationLine: "line-through" as const } : undefined;
  return (
    <View className="min-h-[64px] flex-row items-center">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${clock(viewing.at)}, ${place(viewing)}${person ? `, cu ${person.name}` : ""}`}
        disabled={!property}
        onPress={() => property && router.push(`/property/${property.id}`)}
        className="min-h-[64px] flex-1 flex-row items-center py-item pl-inset active:bg-secondary"
      >
        <Text
          className={cn("w-[60px] font-mb text-[17px] leading-[22px]", viewing.done ? "text-muted-foreground" : "text-brass-text")}
          style={TABULAR}
        >
          {clock(viewing.at)}
        </Text>
        <View className="flex-1 pr-inset">
          <Text
            className={cn("font-ms text-[17px] leading-[22px]", viewing.done ? "text-muted-foreground" : "text-foreground")}
            style={struck}
            numberOfLines={2}
          >
            {place(viewing)}
          </Text>
          {person ? <Text variant="caption" className="text-[15px] leading-[20px]">cu {person.name}</Text> : null}
        </View>
      </Pressable>
      {onToggle ? (
        <Pressable
          accessibilityRole="checkbox"
          accessibilityState={{ checked: viewing.done }}
          accessibilityLabel={viewing.done ? "Vizionare făcută" : "Bifează vizionarea"}
          onPress={onToggle}
          className="h-[64px] w-[60px] items-center justify-center active:opacity-60"
        >
          {viewing.done ? (
            <SymbolView {...symbolProps("checkmark.circle.fill")} size={28} tintColor={colors.brassText} />
          ) : (
            <View className="h-[26px] w-[26px] rounded-full border-2 border-muted-foreground/50" />
          )}
        </Pressable>
      ) : null}
    </View>
  );
}

function LeadCard({ lead, now }: { lead: Lead; now: Date }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${lead.name}${lead.wants ? `, ${lead.wants}` : ""}`}
      onPress={() => router.push(`/lead/${lead.id}`)}
      className="min-h-[148px] rounded-card bg-card p-inset active:opacity-80"
    >
      <View className="flex-row items-center gap-item">
        <Avatar name={lead.name} size={40} />
        <View className="flex-1">
          <Text className="font-mb text-[17px] leading-[22px]" numberOfLines={1}>
            {lead.name}
          </Text>
          <Text variant="caption">{agoLabel(lead.createdAt, now)}</Text>
        </View>
      </View>
      {lead.wants ? (
        <Text className="mt-item font-m text-[15px] leading-[20px] text-foreground" numberOfLines={2}>
          {lead.wants}
        </Text>
      ) : null}
      {lead.source ? (
        <Text variant="caption" className="mt-stack">
          {lead.source}
        </Text>
      ) : null}
    </Pressable>
  );
}
