import { router, useFocusEffect } from "expo-router";
import { Rise, useRise } from "@/components/app/Rise";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FlatList, KeyboardAvoidingView, Platform, Pressable, RefreshControl, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { StateLabel } from "@/components/app/ContractParts";
import { Empty } from "@/components/app/Empty";
import { Icon } from "@/components/app/Icon";
import { OwnerProblemView } from "@/components/app/OwnerProblemView";
import { Pills } from "@/components/app/Pills";
import { SearchField } from "@/components/app/SearchField";
import { TopBar, TopBarTitle } from "@/components/app/TopBar";
import { useNow } from "@/components/native";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { useToast, ToastLift } from "@/components/ui/Toast";
import {
  activeContractFilters,
  clearContractFilters,
  contractCardLine,
  contractDate,
  contractFilterInput,
  type ContractList,
  contractSignatures,
  contractsNarrowed,
  CONTRACTS_TRUNCATED_NOTE,
  contractsTotal,
  type ContractSummary,
  contractTone,
  filtersLabel,
  shortKind,
} from "@/lib/contracts";
import { readable } from "@/lib/layout";
import type { OwnerProblem } from "@/lib/owner-listings";
import { contractLoadProblem, problemText, useStore } from "@/lib/store";
import { useThemeColors } from "@/lib/theme";
import { useHabiRoom } from "@/lib/habi-bubble-store";

