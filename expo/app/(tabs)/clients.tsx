import { router } from "expo-router";
import { Rise, useRise } from "@/components/app/Rise";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Platform, Pressable, View } from "react-native";

import { Avatar } from "@/components/app/Avatar";
import { Empty } from "@/components/app/Empty";
import { Icon } from "@/components/app/Icon";
import { LoadError } from "@/components/app/LoadError";
import { MatchesPanel } from "@/components/app/MatchesPanel";
import { SearchField } from "@/components/app/SearchField";
import { Segments } from "@/components/app/Segments";
import { SkeletonRows } from "@/components/app/Skeleton";
import { TabActionFab } from "@/components/tab-action";
import { Text } from "@/components/ui/Text";
import { type ClientRequest, type Contact, contactTypeLabel, requestLine, requestStatusLabel } from "@/lib/clients";
import { readable } from "@/lib/layout";
import { useTabPadding } from "@/lib/screen";
import { useStore } from "@/lib/store";
import { tabAction } from "@/lib/tabs";
import { useThemeColors } from "@/lib/theme";
import { cn } from "@/lib/utils";

type View_ = "contacts" | "requests" | "matches";

const VIEWS: { label: string; value: View_ }[] = [
  { label: "Contacte", value: "contacts" },
  { label: "Cereri", value: "requests" },
  { label: "Potriviri", value: "matches" },
];

type Row = { kind: "contact"; key: string; contact: Contact } | { kind: "request"; key: string; request: ClientRequest };

export default function ClientsScreen() {
  const rise = useRise();
  const store = useStore();
  const pad = useTabPadding();
  const [view, setView] = useState<View_>("contacts");
  const [query, setQuery] = useState(store.contactQuery);
  const { loadClients, searchContacts, contactQuery } = store;
  const latest = useRef(contactQuery);
  latest.current = contactQuery;

  useEffect(loadClients, [loadClients]);

  // The CRM does the searching, a moment after the agent stops typing.
  useEffect(() => {
    if (query === latest.current) return;
    const timer = setTimeout(() => searchContacts(query), 350);
    return () => clearTimeout(timer);
  }, [query, searchContacts]);

  const ready = store.clientsState === "ready";
  const rows: Row[] = !ready
    ? []
    : view === "contacts"
      ? store.contacts.map((contact) => ({ kind: "contact" as const, key: contact.id, contact }))
      : store.requests.map((request) => ({ kind: "request" as const, key: request.id, request }));
  const more = view === "contacts" ? store.contactsMore : store.requestsMore;
  const add = () => router.push(view === "contacts" ? "/contact-form" : "/request-form");

  if (view === "matches" && ready) {
    return (
      <MatchesPanel
        padding={pad}
        header={
          <View className="gap-[12px] px-[20px]">
            <Text accessibilityRole="header" className="font-mx tracking-[-0.7px] text-[28px] leading-[34px] text-foreground">
              Clienți
            </Text>
            <Segments label="Ce arată lista" options={VIEWS} value={view} onChange={setView} />
          </View>
        }
      />
    );
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"} className="bg-background">
      <FlatList
        data={rows}
        keyExtractor={(row) => row.key}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[readable, pad, { flexGrow: 1 }]}
        onEndReachedThreshold={0.6}
        onEndReached={view === "contacts" ? store.loadMoreContacts : store.loadMoreRequests}
        ListHeaderComponent={
          <View className="pb-[12px]">
            <View className="gap-[12px] px-[20px]">
              <Text accessibilityRole="header" className="font-mx tracking-[-0.7px] text-[28px] leading-[34px] text-foreground">
                Clienți
              </Text>
              {ready ? (
                <>
                  <Segments label="Ce arată lista" options={VIEWS} value={view} onChange={setView} />
                  {view === "contacts" ? <SearchField value={query} onChangeText={setQuery} placeholder="Caută după nume, telefon sau email" accessibilityLabel="Caută contacte" /> : null}
                </>
              ) : null}
            </View>
            {store.clientsState === "loading" || store.clientsState === "idle" ? <SkeletonRows className="mt-inset" count={6} /> : null}
            {store.clientsState === "error" || store.clientsState === "unavailable" ? (
              <LoadError message={store.clientsProblem ?? "Clienții nu au putut fi încărcați."} onRetry={store.clientsState === "error" ? loadClients : undefined} />
            ) : null}
          </View>
        }
        ListEmptyComponent={
          !ready ? undefined : view === "requests" ? (
            <Empty title="Nicio cerere încă" description="Cererile clienților tăi din Habitoo apar aici." action={{ label: "Adaugă o cerere", onPress: add }} />
          ) : store.contactsLoading ? (
            <SkeletonRows count={6} />
          ) : contactQuery.trim() ? (
            <Empty title="Nimic găsit" description="Încearcă alt nume sau alt număr de telefon." />
          ) : (
            <Empty title="Niciun contact încă" description="Contactele agenției din Habitoo apar aici." action={{ label: "Adaugă un contact", onPress: add }} />
          )
        }
        ListFooterComponent={ready && more ? <ActivityIndicator className="my-inset" /> : undefined}
        renderItem={({ item, index }) => (
          <Rise by={rise} index={index}>
            {(
          // One white card for the whole list: the first and the last row round its corners.
          <View className={cn("mx-[20px] overflow-hidden bg-card", index === 0 && "rounded-t-[20px]", index === rows.length - 1 && "rounded-b-[20px]")}>
            {index > 0 ? <View className="ml-[70px] h-[1px] bg-border" /> : null}
            {item.kind === "contact" ? <ContactRow contact={item.contact} /> : <RequestRow request={item.request} card />}
          </View>
        )}
          </Rise>
        )}
      />
      <TabActionFab action={tabAction} />
    </KeyboardAvoidingView>
  );
}

