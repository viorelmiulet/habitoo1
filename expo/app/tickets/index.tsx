import { router, useFocusEffect } from "expo-router";
import { Rise, useRise } from "@/components/app/Rise";
import { useCallback, useRef, useState } from "react";
import { FlatList, RefreshControl, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AdminSkeleton, TicketCard } from "@/components/app/AdminParts";
import { Empty } from "@/components/app/Empty";
import { OwnerProblemView } from "@/components/app/OwnerProblemView";
import { TopBar, TopBarTitle } from "@/components/app/TopBar";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { useToast, ToastLift } from "@/components/ui/Toast";
import { TICKET_NEW, type Tickets, TICKETS_TITLE } from "@/lib/admin";
import { readable } from "@/lib/layout";
import type { OwnerProblem } from "@/lib/owner-listings";
import { adminActionProblem, adminLoadProblem, useStore } from "@/lib/store";
import { useThemeColors } from "@/lib/theme";
import { useHabiRoom } from "@/lib/habi-bubble-store";

/** Tichetele mele: the conversations with Habitoo support the agent may see on the site, newest first. */
export default function TicketsScreen() {
  // The last row can be scrolled above Habi's bubble.
  const habiRoom = useHabiRoom();
  const rise = useRise();
  const { fetchTickets } = useStore();
  const insets = useSafeAreaInsets();
  const colors = useThemeColors();
  const toast = useToast();
  const [tickets, setTickets] = useState<Tickets | null>(null);
  const [problem, setProblem] = useState<OwnerProblem | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const turn = useRef(0);

  const load = useCallback(
    (mode: "first" | "refresh" | "quiet") => {
      const mine = ++turn.current;
      if (mode === "first") setProblem(null);
      else if (mode === "refresh") setRefreshing(true);
      fetchTickets()
        .then((answer) => {
          if (mine !== turn.current) return;
          setTickets(answer);
          setProblem(null);
        })
        .catch((error: unknown) => {
          if (mine !== turn.current) return;
          if (mode === "refresh") toast.error(adminActionProblem(error, "Tichetele nu au putut fi reîmprospătate."));
          else if (mode === "first") setProblem(adminLoadProblem(error, "tickets"));
        })
        .finally(() => {
          if (mine === turn.current) setRefreshing(false);
        });
    },
    [fetchTickets, toast],
  );
  const seen = useRef(false);
  useFocusEffect(
    useCallback(() => {
      load(seen.current ? "quiet" : "first");
      seen.current = true;
    }, [load]),
  );

  const add = () => router.push("/tickets/new");
  const some = (tickets?.tickets.length ?? 0) > 0;

  return (
    <View className="flex-1 bg-background">
      <TopBar icon="tickets" title={TICKETS_TITLE}>
        <TopBarTitle>{TICKETS_TITLE}</TopBarTitle>
      </TopBar>
      {problem ? (
        <OwnerProblemView problem={problem} onRetry={() => load("first")} />
      ) : (
        <>
          <FlatList
            data={tickets?.tickets ?? []}
            keyExtractor={(ticket) => ticket.id}
            contentInsetAdjustmentBehavior="never"
            contentContainerStyle={[readable, { flexGrow: 1, paddingHorizontal: 20, paddingTop: 12, paddingBottom: (some ? 24 : insets.bottom + 24) + habiRoom }]}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load("refresh")} tintColor={colors.mutedForeground} />}
            ListHeaderComponent={tickets && some ? <Text className="pb-[14px] font-m text-[14px] leading-[20px] text-muted-foreground">{tickets.description}</Text> : undefined}
            ListEmptyComponent={!tickets ? <AdminSkeleton label="Se încarcă tichetele" /> : <Empty title={tickets.empty.title} description={tickets.empty.description} action={{ label: TICKET_NEW, onPress: add }} />}
            ItemSeparatorComponent={Gap}
            renderItem={({ item, index }) => (
            <Rise by={rise} index={index}>
              <TicketCard ticket={item} onPress={() => router.push({ pathname: "/tickets/[id]", params: { id: item.id } })} />
            </Rise>
          )}
          />
          {some ? (
            <View className="border-t border-border bg-background px-[20px] pt-[10px]" style={{ paddingBottom: insets.bottom + 12 }}>
              <ToastLift />
              <Button className="min-h-[52px]" onPress={add}>
                {TICKET_NEW}
              </Button>
            </View>
          ) : null}
        </>
      )}
    </View>
  );
}

function Gap() {
  return <View className="h-[12px]" />;
}
