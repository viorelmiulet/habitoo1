import { router } from "expo-router";
import { Rise, useRise } from "@/components/app/Rise";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from "react-native";

import { Avatar, type AvatarTone } from "@/components/app/Avatar";
import { Empty } from "@/components/app/Empty";
import { Icon } from "@/components/app/Icon";
import { LoadError } from "@/components/app/LoadError";
import { SearchField } from "@/components/app/SearchField";
import { SkeletonRows } from "@/components/app/Skeleton";
import { useNow } from "@/components/native";
import { TabActionFab } from "@/components/tab-action";
import { Text } from "@/components/ui/Text";
import { type Lead, STAGES } from "@/lib/data";
import { tick } from "@/lib/haptics";
import { readable } from "@/lib/layout";
import { type LeadFilter, leadFilters, leadMeta, leadSearchText, stageCount } from "@/lib/leads";
import { agoLabel } from "@/lib/schedule";
import { call, useTabPadding, whatsapp } from "@/lib/screen";
import { useStore } from "@/lib/store";
import { tabAction } from "@/lib/tabs";
import { brand, useAppColorScheme, useThemeColors } from "@/lib/theme";
import { cn } from "@/lib/utils";
import { whatsappNumber } from "@/lib/whatsapp";

// The circles of the new leads' cards take the model's three tints in turn.
const CARD_TONES: AvatarTone[] = ["copper", "teal", "plain"];

type Row =
  | { kind: "stage"; key: string; label: string; note: string }
  | { kind: "card"; key: string; lead: Lead; first: boolean; tone: AvatarTone }
  | { kind: "lead"; key: string; lead: Lead; first: boolean; last: boolean };

/** New leads are cards; every other stage is a compact row inside one card. */
function leadRows(leads: Lead[]): Row[] {
  let cards = 0;
  return leads.map((lead, i) =>
    lead.stage === "new"
      ? { kind: "card" as const, key: lead.id, lead, first: i === 0, tone: CARD_TONES[cards++ % CARD_TONES.length]! }
      : { kind: "lead" as const, key: lead.id, lead, first: i === 0 || leads[i - 1]?.stage === "new", last: i === leads.length - 1 || leads[i + 1]?.stage === "new" },
  );
}

