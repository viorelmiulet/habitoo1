import { router } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Platform, Pressable, View } from "react-native";

import { Avatar } from "@/components/app/Avatar";
import { IconButton } from "@/components/app/IconButton";
import { LoadError } from "@/components/app/LoadError";
import { MatchesPanel } from "@/components/app/MatchesPanel";
import { SkeletonRows } from "@/components/app/Skeleton";
import { EmptyState, SegmentedControl } from "@/components/native";
import { Input } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";
import { type ClientRequest, type Contact, contactTypeLabel, requestLine, requestStatusLabel } from "@/lib/clients";
import { readable } from "@/lib/layout";
import { useTabPadding } from "@/lib/screen";
import { useStore } from "@/lib/store";
import { useThemeColors } from "@/lib/theme";

type View_ = "contacts" | "requests" | "matches";

const VIEWS: { label: string; value: View_ }[] = [
  { label: "Contacte", value: "contacts" },
  { label: "Cereri", value: "requests" },
  { label: "Potriviri", value: "matches" },
];

type Row = { kind: "contact"; key: string; contact: Contact } | { kind: "request"; key: string; request: ClientRequest };

export default function ClientsScreen() {
  const store = useStore();
  const pad = useTabPadding();
  const colors = useThemeColors();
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
          <View className="px-margin">
            <Text variant="title" accessibilityRole="header">
              Clienți
            </Text>
            <View className="mt-item">
              <SegmentedControl options={VIEWS} value={view} onChange={setView} />
            </View>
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
          <View className="pb-stack">
            <View className="px-margin">
              <View className="flex-row items-end justify-between">
                <Text variant="title" accessibilityRole="header" className="flex-1">
                  Clienți
                </Text>
                {ready ? <IconButton icon="plus" label={view === "contacts" ? "Contact nou" : "Cerere nouă"} tint={colors.foreground} onPress={add} /> : null}
              </View>
              {ready ? (
                <View className="mt-item gap-item">
                  <SegmentedControl options={VIEWS} value={view} onChange={setView} />
                  {view === "contacts" ? (
                    <Input
                      value={query}
                      onChangeText={setQuery}
                      placeholder="Caută după nume, telefon sau email"
                      accessibilityLabel="Caută contacte"
                      autoCorrect={false}
                      returnKeyType="search"
                      clearButtonMode="while-editing"
                    />
                  ) : null}
                </View>
              ) : null}
            </View>
            {store.clientsState === "loading" || store.clientsState === "idle" ? <SkeletonRows className="mt-inset" count={6} /> : null}
            {store.clientsState === "error" || store.clientsState === "unavailable" ? (
              <LoadError message={store.clientsProblem ?? "Clienții nu au putut fi încărcați."} onRetry={store.clientsState === "error" ? loadClients : undefined} />
            ) : null}
          </View>
        }
        ItemSeparatorComponent={Separator}
        ListEmptyComponent={
          !ready ? undefined : view === "requests" ? (
            <EmptyState title="Nicio cerere încă" description="Cererile clienților tăi din Habitoo apar aici." action={{ label: "Adaugă o cerere", onPress: add }} />
          ) : store.contactsLoading ? (
            <SkeletonRows count={6} />
          ) : contactQuery.trim() ? (
            <EmptyState title="Nimic găsit" description="Încearcă alt nume sau alt număr de telefon." />
          ) : (
            <EmptyState title="Niciun contact încă" description="Contactele agenției din Habitoo apar aici." action={{ label: "Adaugă un contact", onPress: add }} />
          )
        }
        ListFooterComponent={ready && more ? <ActivityIndicator className="my-inset" /> : undefined}
        renderItem={({ item }) => (item.kind === "contact" ? <ContactRow contact={item.contact} /> : <RequestRow request={item.request} />)}
      />
    </KeyboardAvoidingView>
  );
}

function Separator() {
  return <View className="ml-[76px] mr-margin h-hairline bg-border" />;
}

function ContactRow({ contact }: { contact: Contact }) {
  const type = contact.type === "__unknown__" ? "" : contactTypeLabel(contact.type);
  const detail = [type, contact.phone ?? contact.email ?? contact.company].filter(Boolean).join(", ");
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${contact.name}${detail ? `, ${detail}` : ""}`}
      onPress={() => router.push(`/contact/${contact.id}`)}
      className="min-h-[68px] flex-row items-center gap-item px-margin py-item active:bg-secondary"
    >
      <Avatar name={contact.name} />
      <View className="flex-1">
        <Text className="font-mb text-[17px] leading-[22px]" numberOfLines={1}>
          {contact.name}
        </Text>
        {detail ? (
          <Text variant="caption" className="text-[15px] leading-[20px]" numberOfLines={1}>
            {detail}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}

export function RequestRow({ request, inset }: { request: ClientRequest; inset?: boolean }) {
  const line = requestLine(request);
  const who = request.contact?.name ?? "Fără contact";
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${request.title}, ${requestStatusLabel(request.status)}${line ? `, ${line}` : ""}`}
      onPress={() => router.push(`/request/${request.id}`)}
      className={`min-h-[68px] flex-row items-center gap-item py-item active:bg-secondary ${inset ? "px-inset" : "px-margin"}`}
    >
      {inset ? null : <Avatar name={who} />}
      <View className="flex-1">
        <View className="flex-row items-baseline justify-between gap-stack">
          <Text className="flex-1 font-mb text-[17px] leading-[22px]" numberOfLines={1}>
            {request.title}
          </Text>
          <Text variant="caption">{requestStatusLabel(request.status)}</Text>
        </View>
        <Text variant="caption" className="text-[15px] leading-[20px]" numberOfLines={2}>
          {[inset ? null : request.contact?.name, line].filter(Boolean).join(", ") || "Fără criterii"}
        </Text>
      </View>
    </Pressable>
  );
}
