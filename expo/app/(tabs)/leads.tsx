import { router } from "expo-router";
import { FlatList, Pressable, View } from "react-native";

import { Avatar } from "@/components/app/Avatar";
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

  const rows: Row[] = STAGES.flatMap((stage) => {
    const leads = store.leads.filter((l) => l.stage === stage.value);
    if (leads.length === 0) return [];
    return [
      { kind: "stage" as const, key: `s-${stage.value}`, label: stage.plural, count: leads.length },
      ...leads.map((lead, i) => ({ kind: "lead" as const, key: lead.id, lead, first: i === 0 })),
    ];
  });

  return (
    <View className="flex-1 bg-background">
      <FlatList
        data={rows}
        keyExtractor={(r) => r.key}
        contentContainerStyle={[readable, pad, { flexGrow: 1 }]}
        ListHeaderComponent={
          <View className="px-margin">
            <Text variant="title" accessibilityRole="header">
              Lead-uri
            </Text>
          </View>
        }
        ListEmptyComponent={
          <EmptyState
            title="Niciun lead încă"
            description="Cererile clienților apar aici. Poți adăuga una chiar acum."
            action={{ label: "Adaugă un lead", onPress: () => router.push("/new-lead") }}
          />
        }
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
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${lead.name}, ${lead.wants}`}
      onPress={() => router.push(`/lead/${lead.id}`)}
      className="min-h-[72px] flex-row items-center gap-item px-margin py-item active:bg-secondary"
    >
      <Avatar name={lead.name} />
      <View className="flex-1">
        <View className="flex-row items-baseline justify-between gap-stack">
          <Text className="flex-1 font-mb text-[17px] leading-[22px]">{lead.name}</Text>
          <Text variant="caption">{agoLabel(lead.createdAt, now)}</Text>
        </View>
        <Text variant="caption" className="text-[15px] leading-[20px]" numberOfLines={2}>
          {lead.wants}
        </Text>
      </View>
    </Pressable>
  );
}