export default function LeadsScreen() {
  const rise = useRise();
  const store = useStore();
  const pad = useTabPadding();
  const now = useNow("minute");
  const ready = store.state === "ready";
  const chosen = store.leadStage;
  const filters = leadFilters(store.leadCounts, chosen);
  const filtering = ready && chosen !== null;
  const waiting = filtering && store.stageLeadsState === "loading";
  const failed = filtering && store.stageLeadsState === "error";
  const colors = useThemeColors();

  // The model's search: the button beside the title opens a field in place of the filters; the CRM does the searching.
  const [searching, setSearching] = useState(false);
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<{ leads: Lead[]; hasMore: boolean } | null>(null);
  const [searchFailed, setSearchFailed] = useState(false);
  const [again, setAgain] = useState(0);
  const turn = useRef(0);
  const { findLeads } = store;
  const text = searching ? leadSearchText(query) : null;
  useEffect(() => {
    const mine = ++turn.current;
    setFound(null);
    setSearchFailed(false);
    if (text === null) return;
    // A moment after the agent stops typing.
    const timer = setTimeout(() => {
      findLeads(text)
        .then((answer) => {
          if (mine === turn.current) setFound(answer);
        })
        .catch(() => {
          if (mine === turn.current) setSearchFailed(true);
        });
    }, 350);
    return () => clearTimeout(timer);
  }, [text, findLeads, again]);
  const toggleSearch = () => {
    tick();
    setSearching((on) => !on);
    setQuery("");
  };

  const rows: Row[] = !ready
    ? []
    : searching
      ? leadRows(found?.leads ?? [])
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
                note: stage.value === "new" ? "așteaptă primul răspuns" : String(stageCount(store.leadCounts, stage.value) || leads.length),
              },
              ...leadRows(leads),
            ];
          });

  const more = searching ? false : filtering ? store.stageLeadsMore : store.leadsMore;
  const choose = (filter: LeadFilter) => {
    if (filter.stage === chosen) return;
    tick();
    store.chooseLeadStage(filter.stage);
  };

  // The search field brings the keyboard up: the list shrinks above it, as on Proprietăți.
  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"} className="bg-background">
      <FlatList
        data={rows}
        keyExtractor={(r) => r.key}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[readable, pad, { flexGrow: 1 }]}
        onEndReachedThreshold={0.6}
        onEndReached={searching ? undefined : filtering ? store.loadMoreStageLeads : store.loadMoreLeads}
        ListHeaderComponent={
          <View>
            <View className="h-[44px] flex-row items-center px-[20px]">
              <Text accessibilityRole="header" className="flex-1 font-mx tracking-[-0.7px] text-[28px] leading-[34px] text-foreground">
                Lead-uri
              </Text>
              {ready ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={searching ? "Închide căutarea" : "Caută un lead"}
                  onPress={toggleSearch}
                  className="h-[44px] w-[44px] items-center justify-center rounded-full bg-card active:opacity-70"
                >
                  <Icon name={searching ? "x" : "search"} size={20} color={colors.foreground} weight={2} />
                </Pressable>
              ) : null}
            </View>
            {ready && searching ? (
              <View className="mt-[14px] px-[20px]">
                <SearchField autoFocus value={query} onChangeText={setQuery} placeholder="Caută după nume, telefon sau ce caută" accessibilityLabel="Caută lead-uri" />
                {text === null ? <Text className="mt-[10px] font-m text-[14px] leading-[20px] text-muted-foreground">Scrie cel puțin două litere sau cifre.</Text> : null}
              </View>
            ) : null}
            {ready && searching && text !== null && found === null && !searchFailed ? <SkeletonRows className="mt-group" count={4} /> : null}
            {ready && searching && searchFailed ? <LoadError message="Căutarea nu a reușit. Verifică internetul și încearcă din nou." onRetry={() => setAgain((n) => n + 1)} /> : null}
            {ready && searching && rows.length > 0 ? <View className="h-[14px]" /> : null}
            {ready && !searching && (store.leads.length > 0 || chosen !== null || filters.length > 1) ? (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                accessibilityRole="tablist"
                className="mt-[14px]"
                contentContainerStyle={{ paddingHorizontal: 20, gap: 6 }}
              >
                {filters.map((filter) => (
                  <FilterChip key={filter.key} filter={filter} selected={filter.stage === chosen} onPress={() => choose(filter)} />
                ))}
              </ScrollView>
            ) : null}
            {store.state === "loading" || (waiting && !searching) ? <SkeletonRows className="mt-group" count={6} /> : null}
            {store.state === "error" || store.state === "unavailable" ? (
              <LoadError message={store.problem ?? "Lead-urile nu au putut fi încărcate."} onRetry={store.state === "error" ? store.reload : undefined} />
            ) : null}
            {failed && !searching ? <LoadError message="Lead-urile nu au putut fi încărcate." onRetry={() => store.chooseLeadStage(chosen)} /> : null}
            {filtering && !searching && rows.length > 0 ? <View className="h-[14px]" /> : null}
          </View>
        }
        ListEmptyComponent={
          !ready ? undefined : searching ? (
            found && found.leads.length === 0 ? (
              <Empty title="Niciun lead găsit" description="Încearcă alt nume sau alt număr de telefon." />
            ) : undefined
          ) : waiting || failed ? undefined : filtering ? (
            <Empty title="Niciun lead în această etapă" action={{ label: "Adaugă un lead", onPress: () => router.push("/new-lead") }} />
          ) : (
            <Empty
              title="Niciun lead încă"
              description="Lead-urile tale din Habitoo apar aici. Poți adăuga unul chiar acum."
              action={{ label: "Adaugă un lead", onPress: () => router.push("/new-lead") }}
            />
          )
        }
        ListFooterComponent={
          searching ? (
            found?.hasMore ? (
              <Text className="mx-[20px] mt-[12px] font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">Sunt și alte rezultate. Scrie mai mult ca să le restrângi.</Text>
            ) : undefined
          ) : ready && more && !waiting && !failed ? (
            <ActivityIndicator className="my-inset" />
          ) : undefined
        }
        renderItem={({ item, index }) => (
          <Rise by={rise} index={index}>
            {item.kind === "stage" ? (
            <Text accessibilityRole="header" className="mt-[14px] px-[20px] pb-[10px] font-mb text-[15px] leading-[20px] text-foreground" numberOfLines={1}>
              {item.label}
              <Text className="font-m text-[15px] leading-[20px] text-muted-foreground">
                {" · "}
                {item.note}
              </Text>
            </Text>
          ) : item.kind === "card" ? (
            <View className={cn("mx-[20px]", !item.first && "mt-[10px]")}>
              <NewLeadCard lead={item.lead} now={now} tone={item.tone} />
            </View>
          ) : (
            <View className={cn("mx-[20px] overflow-hidden bg-card", item.first && "rounded-t-[20px]", item.last && "rounded-b-[20px]")}>
              {item.first ? null : <View className="ml-[70px] h-[1px] bg-border" />}
              <LeadRow lead={item.lead} now={now} />
            </View>
          )}
          </Rise>
        )}
      />
      <TabActionFab action={tabAction} />
    </KeyboardAvoidingView>
  );
}

