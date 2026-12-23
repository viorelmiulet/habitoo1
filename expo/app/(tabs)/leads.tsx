import { router } from "expo-router";
import { SymbolView } from "expo-symbols";
import { ActivityIndicator, FlatList, Pressable, ScrollView, View } from "react-native";

import { Avatar } from "@/components/app/Avatar";
import { LoadError } from "@/components/app/LoadError";
import { SkeletonRows } from "@/components/app/Skeleton";
import { EmptyState, useNow } from "@/components/native";
import { TabActionFab } from "@/components/tab-action";
import { Text } from "@/components/ui/Text";
import { type Lead, STAGES } from "@/lib/data";
import { tick } from "@/lib/haptics";
import { WHATSAPP_SYMBOL } from "@/lib/inbox";
import { readable } from "@/lib/layout";
import { type LeadFilter, leadFilters, leadMeta, stageCount } from "@/lib/leads";
import { agoLabel } from "@/lib/schedule";
import { call, useTabPadding, whatsapp } from "@/lib/screen";
import { useStore } from "@/lib/store";
import { symbolProps } from "@/lib/symbols";
import { tabAction } from "@/lib/tabs";
import { space, useThemeColors } from "@/lib/theme";
import { cn } from "@/lib/utils";

const TABULAR = { fontVariant: ["tabular-nums" as const] };

type Row =
  | { kind: "stage"; key: string; label: string; count: number; note: string | null }
  | { kind: "card"; key: string; lead: Lead; first: boolean }
  | { kind: "lead"; key: string; lead: Lead; first: boolean; last: boolean };

/** New leads are cards; every other stage is a compact row inside one card. */
function leadRows(leads: Lead[]): Row[] {
  return leads.map((lead, i) =>
    lead.stage === "new"
      ? { kind: "card" as const, key: lead.id, lead, first: i === 0 }
      : { kind: "lead" as const, key: lead.id, lead, first: i === 0 || leads[i - 1]?.stage === "new", last: i === leads.length - 1 || leads[i + 1]?.stage === "new" },
  );
}

export default function LeadsScreen() {
  const store = useStore();
  const pad = useTabPadding();
  const now = useNow("minute");
  const ready = store.state === "ready";
  const chosen = store.leadStage;
  const filters = leadFilters(store.leadCounts, chosen);
  const filtering = ready && chosen !== null;
  const waiting = filtering && store.stageLeadsState === "loading";
  const failed = filtering && store.stageLeadsState === "error";

  const rows: Row[] = !ready
    ? []
    : filtering
      ? store.stageLeadsState === "ready"
        ? leadRows(store.stageLeads)
        : []
      : STAGES.flatMap((stage) => {
          const leads = store.leads.filter((l) => l.stage === stage.value);
          if (leads.length === 0) return [];
          return [
            {
              kind: "stage" as const,
              key: `s-${stage.value}`,
              label: stage.plural,
              count: stageCount(store.leadCounts, stage.value) || leads.length,
              note: stage.value === "new" ? "așteaptă primul răspuns" : null,
            },
            ...leadRows(leads),
          ];
        });

  const more = filtering ? store.stageLeadsMore : store.leadsMore;
  const choose = (filter: LeadFilter) => {
    if (filter.stage === chosen) return;
    tick();
    store.chooseLeadStage(filter.stage);
  };

  return (
    <View className="flex-1 bg-background">
      <FlatList
        data={rows}
        keyExtractor={(r) => r.key}
        contentContainerStyle={[readable, pad, { flexGrow: 1 }]}
        onEndReachedThreshold={0.6}
        onEndReached={filtering ? store.loadMoreStageLeads : store.loadMoreLeads}
        ListHeaderComponent={
          <View>
            <View className="px-margin">
              <Text variant="title" accessibilityRole="header">
                Lead-uri
              </Text>
            </View>
            {ready && (store.leads.length > 0 || chosen !== null || filters.length > 1) ? (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                accessibilityRole="tablist"
                className="mt-item"
                contentContainerStyle={{ paddingHorizontal: space.margin, gap: space.stack }}
              >
                {filters.map((filter) => (
                  <FilterChip key={filter.key} filter={filter} selected={filter.stage === chosen} onPress={() => choose(filter)} />
                ))}
              </ScrollView>
            ) : null}
            {store.state === "loading" || waiting ? <SkeletonRows className="mt-group" count={6} /> : null}
            {store.state === "error" || store.state === "unavailable" ? (
              <LoadError message={store.problem ?? "Lead-urile nu au putut fi încărcate."} onRetry={store.state === "error" ? store.reload : undefined} />
            ) : null}
            {failed ? <LoadError message="Lead-urile nu au putut fi încărcate." onRetry={() => store.chooseLeadStage(chosen)} /> : null}
            {filtering && rows.length > 0 ? <View className="h-[16px]" /> : null}
          </View>
        }
        ListEmptyComponent={
          !ready || waiting || failed ? undefined : filtering ? (
            <EmptyState title="Niciun lead în această etapă" action={{ label: "Adaugă un lead", onPress: () => router.push("/new-lead") }} />
          ) : (
            <EmptyState
              title="Niciun lead încă"
              description="Lead-urile tale din Habitoo apar aici. Poți adăuga unul chiar acum."
              action={{ label: "Adaugă un lead", onPress: () => router.push("/new-lead") }}
            />
          )
        }
        ListFooterComponent={ready && more && !waiting && !failed ? <ActivityIndicator className="my-inset" /> : undefined}
        renderItem={({ item }) =>
          item.kind === "stage" ? (
            <View className="mt-group flex-row items-baseline gap-stack px-margin pb-stack">
              <Text accessibilityRole="header" className="font-mb text-[22px] leading-[28px]">
                {item.label}
              </Text>
              <Text variant="caption" className="flex-1" numberOfLines={1}>
                {item.note ?? ""}
              </Text>
              <Text variant="caption" className="font-ms" style={TABULAR}>
                {item.count}
              </Text>
            </View>
          ) : item.kind === "card" ? (
            <View className={cn("mx-margin", !item.first && "mt-item")}>
              <NewLeadCard lead={item.lead} now={now} />
            </View>
          ) : (
            <View className={cn("mx-margin overflow-hidden bg-card", item.first && "rounded-t-card", item.last && "rounded-b-card")}>
              {item.first ? null : <View className="ml-[72px] h-hairline bg-border" />}
              <LeadRow lead={item.lead} now={now} />
            </View>
          )
        }
      />
      <TabActionFab action={tabAction} />
    </View>
  );
}

