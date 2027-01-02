import { router } from "expo-router";
import { useEffect, useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, View } from "react-native";

import { Icon } from "@/components/app/Icon";
import { PagedList } from "@/components/app/PlatformAdminParts";
import { PlatformStatus } from "@/components/app/PlatformParts";
import { Rise, useRise } from "@/components/app/Rise";
import { SearchField } from "@/components/app/SearchField";
import { TopBar, TopBarTitle } from "@/components/app/TopBar";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { readable } from "@/lib/layout";
import { searchText } from "@/lib/platform-admin";
import { type AgencyStateRow, type AgencyStates, STATES_TITLE } from "@/lib/platform-control";
import { platformProblem, useStore } from "@/lib/store";
import { useThemeColors } from "@/lib/theme";
import { usePaged } from "@/lib/use-paged";

/**
 * „Stare agenții”: the four figures of the site's page, then every agency with its plan, seats, subscription and the
 * history of its changes, opened in place. The subscription itself is changed from the agency's own screen.
 */
export default function AgencyStatesScreen() {
  const rise = useRise();
  const { fetchPlatformAgencyStates } = useStore();
  const [typed, setTyped] = useState("");
  const [search, setSearch] = useState("");
  const [extra, setExtra] = useState<Pick<AgencyStates, "totals" | "historyEmpty"> | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => {
    const timer = setTimeout(() => setSearch(searchText(typed)), 350);
    return () => clearTimeout(timer);
  }, [typed]);
  const list = usePaged<AgencyStateRow>(
    search,
    async (offset) => {
      const answer = await fetchPlatformAgencyStates({ search, offset });
      setExtra({ totals: answer.totals, historyEmpty: answer.historyEmpty });
      return answer;
    },
    (error) => platformProblem(error, "Starea agențiilor nu a putut fi încărcată"),
  );

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"} className="bg-background">
      <TopBar icon="platform-states" title={STATES_TITLE}>
        <TopBarTitle>{STATES_TITLE}</TopBarTitle>
      </TopBar>
      <View style={readable} className="gap-[10px] px-[18px]">
        {extra ? (
          <View className="flex-row flex-wrap gap-[8px]">
            {extra.totals.map((total) => (
              <View key={total.label} accessible accessibilityLabel={`${total.label}: ${total.value}`} className="min-w-[46%] flex-1 rounded-[16px] bg-card px-[14px] py-[10px]">
                <Text className="font-mx tracking-[-0.55px] text-[22px] leading-[28px] text-foreground">{total.value}</Text>
                <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">{total.label}</Text>
              </View>
            ))}
          </View>
        ) : null}
        <SearchField accessibilityLabel="Caută o agenție" placeholder="Caută agenție sau oraș" value={typed} onChangeText={setTyped} />
      </View>
      <PagedList
        list={list}
        loadingLabel="Se încarcă starea agențiilor"
        renderItem={({ item, index }) => (
          <Rise by={rise} index={index}>
            <StateCard row={item} open={open === item.id} historyEmpty={extra?.historyEmpty ?? ""} onToggle={() => setOpen((before) => (before === item.id ? null : item.id))} />
          </Rise>
        )}
      />
    </KeyboardAvoidingView>
  );
}

function StateCard({ row, open, historyEmpty, onToggle }: { row: AgencyStateRow; open: boolean; historyEmpty: string; onToggle: () => void }) {
  const colors = useThemeColors();
  return (
    <View className="gap-[10px] rounded-[20px] bg-card p-[16px]">
      <View className="flex-row items-start gap-[10px]">
        <View className="min-w-0 flex-1 gap-[2px]">
          <Text accessibilityRole="header" className="font-mx text-[17px] leading-[23px] text-foreground">
            {row.name}
          </Text>
          <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">{row.place}</Text>
        </View>
        <PlatformStatus label={row.state.label} tone={row.state.tone} />
      </View>
      <View className="gap-[2px]">
        <Text className="font-mb text-[15px] leading-[21px] text-foreground">
          {row.plan} · {row.seats}
        </Text>
        <Text className="font-m text-[14px] leading-[20px] text-muted-foreground">{row.subscription}</Text>
        {row.trial ? <Text className="font-ms text-[13px] leading-[18px] text-foreground">{row.trial}</Text> : null}
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={`${row.changes}. ${open ? "Ascunde istoricul" : "Arată istoricul"} agenției ${row.name}`}
        onPress={onToggle}
        className="min-h-[44px] flex-row items-center gap-[8px] border-t border-border pt-[8px] active:opacity-70"
      >
        <Text className="flex-1 font-ms text-[14px] leading-[20px] text-foreground">{row.changes}</Text>
        <View style={{ transform: [{ rotate: open ? "-90deg" : "90deg" }] }}>
          <Icon name="right" size={16} color={colors.mutedForeground} weight={2} />
        </View>
      </Pressable>
      {open ? (
        row.history.length === 0 ? (
          <Text className="font-m text-[14px] leading-[20px] text-muted-foreground">{historyEmpty}</Text>
        ) : (
          <View className="gap-[10px]">
            {row.history.map((entry) => (
              <View key={entry.id} className="gap-[1px]">
                <Text className="font-mb text-[15px] leading-[21px] text-foreground">{entry.label}</Text>
                {entry.detail ? <Text className="font-m text-[14px] leading-[20px] text-muted-foreground">{entry.detail}</Text> : null}
                <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">
                  {entry.when} · {entry.by}
                </Text>
              </View>
            ))}
          </View>
        )
      ) : null}
      <Button variant="tinted" className="min-h-[48px]" accessibilityLabel={`Vezi agenția ${row.name}`} onPress={() => router.push({ pathname: "/platform/agencies/[id]", params: { id: row.id } })}>
        Vezi agenția
      </Button>
    </View>
  );
}
