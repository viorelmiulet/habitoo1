import { router } from "expo-router";
import { ActivityIndicator, FlatList, Pressable, View } from "react-native";

import { Avatar } from "@/components/app/Avatar";
import { LoadError } from "@/components/app/LoadError";
import { SkeletonRows } from "@/components/app/Skeleton";
import { EmptyState, useNow } from "@/components/native";
import { TabActionFab } from "@/components/tab-action";
import { Text } from "@/components/ui/Text";
import { type Lead, STAGES } from "@/lib/data";
import { readable } from "@/lib/layout";
import { agoLabel } from "@/lib/schedule";
import { useTabPadding } from "@/lib/screen";
import { useStore } from "@/lib/store";
import { tabAction } from "@/lib/tabs";

type Row = { kind: "stage"; key: string; label: string; count: number } | { kind: "lead"; key: string; lead: Lead; first: boolean };

export default function LeadsScreen() {
  const store = useStore();
  const pad = useTabPadding();
  const now = useNow("minute");
  const ready = store.state === "ready";

  const rows: Row[] = ready
    ? STAGES.flatMap((stage) => {
        const leads = store.leads.filter((l) => l.stage === stage.value);
        if (leads.length === 0) return [];
        return [
          { kind: "stage" as const, key: `s-${stage.value}`, label: stage.plural, count: leads.length },
          ...leads.map((lead, i) => ({ kind: "lead" as const, key: lead.id, lead, first: i === 0 })),
        ];
      })
    : [];

  return (
    <View className="flex-1 bg-background">
      <FlatList
        data={rows}
        keyExtractor={(r) => r.key}
        contentContainerStyle={[readable, pad, { flexGrow: 1 }]}
        onEndReachedThreshold={0.6}
        onEndReached={store.loadMoreLeads}
        ListHeaderComponent={
          <View>
            <View className="px-margin">
              <Text variant="title" accessibilityRole="header">
                Lead-uri
              </Text>
            </View>
            {store.state === "loading" ? <SkeletonRows className="mt-group" count={6} /> : null}
            {store.state === "error" || store.state === "unavailable" ? (
              <LoadError message={store.problem ?? "Lead-urile nu au putut fi încărcate."} onRetry={store.state === "error" ? store.reload : undefined} />
            ) : null}
          </View>
        }
        ListEmptyComponent={
          ready ? (
            <EmptyState
              title="Niciun lead încă"
              description="Lead-urile tale din Habitoo apar aici. Poți adăuga unul chiar acum."
              action={{ label: "Adaugă un lead", onPress: () => router.push("/new-lead") }}
            />
          ) : undefined
        }
        ListFooterComponent={ready && store.leadsMore ? <ActivityIndicator className="my-inset" /> : undefined}
        renderItem={({ item }) =>
          item.kind === "stage" ? (
            <View className="mt-group flex-row items-baseline justify-between px-margin pb-stack">
              <Text accessibilityRole="header" className="font-mb text-[22px] leading-[28px]">
                {item.label}
              </Text>
              <Text variant="caption" className="font-ms" style={{ fontVariant: ["tabular-nums"] }}>
                {item.count}
              </Text>
            </View>
          ) : (
            <View>
              {item.first ? null : <View className="ml-[76px] mr-margin h-hairline bg-border" />}
              <LeadRow lead={item.lead} now={now} />
            </View>
          )
        }
      />
      <TabActionFab action={tabAction} />
    </View>
  );
}

export function LeadRow({ lead, now }: { lead: Lead; now: Date }) {
  const detail = lead.wants || lead.source || lead.phone || "";
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${lead.name}${detail ? `, ${detail}` : ""}`}
      onPress={() => router.push(`/lead/${lead.id}`)}
      className="min-h-[72px] flex-row items-center gap-item px-margin py-item active:bg-secondary"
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
    </Pressable>
  );
}
