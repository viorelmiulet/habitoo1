import { router } from "expo-router";
import { useEffect, useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, View } from "react-native";

import { FilterChips, PagedList } from "@/components/app/PlatformAdminParts";
import { PlatformStatus } from "@/components/app/PlatformParts";
import { Rise, useRise } from "@/components/app/Rise";
import { SearchField } from "@/components/app/SearchField";
import { TopBar, TopBarTitle } from "@/components/app/TopBar";
import { Text } from "@/components/ui/Text";
import { readable } from "@/lib/layout";
import { AGENCIES_TITLE } from "@/lib/platform";
import { AGENCY_FILTERS, type AgencyFilter, type PlatformAgencyRow, searchText } from "@/lib/platform-admin";
import { platformProblem, useStore } from "@/lib/store";
import { usePaged } from "@/lib/use-paged";

/** Agenții: every agency of the platform, searched and filtered by the CRM, a page at a time. A row opens its sheet. */
export default function AgenciesScreen() {
  const rise = useRise();
  const { fetchPlatformAgencies } = useStore();
  const [typed, setTyped] = useState("");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<AgencyFilter>("all");
  // What is typed becomes a search after a short pause, so each letter does not ask the CRM again.
  useEffect(() => {
    const timer = setTimeout(() => setSearch(searchText(typed)), 350);
    return () => clearTimeout(timer);
  }, [typed]);
  const list = usePaged<PlatformAgencyRow>(
    `${filter}|${search}`,
    (offset) => fetchPlatformAgencies({ search, filter, offset }),
    (error) => platformProblem(error, "Agențiile nu au putut fi încărcate"),
  );

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"} className="bg-background">
      <TopBar icon="platform-agencies" title={AGENCIES_TITLE}>
        <TopBarTitle>{AGENCIES_TITLE}</TopBarTitle>
      </TopBar>
      <View style={readable} className="gap-[10px]">
        <View className="px-[18px]">
          <SearchField accessibilityLabel="Caută o agenție" placeholder="Caută după nume sau oraș" value={typed} onChangeText={setTyped} />
        </View>
        <FilterChips label="Ce agenții se văd" options={AGENCY_FILTERS} value={filter} onChange={setFilter} />
      </View>
      <PagedList
        list={list}
        loadingLabel="Se încarcă agențiile"
        renderItem={({ item, index }) => (
          <Rise by={rise} index={index}>
            <AgencyCard agency={item} />
          </Rise>
        )}
      />
    </KeyboardAvoidingView>
  );
}

function AgencyCard({ agency }: { agency: PlatformAgencyRow }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${agency.name}. ${agency.state.label}. ${agency.plan}. ${agency.validity}`}
      onPress={() => router.push({ pathname: "/platform/agencies/[id]", params: { id: agency.id } })}
      className="gap-[8px] rounded-[20px] bg-card p-[16px] active:opacity-80"
    >
      <View className="flex-row items-start gap-[10px]">
        <Text className="min-w-0 flex-1 font-mx text-[17px] leading-[23px] text-foreground" numberOfLines={2}>
          {agency.name}
        </Text>
        <PlatformStatus label={agency.state.label} tone={agency.state.tone} />
      </View>
      <Text className="font-ms text-[14px] leading-[20px] text-foreground">
        {agency.plan}
        {agency.place ? ` · ${agency.place}` : ""}
      </Text>
      <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">{agency.validity}</Text>
    </Pressable>
  );
}
