import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FlatList, KeyboardAvoidingView, Linking, Modal, Platform, Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AdminCard } from "@/components/app/AdminParts";
import { Icon } from "@/components/app/Icon";
import { OwnerProblemView } from "@/components/app/OwnerProblemView";
import { AskSheet, Chips } from "@/components/app/PlatformControlParts";
import { PlatformNote, PlatformStatus, RequestsSkeleton } from "@/components/app/PlatformParts";
import { SearchField } from "@/components/app/SearchField";
import { TopBar, TopBarTitle } from "@/components/app/TopBar";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import { readable } from "@/lib/layout";
import type { OwnerProblem } from "@/lib/owner-listings";
import { PLATFORM_LINK_FAILED } from "@/lib/platform";
import { DELETION_POLL_MS, DELETION_TITLE, type DeletionChoice, type DeletionJob, type DeletionPlan, deletionAsk, deletionPolls, deletionReady, deletionRequest, destinationsFound } from "@/lib/platform-control";
import { platformProblem, problemText, useStore } from "@/lib/store";
import { useThemeColors } from "@/lib/theme";
import { cn } from "@/lib/utils";

type Destination = { id: string; name: string; note: string | null; agency: string };
type PickRow = { key: string; agency: string } | ({ key: string } & Destination);

/**
 * Deleting a user or an agency for good, as the site's window: what would go with it, whether its listings and leads
 * are moved to someone or deleted too, then one question with the name written. Nothing starts before that answer; the
 * work then runs on the server and this screen only reads how far it got.
 */