/** Contracte: the documents the agent sees on the site too, searched by title and filtered by type and state. */
export default function ContractsScreen() {
  // The last row can be scrolled above Habi's bubble.
  const habiRoom = useHabiRoom();
  const rise = useRise();
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const now = useNow("minute");
  const { contractFilters: filters, setContractFilters, fetchContracts } = useStore();
  const [loaded, setLoaded] = useState<ContractList | null>(null);
  const [problem, setProblem] = useState<OwnerProblem | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [query, setQuery] = useState(filters.q);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const turn = useRef(0);
  const asked = useMemo(() => JSON.stringify(contractFilterInput(filters)), [filters]);
  const current = useRef(filters);
  current.current = filters;

  const load = useCallback(
    (mode: "first" | "refresh" | "quiet") => {
      const mine = ++turn.current;
      if (mode === "first") {
        setLoaded(null);
        setProblem(null);
      } else if (mode === "refresh") setRefreshing(true);
      fetchContracts(current.current)
        .then((list) => {
          if (mine !== turn.current) return;
          setProblem(null);
          setLoaded(list);
        })
        .catch((error: unknown) => {
          if (mine !== turn.current) return;
          // A refresh that fails keeps the list already on screen and says why.
          if (mode === "refresh") toast.error(problemText(error, "Lista nu a putut fi reîmprospătată."));
          else if (mode === "first") setProblem(contractLoadProblem(error, "list"));
        })
        .finally(() => {
          if (mine === turn.current) setRefreshing(false);
        });
    },
    [fetchContracts, toast],
  );

  const loadedFor = useRef<string | null>(null);
  useEffect(() => {
    if (loadedFor.current === asked) return;
    loadedFor.current = asked;
    load("first");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asked]);

  // Back from a contract: its state may have changed (sent, cancelled), so the list is asked again, quietly.
  const seen = useRef(false);
  useFocusEffect(
    useCallback(() => {
      if (seen.current) load("quiet");
      seen.current = true;
    }, [load]),
  );

  // The search runs after a pause in typing.
  useEffect(() => {
    if (query.trim() === current.current.q.trim()) return;
    const timer = setTimeout(() => setContractFilters({ ...current.current, q: query }), 500);
    return () => clearTimeout(timer);
  }, [query, setContractFilters]);

  const active = activeContractFilters(filters);
  const clear = () => {
    setQuery("");
    setContractFilters({ ...clearContractFilters(filters), q: "" });
  };

  const header = (
    <View className="gap-[10px] pb-[10px]">
      <SearchField value={query} onChangeText={setQuery} placeholder="Caută după titlu…" accessibilityLabel="Caută contracte după titlu" onSubmitEditing={() => setContractFilters({ ...filters, q: query })} />
      {filtersOpen && loaded ? (
        <View className="gap-[10px] rounded-[20px] bg-card p-[14px]">
          <Text accessibilityRole="header" className="font-mb text-[13px] leading-[18px] text-muted-foreground">
            Stare
          </Text>
          <Pills label="Stare" options={loaded.statuses} isOn={(value) => filters.status === value} onToggle={(value) => setContractFilters({ ...filters, status: filters.status === value ? null : value })} />
          <Text accessibilityRole="header" className="mt-[4px] font-mb text-[13px] leading-[18px] text-muted-foreground">
            Tip
          </Text>
          <Pills
            label="Tip"
            options={loaded.kinds.map((kind) => ({ value: kind.value, label: shortKind(kind.label) }))}
            isOn={(value) => filters.kind === value}
            onToggle={(value) => setContractFilters({ ...filters, kind: filters.kind === value ? null : value })}
          />
          {active > 0 ? (
            <Pressable accessibilityRole="button" onPress={() => setContractFilters(clearContractFilters(filters))} className="min-h-[44px] justify-center self-start active:opacity-70">
              <Text className="font-mb text-[15px] leading-[21px] text-brass-text">Șterge filtrele</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
      {loaded && loaded.contracts.length > 0 ? (
        <Text accessibilityRole="header" className="font-mb text-[15px] leading-[21px] text-foreground">
          {contractsTotal(loaded.contracts.length, loaded.truncated)}
        </Text>
      ) : null}
    </View>
  );

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"} className="bg-background">
      <TopBar flush icon="contracts" title="Contracte">
        <TopBarTitle>Contracte</TopBarTitle>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={filtersLabel(active)}
          accessibilityState={{ expanded: filtersOpen }}
          aria-expanded={filtersOpen}
          onPress={() => setFiltersOpen((open) => !open)}
          className="h-[44px] min-w-[44px] flex-row items-center justify-center gap-[6px] rounded-full bg-card px-[12px] active:opacity-70"
        >
          <Icon name="sliders" size={20} color={colors.foreground} weight={2} />
          {active > 0 ? (
            <View className="min-h-[20px] min-w-[20px] items-center justify-center rounded-full bg-brass px-[5px]">
              <Text className="font-mb text-[12px] leading-[16px] text-[#0e1e2b]">{active}</Text>
            </View>
          ) : null}
        </Pressable>
      </TopBar>
      {problem ? (
        <OwnerProblemView problem={problem} onRetry={() => load("first")} />
      ) : (
        <FlatList
          data={loaded?.contracts ?? []}
          keyExtractor={(contract) => contract.id}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          contentInsetAdjustmentBehavior="never"
          contentContainerStyle={[readable, { flexGrow: 1, paddingHorizontal: 20, paddingTop: 12, paddingBottom: 24 + habiRoom }]}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load("refresh")} tintColor={colors.mutedForeground} />}
          ListHeaderComponent={header}
          ListEmptyComponent={
            !loaded ? (
              <ListSkeleton />
            ) : contractsNarrowed(filters) ? (
              <Empty title="Niciun contract găsit" description="Niciun contract nu se potrivește cu căutarea și filtrele alese." action={{ label: "Șterge filtrele", onPress: clear }} />
            ) : (
              <Empty title="Niciun contract încă" description="Contractele tale apar aici, cu starea semnăturilor." action={{ label: "Contract nou", onPress: () => router.push("/contracts/new") }} />
            )
          }
          ItemSeparatorComponent={Gap}
          ListFooterComponent={
            loaded?.truncated ? <Text className="pt-[14px] font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">{CONTRACTS_TRUNCATED_NOTE}</Text> : undefined
          }
          renderItem={({ item, index }) => (
            <Rise by={rise} index={index}>
              <ContractCard contract={item} now={now} />
            </Rise>
          )}
        />
      )}
      {problem ? null : (
        <View className="border-t border-border bg-background px-[20px] pt-[10px]" style={{ paddingBottom: insets.bottom + 10 }}>
          <ToastLift />
          <View style={readable}>
            <Button className="min-h-[52px]" onPress={() => router.push("/contracts/new")}>
              Contract nou
            </Button>
          </View>
        </View>
      )}
    </KeyboardAvoidingView>
  );
}

function Gap() {
  return <View className="h-[10px]" />;
}

function ListSkeleton() {
  return (
    <View accessibilityLabel="Se încarcă contractele" className="gap-[10px]">
      {Array.from({ length: 5 }, (_, i) => (
        <View key={i} className="gap-[8px] rounded-[18px] bg-card p-[14px]">
          <View className="h-[18px] w-4/5 rounded-full bg-muted" />
          <View className="h-[14px] w-3/5 rounded-full bg-muted" />
          <View className="h-[14px] w-2/5 rounded-full bg-muted" />
        </View>
      ))}
    </View>
  );
}

/** One contract: its title, then type, parties and property, then the date, the signatures and the state. */
function ContractCard({ contract, now }: { contract: ContractSummary; now: Date }) {
  const line = contractCardLine(contract);
  const date = contractDate(contract.createdAt, now);
  const signatures = contractSignatures(contract.partiesSigned, contract.partiesTotal);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[contract.title, contract.statusLabel, line, contract.number, date, signatures].filter(Boolean).join(", ")}
      onPress={() => router.push({ pathname: "/contracts/[id]", params: { id: contract.id } })}
      className="gap-[4px] rounded-[18px] bg-card p-[14px] active:opacity-80"
    >
      <Text className="font-mb text-[16px] leading-[22px] text-foreground" numberOfLines={2}>
        {contract.title}
      </Text>
      <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground" numberOfLines={2}>
        {line}
      </Text>
      {contract.number ? (
        <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground" numberOfLines={1}>
          {contract.number}
        </Text>
      ) : null}
      <View className="mt-[4px] flex-row flex-wrap items-center justify-between gap-x-[12px] gap-y-[4px]">
        <StateLabel tone={contractTone(contract.statusTone)}>{contract.statusLabel}</StateLabel>
        <Text className="font-ms text-[13px] leading-[18px] text-muted-foreground">{[date, signatures].filter(Boolean).join(" · ")}</Text>
      </View>
    </Pressable>
  );
}
