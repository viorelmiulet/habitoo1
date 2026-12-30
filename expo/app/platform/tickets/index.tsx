import { router } from "expo-router";
import { useState } from "react";
import { Pressable, View } from "react-native";

import { CollabStatus } from "@/components/app/CollabParts";
import { PagedList } from "@/components/app/PlatformAdminParts";
import { Rise, useRise } from "@/components/app/Rise";
import { Segments } from "@/components/app/Segments";
import { TopBar, TopBarTitle } from "@/components/app/TopBar";
import { Text } from "@/components/ui/Text";
import { ticketTime } from "@/lib/admin";
import { readable } from "@/lib/layout";
import { TICKETS_TITLE } from "@/lib/platform";
import { type PlatformTicketRow, TICKET_FILTERS, type TicketFilter } from "@/lib/platform-admin";
import { resultTone } from "@/lib/results";
import { platformProblem, useStore } from "@/lib/store";
import { usePaged } from "@/lib/use-paged";
import { cn } from "@/lib/utils";

/** Tichete: the support tickets of every agency, open or resolved, the last message first. A row opens its conversation. */
export default function PlatformTicketsScreen() {
  const rise = useRise();
  const { fetchPlatformTickets } = useStore();
  const [filter, setFilter] = useState<TicketFilter>("open");
  const list = usePaged<PlatformTicketRow>(
    filter,
    (offset) => fetchPlatformTickets({ filter, offset }),
    (error) => platformProblem(error, "Tichetele nu au putut fi încărcate"),
  );
  return (
    <View className="flex-1 bg-background">
      <TopBar icon="platform-tickets" title={TICKETS_TITLE}>
        <TopBarTitle>{TICKETS_TITLE}</TopBarTitle>
      </TopBar>
      <View style={readable} className="px-[18px]">
        <Segments label="Ce tichete se văd" options={TICKET_FILTERS} value={filter} onChange={setFilter} />
      </View>
      <PagedList
        list={list}
        loadingLabel="Se încarcă tichetele"
        renderItem={({ item, index }) => (
          <Rise by={rise} index={index}>
            <TicketRowCard ticket={item} />
          </Rise>
        )}
      />
    </View>
  );
}

function TicketRowCard({ ticket }: { ticket: PlatformTicketRow }) {
  const when = ticketTime(ticket.lastMessageAt, new Date());
  // For the administrator the line worth noticing is the opposite of the agency's: a ticket still waiting for support.
  const waiting = ticket.waiting;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${ticket.subject}. ${ticket.agency}. ${ticket.status.label}. ${ticket.category}. ${when}${waiting ? ". Așteaptă răspuns" : ""}`}
      onPress={() => router.push({ pathname: "/platform/tickets/[id]", params: { id: ticket.id } })}
      className="gap-[8px] rounded-[20px] bg-card p-[16px] active:opacity-80"
    >
      <View className="flex-row items-start gap-[10px]">
        <Text className="min-w-0 flex-1 font-mb text-[16px] leading-[22px] text-foreground" numberOfLines={2}>
          {ticket.subject}
        </Text>
        <CollabStatus label={ticket.status.label} tone={resultTone(ticket.status.tone)} />
      </View>
      <Text className="font-ms text-[14px] leading-[20px] text-foreground">{ticket.agency}</Text>
      <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">
        {ticket.category} · {ticket.openedBy}
      </Text>
      <Text className={cn("font-m dark:font-ms text-[13px] leading-[18px]", waiting ? "font-mb text-brass-text" : "text-muted-foreground")}>{waiting ? `Așteaptă răspuns · ${when}` : ticket.staffReplied ? `Răspuns suport · ${when}` : when}</Text>
    </Pressable>
  );
}
