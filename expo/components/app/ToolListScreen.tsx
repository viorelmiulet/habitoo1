import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Linking, Platform, Pressable, RefreshControl, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AdminCard } from "@/components/app/AdminParts";
import { HtmlPreview } from "@/components/app/HtmlPreview";
import { OwnerProblemView } from "@/components/app/OwnerProblemView";
import { ChoiceSheet } from "@/components/app/PlatformAdminParts";
import { AskSheet, SiteLinks } from "@/components/app/PlatformControlParts";
import { PlatformStatus, RequestsSkeleton } from "@/components/app/PlatformParts";
import { SecretSheet, ToolItemRow, ToolLogo, ToolRowCard } from "@/components/app/PortalToolParts";
import { SearchField } from "@/components/app/SearchField";
import { TopBar, TopBarTitle } from "@/components/app/TopBar";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import { readable } from "@/lib/layout";
import type { OwnerProblem } from "@/lib/owner-listings";
import { searchText } from "@/lib/platform-admin";
import { TOOL_TEXT, type AnyToolAct, type AnyToolView, type ToolAsk, type ToolFamily, type ToolFilter, type ToolItem, type ToolRef, type ToolRequest, type ToolRow, type ToolSecret, addRows, filtersOf, itemRequest, parentTitle, pressGate, targetOf, toolAsk, toolParams } from "@/lib/portal-tools";
import { platformProblem, problemText } from "@/lib/store";
import { useThemeColors } from "@/lib/theme";
import { cn } from "@/lib/utils";

export interface ToolTalk {
  fetch: (ask: ToolAsk) => Promise<AnyToolView>;
  act: (request: ToolRequest) => Promise<AnyToolAct>;
}

/**
 * One screen of a family of the administrator's tools: the portal tools (SA2) and the communication tools (SA3).
 * What is on it, which rows are buttons and what each question says come from the CRM; the phone shows them, asks
 * before what has a question and sends the answer. A screen that carries a drawn preview shows only that.
 */