function ContactRow({ contact }: { contact: Contact }) {
  const colors = useThemeColors();
  const type = contact.type === "__unknown__" ? "" : contactTypeLabel(contact.type);
  const detail = [type, contact.phone ?? contact.email ?? contact.company].filter(Boolean).join(", ");
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${contact.name}${detail ? `, ${detail}` : ""}`}
      onPress={() => router.push(`/contact/${contact.id}`)}
      className="min-h-[64px] flex-row items-center gap-[12px] px-[14px] py-[10px] active:bg-secondary"
    >
      <Avatar name={contact.name} />
      <View className="min-w-0 flex-1">
        <Text className="font-mb text-[16px] leading-[22px] text-foreground" numberOfLines={1}>
          {contact.name}
        </Text>
        {detail ? (
          <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground" numberOfLines={1}>
            {detail}
          </Text>
        ) : null}
      </View>
      <Icon name="right" size={16} color={colors.mutedForeground} weight={2} />
    </Pressable>
  );
}

/**
 * A client's request. `card` is the row inside the list's card (its 14 pt margins); `inset` is the row on the
 * contact's own page: the same margins, without the circle and the name the page already shows.
 */
export function RequestRow({ request, inset, card }: { request: ClientRequest; inset?: boolean; card?: boolean }) {
  const line = requestLine(request);
  const who = request.contact?.name ?? "Fără contact";
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${request.title}, ${requestStatusLabel(request.status)}${line ? `, ${line}` : ""}`}
      onPress={() => router.push(`/request/${request.id}`)}
      className={`min-h-[64px] flex-row items-center gap-[12px] py-[10px] active:bg-secondary ${inset || card ? "px-[14px]" : "px-[20px]"}`}
    >
      {inset ? null : <Avatar name={who} />}
      <View className="min-w-0 flex-1">
        <View className="flex-row items-baseline justify-between gap-[8px]">
          <Text className="flex-1 font-mb text-[16px] leading-[22px] text-foreground" numberOfLines={1}>
            {request.title}
          </Text>
          <Text className="font-ms text-[13px] leading-[18px] text-muted-foreground">{requestStatusLabel(request.status)}</Text>
        </View>
        <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground" numberOfLines={2}>
          {[inset ? null : request.contact?.name, line].filter(Boolean).join(", ") || "Fără criterii"}
        </Text>
      </View>
    </Pressable>
  );
}
