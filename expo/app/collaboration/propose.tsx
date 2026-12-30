import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { FlatList, KeyboardAvoidingView, Platform, Pressable, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Icon } from "@/components/app/Icon";
import { SearchField } from "@/components/app/SearchField";
import { SectionName } from "@/components/app/OwnerListingParts";
import { TopBar, TopBarTitle } from "@/components/app/TopBar";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";
import { useToast, ToastLift } from "@/components/ui/Toast";
import { type CollabClient, COLLAB_CLIENT_NOTE, COLLAB_PROPOSAL_MESSAGE_MAX, collabCommission, proposeProblem } from "@/lib/collaboration";
import { success } from "@/lib/haptics";
import { readable } from "@/lib/layout";
import { ownerActionProblem, useStore } from "@/lib/store";
import { useChrome, useThemeColors } from "@/lib/theme";
import { cn } from "@/lib/utils";

/** „Propune unui client”: one of the agent's contacts or open leads, an optional message, then the proposal's own page. */
export default function CollaborationProposeScreen() {
  const params = useLocalSearchParams<{ offerId: string; title?: string; agency?: string; commission?: string }>();
  const store = useStore();
  const toast = useToast();
  const insets = useSafeAreaInsets();
  const colors = useThemeColors();
  const chrome = useChrome();
  const { findCollabClients } = store;
  const [q, setQ] = useState("");
  const [clients, setClients] = useState<CollabClient[] | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [picked, setPicked] = useState<CollabClient | null>(null);
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const lock = useRef(false);
  const turn = useRef(0);
  const [again, setAgain] = useState(0);

  // The search runs after a pause in typing; an older answer never replaces a newer one.
  useEffect(() => {
    const mine = ++turn.current;
    const timer = setTimeout(
      () => {
        setFailed(null);
        findCollabClients(q)
          .then((found) => {
            if (mine === turn.current) setClients(found);
          })
          .catch((error: unknown) => {
            if (mine === turn.current) setFailed(ownerActionProblem(error, "Clienții nu au putut fi încărcați."));
          });
      },
      q.trim() ? 350 : 0,
    );
    return () => clearTimeout(timer);
  }, [q, findCollabClients, again]);

  const commission = collabCommission(params.commission ? Number(params.commission) : null);
  const blocked = proposeProblem(picked, sending);

  const send = () => {
    if (!picked || lock.current) return;
    lock.current = true;
    setSending(true);
    setProblem(null);
    store
      .proposeCollabClient(params.offerId, picked, message)
      .then((proposalId) => {
        success();
        toast.show({ message: "Propunerea a fost trimisă agenției care deține anunțul." });
        router.replace({ pathname: "/collaboration/proposal/[id]", params: { id: proposalId } });
      })
      .catch((error: unknown) => {
        lock.current = false;
        setSending(false);
        setProblem(ownerActionProblem(error, "Propunerea nu a putut fi trimisă. Încearcă din nou."));
      });
  };

  const header = (
    <View className="gap-[14px] pb-[10px]">
      <View className="gap-[2px] rounded-[16px] bg-card p-[14px]">
        <Text className="font-mb text-[15px] leading-[21px] text-foreground" numberOfLines={2}>
          {params.title ?? "Ofertă de colaborare"}
        </Text>
        <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">{[params.agency, commission].filter(Boolean).join(" · ")}</Text>
      </View>
      <View className="gap-[8px]">
        <SectionName>Clientul tău</SectionName>
        <SearchField value={q} onChangeText={setQ} placeholder="Caută un contact sau un lead" accessibilityLabel="Caută un contact sau un lead" />
        <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">{COLLAB_CLIENT_NOTE}</Text>
      </View>
    </View>
  );

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"} className="bg-background">
      <TopBar>
        <TopBarTitle>Propune unui client</TopBarTitle>
      </TopBar>
      <FlatList
        data={clients ?? []}
        keyExtractor={(client) => `${client.kind}:${client.id}`}
        keyboardShouldPersistTaps="handled"
        contentInsetAdjustmentBehavior="never"
        contentContainerStyle={[readable, { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 16, gap: 6 }]}
        ListHeaderComponent={header}
        ListEmptyComponent={
          failed ? (
            <View accessibilityRole="alert" className="gap-[8px] rounded-[16px] bg-card p-[14px]">
              <Text className="font-ms text-[15px] leading-[21px] text-foreground">{failed}</Text>
              <Button variant="tinted" className="min-h-[44px]" onPress={() => setAgain((n) => n + 1)}>
                Reîncearcă
              </Button>
            </View>
          ) : clients === null ? (
            <View accessibilityLabel="Se încarcă clienții" className="gap-[6px]">
              {[0, 1, 2].map((i) => (
                <View key={i} className="h-[52px] rounded-[14px] bg-card" />
              ))}
            </View>
          ) : (
            <Text className="py-[8px] font-m text-[15px] leading-[21px] text-muted-foreground">{q.trim() ? "Niciun contact sau lead nu se potrivește." : "Nu ai încă niciun contact sau lead deschis de propus."}</Text>
          )
        }
        renderItem={({ item }) => {
          const on = picked?.kind === item.kind && picked.id === item.id;
          const kind = item.kind === "lead" ? "Lead" : "Contact";
          return (
            <Pressable
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              aria-checked={on}
              accessibilityLabel={`${kind}, ${item.label}`}
              onPress={() => setPicked(item)}
              className="min-h-[52px] flex-row items-center gap-[12px] rounded-[14px] bg-card px-[14px] py-[8px] active:opacity-70"
            >
              <View className={cn("h-[24px] w-[24px] items-center justify-center rounded-full", on ? "bg-primary" : "border-[1.5px] border-border")}>
                {on ? <Icon name="check" size={15} color={colors.primaryForeground} weight={2.6} /> : null}
              </View>
              <Text className="flex-1 font-ms text-[15px] leading-[20px] text-foreground" numberOfLines={2}>
                {item.label}
              </Text>
              <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">{kind}</Text>
            </Pressable>
          );
        }}
      />
      <View className="gap-[8px] border-t border-border bg-background px-[20px] pt-[10px]" style={{ paddingBottom: insets.bottom + 12 }}>
        <ToastLift />
        <Input
          value={message}
          onChangeText={setMessage}
          multiline
          maxLength={COLLAB_PROPOSAL_MESSAGE_MAX}
          placeholder="Mesaj (opțional): ex. clientul poate vizita în weekend"
          placeholderTextColor={chrome.placeholder}
          accessibilityLabel="Mesaj pentru agenția care deține anunțul, opțional"
          className="max-h-[96px] min-h-[48px] bg-card text-[15px] leading-[21px]"
        />
        {problem ? (
          <Text accessibilityRole="alert" className="font-ms text-[14px] leading-[19px] text-destructive">
            {problem}
          </Text>
        ) : null}
        <Button className="min-h-[52px]" disabled={blocked !== null} accessibilityState={{ disabled: blocked !== null }} style={blocked ? { opacity: 0.5 } : undefined} onPress={send}>
          {sending ? "Se trimite…" : picked ? "Trimite propunerea" : "Alege un client"}
        </Button>
      </View>
    </KeyboardAvoidingView>
  );
}
