import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { FlatList, KeyboardAvoidingView, Platform, Pressable, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ConfirmModal } from "@/components/app/DevelopmentParts";
import { Icon } from "@/components/app/Icon";
import { SearchField } from "@/components/app/SearchField";
import { TopBar, TopBarTitle } from "@/components/app/TopBar";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { useToast, ToastLift } from "@/components/ui/Toast";
import { allocateLabel, DEVELOPMENT_ALLOCATE_NOTE, DEVELOPMENT_ALLOCATE_TITLE, DEVELOPMENT_CONFIRM, type DevelopmentCandidate, toggleCandidate } from "@/lib/developments";
import { success, tick } from "@/lib/haptics";
import { readable } from "@/lib/layout";
import { ownerActionProblem, useStore } from "@/lib/store";
import { useThemeColors } from "@/lib/theme";
import { cn } from "@/lib/utils";

/** „Atașează proprietăți existente”: pick listings of the agency, confirm, and the copies are made on the server. */
export default function DevelopmentAllocateScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const store = useStore();
  const { findDevelopmentCandidates } = store;
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const [q, setQ] = useState("");
  const [found, setFound] = useState<DevelopmentCandidate[] | null>(null);
  const [max, setMax] = useState(200);
  const [failed, setFailed] = useState<string | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [question, setQuestion] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [again, setAgain] = useState(0);
  const turn = useRef(0);
  const lock = useRef(false);

  // The search runs after a pause in typing; an older answer never replaces a newer one.
  useEffect(() => {
    const mine = ++turn.current;
    const timer = setTimeout(
      () => {
        setFailed(null);
        findDevelopmentCandidates(id, q)
          .then((answer) => {
            if (mine !== turn.current) return;
            setFound(answer.candidates);
            setMax(answer.max);
          })
          .catch((error: unknown) => {
            if (mine === turn.current) setFailed(ownerActionProblem(error, "Anunțurile nu au putut fi încărcate."));
          });
      },
      q.trim() ? 350 : 0,
    );
    return () => clearTimeout(timer);
  }, [id, q, findDevelopmentCandidates, again]);

  /** The first request only brings the site's question; the work starts after „da”, once. */
  const send = (confirm: boolean) => {
    if (lock.current || picked.length === 0) return;
    lock.current = true;
    setSending(true);
    setProblem(null);
    store
      .allocateDevelopmentUnits(id, picked, confirm)
      .then((answer) => {
        if (!answer.started) {
          setQuestion(answer.message);
          return;
        }
        success();
        toast.show({ message: answer.message });
        setQuestion(null);
        router.back();
      })
      .catch((error: unknown) => {
        setQuestion(null);
        setProblem(ownerActionProblem(error, "Alocarea nu a putut fi pornită. Încearcă din nou."));
      })
      .finally(() => {
        lock.current = false;
        setSending(false);
      });
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"} className="bg-background">
      <TopBar>
        <TopBarTitle>{DEVELOPMENT_ALLOCATE_TITLE}</TopBarTitle>
      </TopBar>
      <FlatList
        data={found ?? []}
        keyExtractor={(candidate) => candidate.id}
        keyboardShouldPersistTaps="handled"
        contentInsetAdjustmentBehavior="never"
        contentContainerStyle={[readable, { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 16, gap: 6 }]}
        ListHeaderComponent={
          <View className="gap-[8px] pb-[6px]">
            <SearchField value={q} onChangeText={setQ} placeholder="Titlu sau referință" accessibilityLabel="Caută anunțuri de alocat" />
            <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">{DEVELOPMENT_ALLOCATE_NOTE}</Text>
          </View>
        }
        ListEmptyComponent={
          failed ? (
            <View accessibilityRole="alert" className="gap-[8px] rounded-[16px] bg-card p-[14px]">
              <Text className="font-ms text-[15px] leading-[21px] text-foreground">{failed}</Text>
              <Button variant="tinted" className="min-h-[44px]" onPress={() => setAgain((n) => n + 1)}>
                Reîncearcă
              </Button>
            </View>
          ) : found === null ? (
            <View accessibilityLabel="Se încarcă anunțurile" className="gap-[6px]">
              {[0, 1, 2, 3].map((i) => (
                <View key={i} className="h-[56px] rounded-[14px] bg-card" />
              ))}
            </View>
          ) : (
            <Text className="py-[8px] font-m text-[15px] leading-[21px] text-muted-foreground">{q.trim() ? "Niciun anunț nu se potrivește." : "Toate anunțurile agenției sunt deja într-un ansamblu."}</Text>
          )
        }
        renderItem={({ item }) => {
          const on = picked.includes(item.id);
          return (
            <Pressable
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on }}
              aria-checked={on}
              accessibilityLabel={[item.title, item.reference].filter(Boolean).join(", ")}
              onPress={() => {
                tick();
                setPicked((was) => toggleCandidate(was, item.id, max));
                setProblem(null);
              }}
              className="min-h-[56px] flex-row items-center gap-[12px] rounded-[14px] bg-card px-[14px] py-[8px] active:opacity-70"
            >
              <View className={cn("h-[24px] w-[24px] items-center justify-center rounded-[7px]", on ? "bg-primary" : "border-[1.5px] border-border")}>{on ? <Icon name="check" size={15} color={colors.primaryForeground} weight={2.6} /> : null}</View>
              <View className="min-w-0 flex-1">
                <Text className="font-ms text-[15px] leading-[20px] text-foreground" numberOfLines={2}>
                  {item.title}
                </Text>
                {item.reference ? <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">{item.reference}</Text> : null}
              </View>
            </Pressable>
          );
        }}
      />
      <View className="gap-[8px] border-t border-border bg-background px-[20px] pt-[10px]" style={{ paddingBottom: insets.bottom + 12 }}>
        <ToastLift />
        {problem ? (
          <Text accessibilityRole="alert" className="font-ms text-[14px] leading-[19px] text-destructive">
            {problem}
          </Text>
        ) : null}
        <Button className="min-h-[52px]" disabled={sending || picked.length === 0} accessibilityState={{ disabled: sending || picked.length === 0 }} style={picked.length === 0 ? { opacity: 0.5 } : undefined} onPress={() => send(false)}>
          {allocateLabel(picked.length, sending && question === null)}
        </Button>
      </View>
      <ConfirmModal question={question} confirm={DEVELOPMENT_CONFIRM} busy={sending} onCancel={() => setQuestion(null)} onConfirm={() => send(true)} />
    </KeyboardAvoidingView>
  );
}