function FilterChip({ filter, selected, onPress }: { filter: LeadFilter; selected: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="tab"
      aria-selected={selected}
      accessibilityLabel={filter.count === null ? filter.label : `${filter.label}, ${filter.count}`}
      onPress={onPress}
      className={cn("min-h-[44px] flex-row items-center gap-stack rounded-full px-inset active:opacity-70", selected ? "bg-primary" : "bg-card")}
    >
      <Text className={cn("font-ms text-[15px] leading-[20px]", selected ? "text-primary-foreground" : "text-foreground")}>{filter.label}</Text>
      {filter.count === null ? null : (
        <Text className={cn("font-ms text-[13px] leading-[18px]", selected ? "text-primary-foreground opacity-80" : "text-muted-foreground")} style={TABULAR}>
          {filter.count}
        </Text>
      )}
    </Pressable>
  );
}

/** A lead nobody answered yet: who, how long ago, what they wrote, and the two ways to answer. */
function NewLeadCard({ lead, now }: { lead: Lead; now: Date }) {
  const store = useStore();
  const colors = useThemeColors();
  const meta = leadMeta(lead);
  const phone = lead.phone;
  const ago = agoLabel(lead.createdAt, now);
  return (
    <View className="rounded-card bg-card p-inset">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={[lead.name, ago, meta, lead.wants].filter(Boolean).join(", ")}
        onPress={() => router.push(`/lead/${lead.id}`)}
        className="min-h-[44px] active:opacity-70"
      >
        <View className="flex-row items-center gap-item">
          <Avatar name={lead.name} />
          <View className="flex-1">
            <View className="flex-row items-baseline justify-between gap-stack">
              <Text className="flex-1 font-mb text-[17px] leading-[22px]" numberOfLines={1}>
                {lead.name}
              </Text>
              <Text className="font-ms text-[13px] leading-[18px] text-brass-text">{ago}</Text>
            </View>
            {meta ? (
              <Text variant="caption" numberOfLines={1}>
                {meta}
              </Text>
            ) : null}
          </View>
        </View>
        {lead.wants ? (
          <View className="mt-item rounded-control bg-secondary px-item py-stack">
            <Text className="font-m text-[15px] leading-[20px] text-foreground" numberOfLines={2}>
              {lead.wants}
            </Text>
          </View>
        ) : null}
      </Pressable>
      {phone ? (
        <View className="mt-item flex-row gap-stack">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Sună-l pe ${lead.name}`}
            onPress={() => call(phone)}
            className="min-h-[44px] flex-1 flex-row items-center justify-center gap-stack rounded-control bg-primary active:opacity-80"
          >
            <SymbolView {...symbolProps("phone.fill")} size={16} tintColor={colors.primaryForeground} />
            <Text className="font-mb text-[15px] leading-[20px] text-primary-foreground">Sună</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Scrie-i lui ${lead.name} pe WhatsApp`}
            onPress={() => (store.inbox.whatsappConnected ? router.push({ pathname: "/whatsapp/thread", params: { leadId: lead.id, name: lead.name } }) : whatsapp(phone))}
            className="min-h-[44px] flex-1 flex-row items-center justify-center gap-stack rounded-control bg-secondary active:opacity-80"
          >
            <SymbolView {...symbolProps(WHATSAPP_SYMBOL)} size={16} tintColor={colors.foreground} />
            <Text className="font-mb text-[15px] leading-[20px] text-foreground">WhatsApp</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

export function LeadRow({ lead, now }: { lead: Lead; now: Date }) {
  const colors = useThemeColors();
  const detail = lead.wants || leadMeta(lead) || lead.phone || "";
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${lead.name}${detail ? `, ${detail}` : ""}`}
      onPress={() => router.push(`/lead/${lead.id}`)}
      className="min-h-[72px] flex-row items-center gap-item px-inset py-item active:bg-secondary"
    >
      <Avatar name={lead.name} />
      <View className="flex-1">
        <View className="flex-row items-baseline justify-between gap-stack">
          <Text className="flex-1 font-mb text-[17px] leading-[22px]" numberOfLines={1}>
            {lead.name}
          </Text>
          <Text variant="caption">{agoLabel(lead.createdAt, now)}</Text>
        </View>
        {detail ? (
          <Text variant="caption" className="text-[15px] leading-[20px]" numberOfLines={2}>
            {detail}
          </Text>
        ) : null}
      </View>
      <SymbolView {...symbolProps("chevron.right")} size={14} tintColor={colors.mutedForeground} />
    </Pressable>
  );
}