function FilterChip({ filter, selected, onPress }: { filter: LeadFilter; selected: boolean; onPress: () => void }) {
  const dark = useAppColorScheme() === "dark";
  const colors = useThemeColors();
  return (
    <Pressable
      accessibilityRole="tab"
      aria-selected={selected}
      accessibilityLabel={filter.count === null ? filter.label : `${filter.label}, ${filter.count}`}
      onPress={onPress}
      className={cn("h-[44px] flex-row items-center gap-[6px] rounded-full px-[11px] active:opacity-70", selected ? "bg-primary" : "bg-card")}
    >
      <Text className={cn("text-[14px] leading-[19px]", selected ? "font-mb text-primary-foreground" : "font-ms text-foreground")}>{filter.label}</Text>
      {filter.count === null ? null : (
        <Text
          className={cn("text-[14px] leading-[19px]", selected ? "font-mb" : "font-ms")}
          style={{ color: selected ? (dark ? colors.primaryForeground : brand.brass) : colors.mutedForeground }}
        >
          {filter.count}
        </Text>
      )}
    </Pressable>
  );
}

/** A lead nobody answered yet: who, how long ago, what they wrote, and the two ways to answer. */
function NewLeadCard({ lead, now, tone }: { lead: Lead; now: Date; tone: AvatarTone }) {
  const store = useStore();
  const colors = useThemeColors();
  const meta = leadMeta(lead);
  const phone = lead.phone;
  const ago = agoLabel(lead.createdAt, now);
  return (
    <View className="gap-[10px] rounded-[20px] bg-card p-[14px]">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={[lead.name, ago, meta, lead.wants].filter(Boolean).join(", ")}
        onPress={() => router.push(`/lead/${lead.id}`)}
        className="gap-[10px] active:opacity-70"
      >
        <View className="flex-row items-center gap-[12px]">
          <Avatar name={lead.name} tone={tone} />
          <View className="min-w-0 flex-1">
            <View className="flex-row items-baseline gap-[8px]">
              <Text className="flex-1 font-mb text-[16px] leading-[22px] text-foreground" numberOfLines={1}>
                {lead.name}
              </Text>
              <Text className="font-mb text-[13px] leading-[18px] text-brass-text">{ago}</Text>
            </View>
            {meta ? (
              <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground" numberOfLines={1}>
                {meta}
              </Text>
            ) : null}
          </View>
        </View>
        {lead.wants ? (
          <View className="rounded-[14px] bg-background px-[12px] py-[10px]">
            <Text className="font-m text-[14px] leading-[20px] text-foreground" numberOfLines={3}>
              {lead.wants}
            </Text>
          </View>
        ) : null}
      </Pressable>
      {phone ? (
        <View className="flex-row gap-[8px]">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Sună-l pe ${lead.name}`}
            onPress={() => call(phone)}
            className="h-[44px] flex-1 flex-row items-center justify-center gap-[8px] rounded-[14px] bg-primary active:opacity-80"
          >
            <Icon name="phone" size={18} color={colors.primaryForeground} weight={2} />
            <Text className="font-mb text-[15px] leading-[21px] text-primary-foreground">Sună</Text>
          </Pressable>
          {whatsappNumber(phone) ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Scrie-i lui ${lead.name} pe WhatsApp`}
              onPress={() => void whatsapp(phone)}
              className="h-[44px] flex-1 flex-row items-center justify-center gap-[8px] rounded-[14px] bg-secondary active:opacity-80"
            >
              <Icon name="chat" size={18} color={colors.foreground} weight={2} />
              <Text className="font-mb text-[15px] leading-[21px] text-foreground">WhatsApp</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

export function LeadRow({ lead, now }: { lead: Lead; now: Date }) {
  const colors = useThemeColors();
  const detail = lead.wants || leadMeta(lead) || lead.phone || "";
  const ago = agoLabel(lead.createdAt, now);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[lead.name, detail, ago].filter(Boolean).join(", ")}
      onPress={() => router.push(`/lead/${lead.id}`)}
      className="min-h-[64px] flex-row items-center gap-[12px] px-[14px] py-[10px] active:bg-secondary"
    >
      <Avatar name={lead.name} />
      <View className="min-w-0 flex-1">
        <Text className="font-mb text-[16px] leading-[22px] text-foreground" numberOfLines={1}>
          {lead.name}
        </Text>
        <View className="flex-row">
          {detail ? (
            <Text className="shrink font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground" numberOfLines={1}>
              {detail}
            </Text>
          ) : null}
          <Text className="shrink-0 font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground" numberOfLines={1}>
            {detail ? "\u00a0· " : ""}
            {ago}
          </Text>
        </View>
      </View>
      <Icon name="right" size={16} color={colors.mutedForeground} weight={2} />
    </Pressable>
  );
}
