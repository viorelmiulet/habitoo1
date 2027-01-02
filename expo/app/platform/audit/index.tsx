import { useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { KeyboardAvoidingView, Platform, View } from "react-native";

import { FilterChips, PagedList } from "@/components/app/PlatformAdminParts";
import { SearchField } from "@/components/app/SearchField";
import { TopBar, TopBarTitle } from "@/components/app/TopBar";
import { Text } from "@/components/ui/Text";
import { readable } from "@/lib/layout";
import { searchText } from "@/lib/platform-admin";
import { AUDIT_PERIODS, AUDIT_TITLE, type AuditPeriod, type AuditRow } from "@/lib/platform-control";
import { platformProblem, useStore } from "@/lib/store";
import { usePaged } from "@/lib/use-paged";

/**
 * „Jurnal audit”: who did what and when, in every agency, newest first, read page by page. The search and the period
 * are applied by the CRM; opened from an agency, it shows only that agency's rows.
 */
export default function AuditScreen() {
  const { agencyId } = useLocalSearchParams<{ agencyId?: string }>();
  const { fetchPlatformAudit } = useStore();
  const [typed, setTyped] = useState("");
  const [search, setSearch] = useState("");
  const [period, setPeriod] = useState<AuditPeriod>("all");
  const [agency, setAgency] = useState<string | null>(null);
  useEffect(() => {
    const timer = setTimeout(() => setSearch(searchText(typed)), 350);
    return () => clearTimeout(timer);
  }, [typed]);
  const list = usePaged<AuditRow>(
    `${period}|${search}|${agencyId ?? ""}`,
    async (offset) => {
      const answer = await fetchPlatformAudit({ search, period, agencyId: agencyId ?? null, offset });
      setAgency(answer.agency);
      return answer;
    },
    (error) => platformProblem(error, "Jurnalul nu a putut fi încărcat"),
  );

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"} className="bg-background">
      <TopBar icon="platform-audit" title={AUDIT_TITLE}>
        <TopBarTitle>{AUDIT_TITLE}</TopBarTitle>
      </TopBar>
      <View style={readable} className="gap-[10px]">
        {agencyId ? (
          <Text className="px-[18px] font-ms text-[14px] leading-[20px] text-foreground">{agency ? `Doar agenția „${agency}”` : "Doar agenția aleasă"}</Text>
        ) : null}
        <View className="px-[18px]">
          <SearchField accessibilityLabel="Caută în jurnal" placeholder="Caută acțiune sau entitate" value={typed} onChangeText={setTyped} autoCapitalize="none" />
        </View>
        <FilterChips options={AUDIT_PERIODS} value={period} onChange={setPeriod} label="Perioada" />
      </View>
      <PagedList
        list={list}
        loadingLabel="Se încarcă jurnalul"
        renderItem={({ item }) => (
          <View accessible accessibilityLabel={`${item.action}, ${item.entity}. ${item.actor}, ${item.agency}. ${item.when}`} className="gap-[4px] rounded-[16px] bg-card px-[14px] py-[12px]">
            <Text selectable className="font-mb text-[15px] leading-[21px] text-foreground">
              {item.action}
            </Text>
            <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">{item.entity}</Text>
            <Text className="font-m text-[14px] leading-[20px] text-foreground">
              {item.actor} · {item.agency}
            </Text>
            <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">{item.when}</Text>
          </View>
        )}
      />
    </KeyboardAvoidingView>
  );
}