export function ToolListScreen({ family, talk }: { family: ToolFamily; talk: ToolTalk }) {
  const params = useLocalSearchParams<{ tool: string; id?: string; agencyId?: string }>();
  const target = useMemo(() => targetOf(params, family.isTool), [params.tool, params.id, params.agencyId, family]); // eslint-disable-line react-hooks/exhaustive-deps
  const { fetch: fetchPortalTool, act: actPortalTool } = talk;
  const insets = useSafeAreaInsets();
  const colors = useThemeColors();
  const toast = useToast();
  const [view, setView] = useState<AnyToolView | null>(null);
  const [rows, setRows] = useState<ToolRow[]>([]);
  const [next, setNext] = useState<number | null>(null);
  const [problem, setProblem] = useState<OwnerProblem | null>(null);
  const [typed, setTyped] = useState("");
  const [search, setSearch] = useState("");
  const [filters, setFilters] = useState<Record<string, string>>({});
  const [refreshing, setRefreshing] = useState(false);
  const [more, setMore] = useState<"idle" | "busy" | "failed">("idle");
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState<ToolItem | null>(null);
  const [choosing, setChoosing] = useState<ToolFilter | null>(null);
  // A new key lives only here, while its window is open.
  const [secret, setSecret] = useState<ToolSecret | null>(null);
  const turn = useRef(0);
  // One action on its way at a time: a second tap while the first is travelling sends nothing.
  const gate = useRef(pressGate()).current;
  const shown = useRef(false);

  const put = useCallback((answer: AnyToolView) => {
    setView(answer);
    setRows(answer.rows);
    setNext(answer.next);
    setProblem(null);
    shown.current = true;
  }, []);
  const load = useCallback(
    (mode: "first" | "refresh" | "quiet", state: { search: string; filters: Record<string, string> }) => {
      if (!target) return;
      const mine = ++turn.current;
      if (mode === "first") setProblem(null);
      if (mode === "refresh") setRefreshing(true);
      setMore("idle");
      fetchPortalTool(toolAsk(target, state))
        .then((answer) => {
          if (mine === turn.current) put(answer);
        })
        .catch((error: unknown) => {
          // A refresh that fails keeps what is on screen.
          if (mine === turn.current && (mode === "first" || !shown.current)) setProblem(platformProblem(error, TOOL_TEXT.failed));
        })
        .finally(() => {
          if (mine === turn.current) setRefreshing(false);
        });
    },
    [fetchPortalTool, put, target],
  );
  useEffect(() => {
    const timer = setTimeout(() => setSearch(searchText(typed)), 350);
    return () => clearTimeout(timer);
  }, [typed]);
  const state = useMemo(() => ({ search, filters }), [search, filters]);
  const stateRef = useRef(state);
  stateRef.current = state;
  useEffect(() => load(shown.current ? "quiet" : "first", state), [load, state]);
  // Back from a form or another screen: the rows may have changed there.
  useFocusEffect(
    useCallback(() => {
      if (shown.current) load("quiet", stateRef.current);
    }, [load]),
  );

  const loadMore = () => {
    if (!target || next === null || more === "busy") return;
    const mine = turn.current;
    setMore("busy");
    fetchPortalTool(toolAsk(target, { ...state, offset: next }))
      .then((answer) => {
        if (mine !== turn.current) return;
        setRows((before) => addRows(before, answer.rows));
        setNext(answer.next);
        setMore("idle");
      })
      .catch(() => {
        if (mine === turn.current) setMore("failed");
      });
  };

  const send = (item: ToolItem, answer: { confirmed?: boolean; typed?: string }) => {
    if (!target) return;
    const request = itemRequest(target, item, { ...filtersOf(view ?? { filters: [] }), ...filters }, answer);
    if (!request || !gate.enter()) return;
    setBusy(true);
    actPortalTool(request)
      .then((result) => {
        setAsking(null);
        if (result.secret) setSecret(result.secret);
        if (result.gone) {
          toast.show({ message: result.message });
          router.back();
          return;
        }
        if (result.view) put(result.view);
        // The window of a new key says it all; a message over it would only cover the screen behind.
        if (result.secret) return;
        // An address the CRM gave for this tap only (an attachment): opened now, kept nowhere.
        if (result.open) {
          Linking.openURL(result.open).catch(() => toast.error(TOOL_TEXT.openFailed));
          return;
        }
        if (result.go && family.isTool(result.go.tool)) router.push({ pathname: family.listPath, params: toolParams(result.go) });
        if (result.done) toast.show({ message: result.message });
        else toast.error(result.message);
      })
      .catch((error: unknown) => toast.error(problemText(error, TOOL_TEXT.actFailed)))
      .finally(() => {
        gate.leave();
        setBusy(false);
      });
  };
  const act = (item: ToolItem) => (item.ask ? setAsking(item) : send(item, {}));
  // A screen this copy of the app does not know is not opened.
  const go = (ref: ToolRef) => (family.isTool(ref.tool) ? router.push({ pathname: family.listPath, params: toolParams(ref) }) : undefined);
  const open = (item: ToolItem) => {
    if (!target) return;
    if (item.form) router.push({ pathname: family.formPath, params: { ...toolParams(target), form: item.form } });
    else if (item.open) go(item.open);
  };

  if (!target) return <OwnerProblemView problem={{ kind: "gone", title: "Nu mai există", message: "Pagina cerută nu există.", retry: false }} onRetry={() => undefined} />;
  const homeKey = !target.id && !target.agencyId ? family.homeKey[target.tool] : undefined;
  const title = view?.title ?? "";
  // Beside „Înapoi” stands where this screen belongs; its own name is the title under it.
  const above = parentTitle(family, target.tool, view?.subtitle);

  const header = view ? (
    <View className="gap-[12px] pb-[12px]">
      {homeKey ? null : (
        <View className="flex-row items-center gap-[12px] px-[2px]">
          {view.logo ? <ToolLogo logo={view.logo} size={48} /> : null}
          <View className="min-w-0 flex-1 gap-[2px]">
            <Text accessibilityRole="header" className="font-mx tracking-[-0.5px] text-[22px] leading-[28px] text-foreground">
              {view.title}
            </Text>
            {view.subtitle && view.subtitle !== above ? <Text className="font-m text-[14px] leading-[20px] text-muted-foreground">{view.subtitle}</Text> : null}
          </View>
          {view.badge ? <PlatformStatus label={view.badge.label} tone={view.badge.tone} /> : null}
        </View>
      )}
      {homeKey && view.subtitle ? <Text className="px-[2px] font-ms text-[14px] leading-[20px] text-foreground">{view.subtitle}</Text> : null}
      {view.note ? <Text className="px-[2px] font-m text-[14px] leading-[20px] text-muted-foreground">{view.note}</Text> : null}
      {view.add ? (
        <Button className="min-h-[50px]" onPress={() => router.push({ pathname: family.formPath, params: { ...toolParams(target), form: view.add?.form ?? "" } })}>
          {view.add.label}
        </Button>
      ) : null}
      {view.search ? <SearchField accessibilityLabel={view.search.label} placeholder={view.search.placeholder} value={typed} onChangeText={setTyped} autoCapitalize="none" autoCorrect={false} /> : null}
      {view.filters.length > 0 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 8 }} style={{ flexGrow: 0 }}>
          {view.filters.map((filter) => {
            const value = filters[filter.key] ?? filter.value;
            if (filter.kind !== "choice")
              return (
                <Input
                  key={filter.key}
                  accessibilityLabel={filter.label}
                  placeholder={filter.label}
                  placeholderTextColor={colors.mutedForeground}
                  keyboardType={filter.kind === "number" ? "number-pad" : "default"}
                  maxLength={filter.kind === "number" ? 3 : 100}
                  value={value}
                  onChangeText={(text) => setFilters((before) => ({ ...before, [filter.key]: text }))}
                  className="min-h-[44px] min-w-[110px] rounded-full py-[8px] text-[15px] leading-[21px]"
                />
              );
            const picked = filter.choices.find((choice) => choice.value === value);
            const on = value !== (filter.choices[0]?.value ?? "");
            return (
              <Pressable
                key={filter.key}
                accessibilityRole="button"
                accessibilityLabel={`${filter.label}: ${picked?.label ?? "neales"}. Schimbă`}
                onPress={() => setChoosing(filter)}
                className={cn("min-h-[44px] min-w-[44px] items-center justify-center rounded-full px-[16px] active:opacity-80", on ? "bg-primary" : "bg-card")}
              >
                <Text className={cn("font-mb text-[14px] leading-[20px]", on ? "text-primary-foreground" : "text-foreground")} numberOfLines={1}>
                  {picked?.label ?? filter.label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      ) : null}
      {view.sections.map((section) => (
        <AdminCard key={section.title} title={section.title} description={section.note}>
          <View>
            {section.items.map((item, index) => (
              <ToolItemRow key={`${item.id}-${item.target ?? index}`} item={item} first={index === 0} busy={busy} onAct={act} onOpen={open} />
            ))}
          </View>
        </AdminCard>
      ))}
    </View>
  ) : undefined;

  const footer = view ? (
    <View className="gap-[12px] pt-[12px]">
      {more === "busy" ? (
        <View accessibilityLabel="Se încarcă următoarele" className="items-center py-[12px]">
          <ActivityIndicator color={colors.mutedForeground} />
        </View>
      ) : more === "failed" ? (
        <View className="gap-[8px]">
          <Text accessibilityRole="alert" className="text-center font-m text-[14px] leading-[20px] text-muted-foreground">
            Următoarele nu au putut fi încărcate.
          </Text>
          <Button variant="tinted" className="min-h-[48px]" onPress={loadMore}>
            Reîncearcă
          </Button>
        </View>
      ) : null}
      {view.site.length > 0 ? (
        <AdminCard title="Pe site">
          <SiteLinks links={view.site} />
        </AdminCard>
      ) : null}
    </View>
  ) : undefined;

  const listed = view !== null && (view.rows.length > 0 || view.search !== null || (view.sections.length === 0 && view.empty !== null));
  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"} className="bg-background">
      {homeKey ? (
        <TopBar icon={homeKey} title={title}>
          <TopBarTitle>{title}</TopBarTitle>
        </TopBar>
      ) : (
        <TopBar>
          <TopBarTitle>{above}</TopBarTitle>
        </TopBar>
      )}
      {problem ? (
        <OwnerProblemView problem={problem} onRetry={() => load("first", state)} />
      ) : !view ? (
        <View className="px-[18px] pt-[12px]">
          <RequestsSkeleton label={TOOL_TEXT.loading} />
        </View>
      ) : view.html ? (
        <HtmlPreview html={view.html} label={`${view.title}: ${view.subtitle ?? ""}`} style={{ flex: 1, marginBottom: insets.bottom }} />
      ) : (
        <FlatList
          data={rows}
          keyExtractor={(row) => row.id}
          keyboardShouldPersistTaps="handled"
          contentInsetAdjustmentBehavior="never"
          contentContainerStyle={[readable, { flexGrow: 1, paddingHorizontal: 18, paddingTop: 12, paddingBottom: insets.bottom + 24 }]}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load("refresh", state)} tintColor={colors.mutedForeground} />}
          onEndReached={more === "failed" ? undefined : loadMore}
          onEndReachedThreshold={0.4}
          ListHeaderComponent={header}
          ListFooterComponent={footer}
          ListEmptyComponent={
            listed && view.empty ? (
              <View className="gap-[4px] rounded-[20px] bg-card p-[16px]">
                <Text accessibilityRole="header" className="font-mx text-[17px] leading-[23px] text-foreground">
                  {view.empty.title}
                </Text>
                <Text className="font-m text-[14px] leading-[20px] text-muted-foreground">{view.empty.description}</Text>
              </View>
            ) : undefined
          }
          ItemSeparatorComponent={Gap}
          renderItem={({ item }) => <ToolRowCard row={item} onOpen={(row) => (row.open ? go(row.open) : undefined)} />}
        />
      )}
      <AskSheet
        ask={asking?.ask ?? null}
        busy={busy}
        danger={asking?.danger === true || asking?.kind === "key" || asking?.id === "deactivate"}
        text={asking?.ask?.typed ? { kind: "word", word: asking.ask.typed } : null}
        onConfirm={(word) => (asking ? send(asking, { confirmed: true, typed: word }) : undefined)}
        onCancel={() => (busy ? undefined : setAsking(null))}
      />
      <ChoiceSheet
        title={choosing ? choosing.label : null}
        choices={(choosing?.choices ?? []).map((choice) => ({ value: choice.value, label: choice.label, current: choice.value === (filters[choosing?.key ?? ""] ?? choosing?.value ?? "") }))}
        onPick={(value) => {
          const filter = choosing;
          setChoosing(null);
          if (filter) setFilters((before) => ({ ...before, [filter.key]: value }));
        }}
        onCancel={() => setChoosing(null)}
      />
      <SecretSheet secret={secret} onClose={() => setSecret(null)} />
    </KeyboardAvoidingView>
  );
}

function Gap() {
  return <View className="h-[12px]" />;
}
