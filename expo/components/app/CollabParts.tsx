import { ToastLift } from "@/components/ui/Toast";
import { useMemo, useState } from "react";
import { FlatList, Pressable, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Icon } from "@/components/app/Icon";
import { Photo } from "@/components/app/Photo";
import { SearchField } from "@/components/app/SearchField";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { collabCommission, collabFacts, type CollabOffer, collabPrice, type CollabProposal, collabProposalsSent, collabTime, collabTone, proposalAgency, proposalClient, proposalMessages } from "@/lib/collaboration";
import { readable } from "@/lib/layout";
import { useThemeColors } from "@/lib/theme";
import { cn } from "@/lib/utils";

// The pieces the Colaborare screens share: the status pill, an offer's card, a proposal's row and the search-and-pick list.

/** A proposal's status, in the colour the CRM names for it. */
export function CollabStatus({ label, tone }: { label: string; tone: string }) {
  const colors = collabTone(tone);
  return (
    <View className={cn("self-start rounded-full px-[10px] py-[3px]", colors.bg)}>
      <Text className={cn("font-mb text-[12px] leading-[16px]", colors.text)}>{label}</Text>
    </View>
  );
}

/** The commission the owning agency offers, in the brass of the site's badge. */
export function CommissionBadge({ percent }: { percent: number | null }) {
  const label = collabCommission(percent);
  if (!label) return null;
  return (
    <View className="self-start rounded-full bg-[#f5ecd9] px-[10px] py-[3px] dark:bg-[#463b25]">
      <Text className="font-mb text-[12px] leading-[16px] text-[#7a5a12] dark:text-[#e3c888]">{label}</Text>
    </View>
  );
}

/** One partner offer, as a row: the photo, then price, title, facts, place, and the agency with its commission. */
export function OfferCard({ offer, onPress }: { offer: CollabOffer; onPress: () => void }) {
  const price = collabPrice(offer.price, offer.currency);
  const facts = collabFacts(offer);
  const sent = collabProposalsSent(offer.myProposals);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[offer.title, price, offer.transactionLabel, facts, offer.place, offer.agencyName, collabCommission(offer.commissionPercent), offer.imported ? "importat" : null, sent].filter(Boolean).join(", ")}
      onPress={onPress}
      className="flex-row gap-[12px] rounded-[18px] bg-card p-[10px] active:opacity-80"
    >
      <Photo url={offer.photoUrl} flat label={offer.photoUrl ? "Fotografia ofertei" : "Ofertă fără fotografii"} style={{ width: 104, height: 104, borderRadius: 12 }} />
      <View className="min-w-0 flex-1 gap-[2px]">
        <View className="flex-row items-baseline gap-[6px]">
          <Text className="flex-1 font-mx text-[17px] leading-[23px] text-foreground" numberOfLines={1}>
            {price}
          </Text>
          {offer.transactionLabel ? <Text className="font-ms text-[12px] leading-[16px] text-muted-foreground">{offer.transactionLabel}</Text> : null}
        </View>
        <Text className="font-ms text-[14px] leading-[19px] text-foreground" numberOfLines={2}>
          {offer.title}
        </Text>
        <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground" numberOfLines={1}>
          {facts}
        </Text>
        <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground" numberOfLines={1}>
          {offer.place}
        </Text>
        <Text className="font-ms text-[12px] leading-[16px] text-muted-foreground" numberOfLines={1}>
          {offer.agencyName}
        </Text>
        <View className="mt-[4px] flex-row flex-wrap items-center gap-[6px]">
          <CommissionBadge percent={offer.commissionPercent} />
          {offer.imported ? <CollabStatus label="Importat" tone="success" /> : null}
          {sent ? <Text className="font-ms text-[12px] leading-[16px] text-muted-foreground">{sent}</Text> : null}
        </View>
      </View>
    </Pressable>
  );
}

