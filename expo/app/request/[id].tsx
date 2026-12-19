import { router, Stack, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Avatar } from "@/components/app/Avatar";
import { Choices, Fact } from "@/components/app/Choices";
import { LoadError } from "@/components/app/LoadError";
import { SectionTitle } from "@/components/app/SectionTitle";
import { SkeletonRows } from "@/components/app/Skeleton";
import { EmptyState, HeaderActions } from "@/components/native";
import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import {
  budgetLabel,
  propertyTypeLabel,
  REQUEST_STATUSES,
  requestKindLabel,
  requestPriorityLabel,
  type RequestStatus,
  requestStatusLabel,
  roomsRange,
} from "@/lib/clients";
import { readable } from "@/lib/layout";
import { problemText, useStore } from "@/lib/store";
import { space } from "@/lib/theme";

export default function RequestScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const store = useStore();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const [failed, setFailed] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [pending, setPending] = useState<RequestStatus | null>(null);
  const request = store.requestDetail(id);
  const { loadRequest } = store;

  const load = useCallback(() => {
    setFailed(null);
    loadRequest(id)
      .catch((error: unknown) => setFailed(problemText(error, "Cererea nu a putut fi încărcată.")))
      .finally(() => setLoaded(true));
  }, [id, loadRequest]);

  useEffect(load, [load]);

  if (!request) {
    return (
      <View className="flex-1 bg-background">
        <Stack.Screen options={{ title: "" }} />
        {!loaded ? (
          <SkeletonRows className="mt-group" count={4} />
        ) : failed ? (
          <LoadError message={failed} onRetry={load} />
        ) : (
          <EmptyState title="Cererea nu mai este aici" action={{ label: "Înapoi", onPress: () => router.back() }} />
        )}
      </View>
    );
  }

  const known = REQUEST_STATUSES.find((s) => s.value === request.status)?.value ?? null;
  const shown = pending ?? known;

  const changeStatus = (status: RequestStatus, undoTo?: RequestStatus | null) => {
    setPending(status);
    store
      .saveRequest(request.id, { status })
      .then(() => {
        if (undoTo === undefined) return;
        toast.show({ message: "Stare schimbată", action: undoTo ? { label: "Anulează", onPress: () => changeStatus(undoTo) } : undefined });
      })
      .catch((error: unknown) => toast.show({ message: problemText(error, "Starea nu a putut fi schimbată") }))
      .finally(() => setPending(null));
  };

  const budget = budgetLabel(request.budgetMin, request.budgetMax, request.currency);
  const rooms = roomsRange(request.roomsMin, request.roomsMax);
  const wishes = [request.furnished ? "mobilat" : null, request.wantsParking ? "parcare" : null, request.wantsBalcony ? "balcon" : null, ...request.features].filter(Boolean).join(", ");
  const facts: [string, string][] = [
    ["Tip", [requestKindLabel(request.kind), propertyTypeLabel(request.propertyType)?.toLowerCase()].filter(Boolean).join(", ")],
    ...(rooms ? [["Camere", rooms] as [string, string]] : []),
    ...(request.surfaceMin !== null ? [["Suprafață", `cel puțin ${request.surfaceMin} mp`] as [string, string]] : []),
    ...(request.areas.length > 0 ? [["Zone", request.areas.join(", ")] as [string, string]] : []),
    ...(request.cities.length > 0 ? [["Localități", request.cities.join(", ")] as [string, string]] : []),
    ...(request.floorPreference ? [["Etaj", request.floorPreference] as [string, string]] : []),
    ...(wishes ? [["Dorințe", wishes] as [string, string]] : []),
    ...(request.term ? [["Termen", request.term] as [string, string]] : []),
    ["Prioritate", requestPriorityLabel(request.priority)],
  ];

  return (
    <ScrollView
      className="flex-1 bg-background"
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={[readable, { paddingHorizontal: space.margin, paddingTop: space.stack, paddingBottom: insets.bottom + space.group }]}
    >
      <Stack.Screen options={{ title: "" }} />
      <HeaderActions actions={[{ label: "Editează", icon: "pencil", android: "edit", onPress: () => router.push({ pathname: "/request-form", params: { id: request.id } }) }]} />
      <Text className="font-mx text-[28px] leading-[34px] tracking-tight">{budget ?? request.title}</Text>
      {budget ? (
        <Text variant="caption" className="mt-inline text-[15px] leading-[20px]">
          {request.title}
        </Text>
      ) : null}

      {request.contact ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Deschide contactul ${request.contact.name}`}
          onPress={() => router.push(`/contact/${request.contact?.id}`)}
          className="mt-margin min-h-[64px] flex-row items-center gap-item rounded-card bg-card p-item active:bg-secondary"
        >
          <Avatar name={request.contact.name} />
          <View className="flex-1">
            <Text className="font-mb">{request.contact.name}</Text>
            {request.contact.phone ? (
              <Text variant="caption" className="text-[15px] leading-[20px]">
                {request.contact.phone}
              </Text>
            ) : null}
          </View>
        </Pressable>
      ) : null}

      <SectionTitle className="mt-group">Stare</SectionTitle>
      <Choices label="Stare" options={REQUEST_STATUSES} value={shown} onChange={(status) => changeStatus(status, known)} />
      {known ? null : (
        <Text variant="caption" className="mt-stack text-[15px] leading-[20px]">
          Acum: {requestStatusLabel(request.status)}
        </Text>
      )}

      <SectionTitle className="mt-group">Ce caută</SectionTitle>
      <View className="overflow-hidden rounded-card bg-card">
        {facts.map(([label, value], i) => (
          <Fact key={label} first={i === 0} label={label} value={value} />
        ))}
      </View>

      {request.notes ? (
        <>
          <SectionTitle className="mt-group">Notițe</SectionTitle>
          <Text>{request.notes}</Text>
        </>
      ) : null}
    </ScrollView>
  );
}
