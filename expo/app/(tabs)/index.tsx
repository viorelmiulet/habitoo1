import { router } from "expo-router";
import { SymbolView } from "expo-symbols";
import { FlatList, Pressable, View } from "react-native";

import { Avatar } from "@/components/app/Avatar";
import { IconButton } from "@/components/app/IconButton";
import { Photo } from "@/components/app/Photo";
import { SectionTitle } from "@/components/app/SectionTitle";
import { useNow } from "@/components/native";
import { TabActionFab } from "@/components/tab-action";
import { Shelf } from "@/components/ui/Shelf";
import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import type { Lead } from "@/lib/data";
import { success, tick } from "@/lib/haptics";
import { readable } from "@/lib/layout";
import { agoLabel, clock, isSameDay, longDate, nextViewing, untilLabel, type Viewing } from "@/lib/schedule";
import { call, directions, useTabPadding } from "@/lib/screen";
import { useStore } from "@/lib/store";
import { symbolProps } from "@/lib/symbols";
import { tabAction } from "@/lib/tabs";
import { brand, innerRadius, radius, useThemeColors } from "@/lib/theme";
import { cn } from "@/lib/utils";

const TABULAR = { fontVariant: ["tabular-nums" as const] };

export default function TodayScreen() {
  const store = useStore();
  const colors = useThemeColors();
  const pad = useTabPadding();
  const now = useNow("minute");
  const toast = useToast();

  const next = nextViewing(store.viewings);
  const today = store.viewings.filter((v) => isSameDay(v.at, now));
  const tomorrow = store.viewings.filter((v) => !isSameDay(v.at, now));
  const newLeads = store.leads.filter((l) => l.stage === "nou");

  const setDone = (viewing: Viewing, done: boolean) => {
    if (done) success();
    else tick();
    store.setViewingDone(viewing.id, done);
    if (done) {
      toast.show({ message: "Vizionare bifată", action: { label: "Anulează", onPress: () => store.setViewingDone(viewing.id, false) } });
    }
  };

  const header = (
    <View>
      <View className="flex-row items-end justify-between px-margin">
        <View className="flex-1">
          <Text variant="caption" className="font-ms">
            {longDate(now)}
          </Text>
          <Text variant="title" accessibilityRole="header">
            Azi
          </Text>
        </View>
        <IconButton icon="person" label="Cont" tint={colors.foreground} onPress={() => router.push("/account")} />
      </View>

      <View className="mt-inset px-margin">
        {next ? <NextPlate viewing={next} now={now} /> : <EmptyPlate hasData={store.viewings.length > 0} />}
      </View>

      {today.length > 0 ? <SectionTitle className="mt-group px-margin">Programul de azi</SectionTitle> : null}
    </View>
  );

  const footer = (
    <View>
      {tomorrow.length > 0 ? (
        <View className="mt-group px-margin">
          <SectionTitle>Mâine</SectionTitle>
          <View className="overflow-hidden rounded-card bg-card">
            {tomorrow.map((v, i) => (
              <View key={v.id}>
                {i > 0 ? <View className="ml-[76px] h-hairline bg-border" /> : null}
                <AgendaRow viewing={v} />
              </View>
            ))}
          </View>
        </View>
      ) : null}

      {newLeads.length > 0 ? (
        <View className="mt-group">
          <SectionTitle className="px-margin">Lead-uri noi</SectionTitle>
          <Shelf
            data={newLeads}
            keyExtractor={(l) => l.id}
            itemWidth={264}
            accessibilityLabel="Lead-uri noi"
            renderItem={(lead) => <LeadCard lead={lead} now={now} />}
          />
        </View>
      ) : null}

      {!store.cleared ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push("/account")}
          className="mx-margin mt-group min-h-[44px] flex-row items-center justify-between rounded-control px-inset active:bg-secondary"
        >
          <Text variant="caption" className="flex-1">
            Vezi date de exemplu
          </Text>
          <SymbolView {...symbolProps("chevron.right")} size={14} tintColor={colors.mutedForeground} />
        </Pressable>
      ) : null}
    </View>
  );

  return (
    <View className="flex-1 bg-background">
      <FlatList
        data={today}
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
  const store = useStore();
  const property = store.property(viewing.propertyId);
  const lead = store.lead(viewing.leadId);
  if (!property) return null;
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
        accessibilityLabel={`Următoarea vizionare la ${clock(viewing.at)}, ${property.title}, ${property.address}`}
        onPress={() => router.push(`/property/${property.id}`)}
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
          <Photo
            photo={property.photo}
            style={{ flex: 1, height: 76, borderRadius: innerRadius(radius.hero, 16) }}
          />
        </View>
        <Text className="mt-stack font-mb text-[17px] leading-[22px] text-on-plate">{property.title}</Text>
        <Text className="font-m text-[15px] leading-[20px] text-on-plate-muted">{property.address}</Text>
        {lead ? <Text className="mt-inline font-m text-[15px] leading-[20px] text-on-plate-muted">cu {lead.name}</Text> : null}
      </Pressable>

      <View className="mt-inset flex-row gap-stack">
        <Pressable
          accessibilityRole="button"
          onPress={() => directions(property.address)}
          style={{ borderRadius: innerRadius(radius.hero, 16) }}
          className="min-h-[48px] flex-1 flex-row items-center justify-center gap-stack bg-brass active:opacity-80"
        >
          <SymbolView {...symbolProps("location.fill")} size={18} tintColor={brand.navy} />
          <Text className="font-mb text-[17px] leading-[22px] text-[#0e1e2b]">Traseu</Text>
        </Pressable>
        {lead ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Sună-l pe ${lead.name}`}
            onPress={() => call(lead.phone)}
            style={{ borderRadius: innerRadius(radius.hero, 16) }}
            className="min-h-[48px] flex-1 flex-row items-center justify-center gap-stack bg-white/10 active:bg-white/20"
          >
            <SymbolView {...symbolProps("phone.fill")} size={18} tintColor={brand.onPlate} />
            <Text className="font-mb text-[17px] leading-[22px] text-on-plate">Sună</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

function EmptyPlate({ hasData }: { hasData: boolean }) {
  return (
    <View className="bg-plate p-inset" style={{ borderRadius: radius.hero }}>
      <Text className="font-mb text-[22px] leading-[28px] text-on-plate">{hasData ? "Ai terminat vizionările" : "Nicio vizionare programată"}</Text>
      <Text className="mt-inline font-m text-[15px] leading-[20px] text-on-plate-muted">
        {hasData ? "Nu mai ai nimic în program." : "Vizionările agenției apar aici după conectarea contului."}
      </Text>
    </View>
  );
}

function AgendaRow({ viewing, onToggle }: { viewing: Viewing; onToggle?: () => void }) {
  const store = useStore();
  const colors = useThemeColors();
  const property = store.property(viewing.propertyId);
  const lead = store.lead(viewing.leadId);
  if (!property) return null;
  const struck = viewing.done ? { textDecorationLine: "line-through" as const } : undefined;
  return (
    <View className="min-h-[64px] flex-row items-center">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${clock(viewing.at)}, ${property.title}${lead ? `, cu ${lead.name}` : ""}`}
        onPress={() => router.push(`/property/${property.id}`)}
        className="min-h-[64px] flex-1 flex-row items-center py-item pl-inset active:bg-secondary"
      >
        <Text
          className={cn("w-[60px] font-mb text-[17px] leading-[22px]", viewing.done ? "text-muted-foreground" : "text-brass-text")}
          style={TABULAR}
        >
          {clock(viewing.at)}
        </Text>
        <View className="flex-1">
          <Text className={cn("font-ms text-[17px] leading-[22px]", viewing.done ? "text-muted-foreground" : "text-foreground")} style={struck}>
            {property.zone}
          </Text>
          {lead ? <Text variant="caption" className="text-[15px] leading-[20px]">cu {lead.name}</Text> : null}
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
      accessibilityLabel={`${lead.name}, ${lead.wants}`}
      onPress={() => router.push(`/lead/${lead.id}`)}
      className="min-h-[148px] rounded-card bg-card p-inset active:opacity-80"
    >
      <View className="flex-row items-center gap-item">
        <Avatar name={lead.name} size={40} />
        <View className="flex-1">
          <Text className="font-mb text-[17px] leading-[22px]">{lead.name}</Text>
          <Text variant="caption">{agoLabel(lead.createdAt, now)}</Text>
        </View>
      </View>
      <Text className="mt-item font-m text-[15px] leading-[20px] text-foreground" numberOfLines={2}>
        {lead.wants}
      </Text>
      <Text variant="caption" className="mt-stack">
        {lead.source}
      </Text>
    </Pressable>
  );
}