/** One proposal in „Trimise” or „Primite”: the listing, the client, the other agency, its status and how much was said. */
export function ProposalRow({ proposal, now, onPress }: { proposal: CollabProposal; now: Date; onPress: () => void }) {
  const agency = proposalAgency(proposal);
  const client = proposalClient(proposal);
  const messages = proposalMessages(proposal.messageCount);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[proposal.propertyTitle, client, agency, proposal.statusLabel, messages, collabTime(proposal.updatedAt, now)].join(", ")}
      onPress={onPress}
      className="flex-row gap-[12px] rounded-[18px] bg-card p-[10px] active:opacity-80"
    >
      <Photo url={proposal.photoUrl} flat label={proposal.photoUrl ? "Fotografia anunțului" : "Anunț fără fotografie"} style={{ width: 64, height: 64, borderRadius: 12 }} />
      <View className="min-w-0 flex-1 gap-[2px]">
        <Text className="font-mb text-[15px] leading-[20px] text-foreground" numberOfLines={2}>
          {proposal.propertyTitle}
        </Text>
        <Text className="font-ms text-[14px] leading-[19px] text-foreground" numberOfLines={1}>
          {client}
        </Text>
        <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground" numberOfLines={1}>
          {agency}
        </Text>
        <View className="mt-[4px] flex-row flex-wrap items-center gap-[6px]">
          <CollabStatus label={proposal.statusLabel} tone={proposal.statusTone} />
          <CommissionBadge percent={proposal.commissionPercent} />
        </View>
        <Text className="mt-[2px] font-ms text-[12px] leading-[16px] text-muted-foreground" numberOfLines={1}>
          {messages} · {collabTime(proposal.updatedAt, now)}
        </Text>
      </View>
    </Pressable>
  );
}

/** A long list of choices, searched as you type: the rows that match, each ticked or not, and „Gata” in thumb reach. */
export function PickList<T extends { value: string; label: string; note?: string }>({
  options,
  search,
  isOn,
  onToggle,
  onDone,
  placeholder,
  empty,
}: {
  options: readonly T[];
  /** The options that match what was typed. */
  search: (q: string) => T[];
  isOn: (option: T) => boolean;
  onToggle: (option: T) => void;
  onDone: () => void;
  placeholder: string;
  empty: string;
}) {
  const insets = useSafeAreaInsets();
  const colors = useThemeColors();
  const [q, setQ] = useState("");
  // `options` is what the search runs over: a new list searches again.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const found = useMemo(() => search(q), [q, options]);
  return (
    <View className="flex-1">
      <View className="px-[20px] pb-[10px] pt-[12px]">
        <SearchField value={q} onChangeText={setQ} placeholder={placeholder} accessibilityLabel={placeholder} />
      </View>
      <FlatList
        data={found}
        keyExtractor={(option) => option.value}
        keyboardShouldPersistTaps="handled"
        contentInsetAdjustmentBehavior="never"
        contentContainerStyle={[readable, { paddingHorizontal: 20, paddingBottom: 16, gap: 6 }]}
        ListEmptyComponent={<Text className="py-[16px] font-m text-[15px] leading-[21px] text-muted-foreground">{empty}</Text>}
        renderItem={({ item }) => {
          const on = isOn(item);
          return (
            <Pressable
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on }}
              aria-checked={on}
              accessibilityLabel={item.note ? `${item.label}, ${item.note}` : item.label}
              onPress={() => onToggle(item)}
              className="min-h-[52px] flex-row items-center gap-[12px] rounded-[14px] bg-card px-[14px] py-[8px] active:opacity-70"
            >
              <View className={cn("h-[24px] w-[24px] items-center justify-center rounded-full", on ? "bg-primary" : "border-[1.5px] border-border")}>
                {on ? <Icon name="check" size={15} color={colors.primaryForeground} weight={2.6} /> : null}
              </View>
              <Text className="flex-1 font-ms text-[15px] leading-[20px] text-foreground">{item.label}</Text>
              {item.note ? <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">{item.note}</Text> : null}
            </Pressable>
          );
        }}
      />
      <View className="border-t border-border bg-background px-[20px] pt-[12px]" style={{ paddingBottom: insets.bottom + 12 }}>
        <ToastLift />
        <Button className="min-h-[52px]" onPress={onDone}>
          Gata
        </Button>
      </View>
    </View>
  );
}