export default function DeletionScreen() {
  const params = useLocalSearchParams<{ kind: string; id: string }>();
  const kind = params.kind === "organization" ? "organization" : "user";
  const id = params.id;
  const { fetchPlatformDeletion, startPlatformDeletion, fetchPlatformDeletionJob } = useStore();
  const insets = useSafeAreaInsets();
  const colors = useThemeColors();
  const toast = useToast();
  const [plan, setPlan] = useState<DeletionPlan | null>(null);
  const [problem, setProblem] = useState<OwnerProblem | null>(null);
  const [choice, setChoice] = useState<DeletionChoice>(null);
  const [destination, setDestination] = useState<Destination | null>(null);
  const [picking, setPicking] = useState(false);
  const [search, setSearch] = useState("");
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [jobId, setJobId] = useState<string | null>(null);
  const [job, setJob] = useState<DeletionJob | null>(null);
  const [jobFailed, setJobFailed] = useState(false);
  const sending = useRef(false);

  const load = useCallback(() => {
    setProblem(null);
    fetchPlatformDeletion(kind, id)
      .then(setPlan)
      .catch((error: unknown) => setProblem(platformProblem(error, "Datele nu au putut fi verificate", kind === "user" ? "Contul nu mai există" : "Agenția nu mai există")));
  }, [fetchPlatformDeletion, kind, id]);
  useEffect(load, [load]);

  // A started deletion is read again every two seconds until it ends; a failed read keeps the last answer and tries again.
  useEffect(() => {
    if (!jobId || !deletionPolls(job)) return;
    let live = true;
    const timer = setTimeout(
      () =>
        fetchPlatformDeletionJob(jobId)
          .then((answer) => {
            if (!live) return;
            setJob(answer);
            setJobFailed(false);
          })
          .catch(() => (live ? setJobFailed(true) : undefined)),
      job === null ? 0 : DELETION_POLL_MS,
    );
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [jobId, job, jobFailed, fetchPlatformDeletionJob]);

  const start = () => {
    // One start only: a second tap while the first is on its way sends nothing.
    if (!plan || sending.current || !deletionReady(plan, choice, destination?.id ?? null)) return;
    sending.current = true;
    setBusy(true);
    startPlatformDeletion(deletionRequest(plan, choice, destination?.id ?? null))
      .then((answer) => {
        setAsking(false);
        setJobId(answer.jobId);
        toast.show({ message: answer.message });
      })
      .catch((error: unknown) => toast.error(problemText(error, "Ștergerea nu a putut fi pornită. Încearcă din nou.")))
      .finally(() => {
        sending.current = false;
        setBusy(false);
      });
  };

  const rows = useMemo<PickRow[]>(
    () => destinationsFound(plan?.destinations ?? [], search).flatMap((group) => [{ key: `g-${group.agency}`, agency: group.agency }, ...group.users.map((user) => ({ key: user.id, ...user, agency: group.agency }))]),
    [plan, search],
  );
  const ready = plan ? deletionReady(plan, choice, destination?.id ?? null) : false;

  return (
    <View className="flex-1 bg-background">
      <TopBar>
        <TopBarTitle>{DELETION_TITLE}</TopBarTitle>
      </TopBar>
      {problem ? (
        <OwnerProblemView problem={problem} onRetry={load} />
      ) : !plan ? (
        <View className="px-[18px] pt-[12px]">
          <RequestsSkeleton label="Se verifică datele asignate" />
        </View>
      ) : jobId ? (
        <ScrollView contentInsetAdjustmentBehavior="never" contentContainerStyle={[readable, { paddingHorizontal: 18, paddingTop: 12, paddingBottom: insets.bottom + 24, gap: 12 }]}>
          {job ? (
            <>
              <View accessibilityLiveRegion="polite" className="gap-[10px] rounded-[20px] bg-card p-[16px]">
                <Text accessibilityRole="header" className="font-mx tracking-[-0.5px] text-[20px] leading-[26px] text-foreground">
                  {job.title}
                </Text>
                <View className="flex-row">
                  <PlatformStatus label={job.state.label} tone={job.state.tone} />
                </View>
                <View accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: job.progress }} className="h-[8px] overflow-hidden rounded-full bg-muted">
                  <View className="h-[8px] rounded-full bg-primary" style={{ width: `${job.progress}%` }} />
                </View>
                <Text className="font-ms text-[15px] leading-[21px] text-foreground">{job.line}</Text>
                <Text className="font-m text-[14px] leading-[20px] text-muted-foreground">{job.note}</Text>
              </View>
              {jobFailed ? <PlatformNote tone="warning">Starea nu a putut fi citită acum. Se încearcă din nou.</PlatformNote> : null}
              {job.done ? <PlatformNote>{job.done}</PlatformNote> : null}
              {job.errors.map((error) => (
                <PlatformNote key={error} tone="warning">
                  {error}
                </PlatformNote>
              ))}
              {job.manual.length > 0 ? (
                <AdminCard title={job.manualTitle}>
                  <View className="gap-[8px]">
                    {job.manual.map((row) => (
                      <View key={row.label} className="gap-[6px]">
                        <Text className="font-ms text-[15px] leading-[21px] text-foreground">{row.label}</Text>
                        {row.url ? (
                          <Button variant="tinted" className="min-h-[48px]" accessibilityLabel={`Deschide anunțul ${row.label}, în browser`} onPress={() => Linking.openURL(row.url ?? "").catch(() => toast.error(PLATFORM_LINK_FAILED))}>
                            Deschide anunțul
                          </Button>
                        ) : null}
                      </View>
                    ))}
                  </View>
                </AdminCard>
              ) : null}
              {plan.lastMember && job.done ? <PlatformNote>{plan.lastMember}</PlatformNote> : null}
            </>
          ) : jobFailed ? (
            <PlatformNote tone="warning">Starea ștergerii nu a putut fi citită acum. Se încearcă din nou.</PlatformNote>
          ) : (
            <RequestsSkeleton label="Se citește starea ștergerii" />
          )}
          <Button variant="tinted" className="min-h-[48px]" onPress={() => router.back()}>
            Închide
          </Button>
        </ScrollView>
      ) : (
        <ScrollView contentInsetAdjustmentBehavior="never" contentContainerStyle={[readable, { paddingHorizontal: 18, paddingTop: 12, paddingBottom: insets.bottom + 24, gap: 12 }]}>
          <View className="gap-[8px] rounded-[20px] bg-card p-[16px]">
            <Text accessibilityRole="header" className="font-mx tracking-[-0.5px] text-[20px] leading-[26px] text-foreground">
              {plan.title}
            </Text>
            <Text className="font-m text-[14px] leading-[20px] text-muted-foreground">{plan.subtitle}</Text>
            <Chips chips={plan.chips} />
          </View>

          {plan.refusal ? (
            <PlatformNote tone="warning">{plan.refusal}</PlatformNote>
          ) : (
            <>
              {plan.hasData ? (
                <AdminCard title={plan.question}>
                  <View accessibilityRole="radiogroup" className="gap-[8px]">
                    {plan.choices.map((option) => {
                      const on = choice === option.value;
                      return (
                        <View key={option.value} className="gap-[8px]">
                          <Pressable
                            accessibilityRole="radio"
                            accessibilityState={{ checked: on }}
                            aria-checked={on}
                            accessibilityLabel={option.label}
                            onPress={() => setChoice(option.value === "reassign" ? "reassign" : "delete")}
                            className={cn("min-h-[52px] flex-row items-center gap-[10px] rounded-[14px] px-[14px] py-[10px] active:opacity-80", on ? "bg-foreground" : "bg-secondary")}
                          >
                            <Text className={cn("min-w-0 flex-1 font-mb text-[15px] leading-[21px]", on ? "text-background" : "text-foreground")}>{option.label}</Text>
                            {on ? <Icon name="check" size={18} color={colors.background} weight={2.4} /> : null}
                          </Pressable>
                          {on && option.value === "reassign" ? (
                            <View className="gap-[6px]">
                              <Text className="font-ms text-[13px] leading-[18px] text-muted-foreground">{plan.destinationLabel}</Text>
                              <Pressable
                                accessibilityRole="button"
                                accessibilityLabel={destination ? `${plan.destinationLabel}: ${destination.name}, ${destination.agency}. Schimbă` : `${plan.destinationLabel}. Alege un utilizator`}
                                onPress={() => setPicking(true)}
                                className="min-h-[52px] flex-row items-center gap-[10px] rounded-control bg-input px-4 py-3 active:opacity-70"
                              >
                                <View className="min-w-0 flex-1">
                                  <Text className="font-m text-[16px] leading-[22px] text-foreground" numberOfLines={1}>
                                    {destination?.name ?? "Alege un utilizator"}
                                  </Text>
                                  {destination ? (
                                    <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground" numberOfLines={1}>
                                      {destination.agency}
                                    </Text>
                                  ) : null}
                                </View>
                                <Icon name="right" size={16} color={colors.mutedForeground} weight={2} />
                              </Pressable>
                              {destination?.note ? <Text className="font-m text-[14px] leading-[20px] text-muted-foreground">{destination.note}</Text> : null}
                            </View>
                          ) : null}
                          {on
                            ? option.lines.map((line) => (
                                <Text key={line} className="font-m text-[14px] leading-[20px] text-foreground">
                                  {line}
                                </Text>
                              ))
                            : null}
                        </View>
                      );
                    })}
                  </View>
                </AdminCard>
              ) : null}
              {plan.lastMember ? <PlatformNote>{plan.lastMember}</PlatformNote> : null}
              <View accessibilityRole="alert" className="rounded-[16px] bg-destructive p-[14px]">
                <Text className="font-mb text-[15px] leading-[21px] text-destructive-foreground">{plan.warning}</Text>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={deletionAsk(plan, choice).confirm}
                accessibilityState={{ disabled: !ready || busy }}
                disabled={!ready || busy}
                onPress={() => setAsking(true)}
                className="min-h-[52px] items-center justify-center rounded-control bg-destructive px-4 active:opacity-80"
                style={!ready || busy ? { opacity: 0.5 } : undefined}
              >
                <Text className="text-center font-mb text-[16px] leading-[22px] text-destructive-foreground">{deletionAsk(plan, choice).confirm}</Text>
              </Pressable>
            </>
          )}
          <Button variant="tinted" className="min-h-[48px]" onPress={() => router.back()}>
            Renunță
          </Button>
        </ScrollView>
      )}

      <Modal visible={picking} transparent animationType="fade" onRequestClose={() => setPicking(false)}>
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"}>
          <View className="flex-1 items-center justify-end p-[20px]">
            <Pressable accessibilityRole="button" accessibilityLabel="Renunță" className="absolute bottom-0 left-0 right-0 top-0 bg-black/50 dark:bg-black/60" onPress={() => setPicking(false)} />
            <View accessibilityViewIsModal className="w-full gap-[10px] rounded-[22px] bg-background p-[16px]" style={{ maxWidth: 480, maxHeight: "86%", marginBottom: insets.bottom + 12 }}>
              <Text accessibilityRole="header" className="font-mb text-[17px] leading-[24px] text-foreground">
                {plan?.destinationLabel ?? ""}
              </Text>
              <SearchField accessibilityLabel="Caută un utilizator sau o agenție" placeholder="Caută după nume sau agenție" value={search} onChangeText={setSearch} />
              <FlatList
                data={rows}
                keyExtractor={(row) => row.key}
                keyboardShouldPersistTaps="handled"
                style={{ flexGrow: 0 }}
                ListEmptyComponent={<Text className="py-[12px] font-m text-[14px] leading-[20px] text-muted-foreground">Niciun utilizator găsit.</Text>}
                renderItem={({ item }) =>
                  "id" in item ? (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityState={{ selected: destination?.id === item.id }}
                      accessibilityLabel={`${item.name}, ${item.agency}`}
                      onPress={() => {
                        setDestination(item);
                        setPicking(false);
                        setSearch("");
                      }}
                      className={cn("mb-[6px] min-h-[48px] justify-center rounded-[14px] px-[14px] py-[8px] active:opacity-70", destination?.id === item.id ? "bg-primary/15" : "bg-card")}
                    >
                      <Text className="font-mb text-[15px] leading-[21px] text-foreground">{item.name}</Text>
                    </Pressable>
                  ) : (
                    <Text accessibilityRole="header" className="pb-[6px] pt-[8px] font-ms text-[13px] leading-[18px] text-muted-foreground">
                      {item.agency}
                    </Text>
                  )
                }
              />
              <Button variant="tinted" className="min-h-[48px]" onPress={() => setPicking(false)}>
                Renunță
              </Button>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
      <AskSheet ask={asking && plan ? deletionAsk(plan, choice) : null} danger busy={busy} onConfirm={start} onCancel={() => (busy ? undefined : setAsking(false))} />
    </View>
  );
}
