import { useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AdminCard } from "@/components/app/AdminParts";
import { OwnerProblemView } from "@/components/app/OwnerProblemView";
import { ChoiceSheet } from "@/components/app/PlatformAdminParts";
import { ContactActions, type DecideAsk, DecideModal, PlatformLine, PlatformNote, PlatformStatus, RequestsSkeleton } from "@/components/app/PlatformParts";
import { TopBar, TopBarTitle } from "@/components/app/TopBar";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import { readable } from "@/lib/layout";
import type { OwnerProblem } from "@/lib/owner-listings";
import type { PlatformAgency, PlatformAgencyAction } from "@/lib/platform-admin";
import { platformProblem, problemText, useStore } from "@/lib/store";

/**
 * One agency: its state, how many agents and listings it has, who to reach, the subscription and the company's data,
 * then what can be changed. Every change asks first, with the agency's name written, and is sent once.
 */
export default function AgencyScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { fetchPlatformAgency, changePlatformAgency } = useStore();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const [agency, setAgency] = useState<PlatformAgency | null>(null);
  const [problem, setProblem] = useState<OwnerProblem | null>(null);
  const [sheet, setSheet] = useState<"plan" | "term" | null>(null);
  const [asking, setAsking] = useState<{ ask: DecideAsk; change: PlatformAgencyAction } | null>(null);
  const [busy, setBusy] = useState(false);
  /** What the CRM said when the agency was already in the asked state. */
  const [already, setAlready] = useState<string | null>(null);
  const sending = useRef(false);
  const turn = useRef(0);

  const load = useCallback(
    (quiet: boolean) => {
      const mine = ++turn.current;
      if (!quiet) setProblem(null);
      fetchPlatformAgency(id)
        .then((answer) => {
          if (mine !== turn.current) return;
          setAgency(answer);
          setProblem(null);
        })
        .catch((error: unknown) => {
          if (mine !== turn.current || quiet) return;
          setProblem(platformProblem(error, "Agenția nu a putut fi încărcată", "Agenția nu mai există"));
        });
    },
    [fetchPlatformAgency, id],
  );
  const seen = useRef(false);
  useFocusEffect(
    useCallback(() => {
      load(seen.current);
      seen.current = true;
    }, [load]),
  );

  const send = () => {
    // One change at a time: a second tap while the first is on its way sends nothing.
    if (!asking || sending.current) return;
    sending.current = true;
    setBusy(true);
    turn.current += 1;
    changePlatformAgency(id, asking.change)
      .then((result) => {
        setAgency(result.agency);
        setAlready(result.done ? null : result.message);
        setAsking(null);
        if (result.done) toast.show({ message: result.message });
      })
      .catch((error: unknown) => toast.show({ message: problemText(error, "Agenția nu a putut fi schimbată. Încearcă din nou.") }))
      .finally(() => {
        sending.current = false;
        setBusy(false);
      });
  };

  const pick = (value: string) => {
    if (!agency || !sheet) return;
    const found = sheet === "plan" ? agency.plans.find((p) => p.value === value) : agency.terms.find((t) => t.value === value);
    setSheet(null);
    if (found?.ask) setAsking({ ask: found.ask, change: sheet === "plan" ? { action: "plan", plan: value } : { action: "extend", term: value } });
  };

  return (
    <View className="flex-1 bg-background">
      <TopBar>
        <TopBarTitle>Agenție</TopBarTitle>
      </TopBar>
      {problem ? (
        <OwnerProblemView problem={problem} onRetry={() => load(false)} />
      ) : !agency ? (
        <View className="px-[18px] pt-[12px]">
          <RequestsSkeleton label="Se încarcă agenția" />
        </View>
      ) : (
        <ScrollView contentInsetAdjustmentBehavior="never" contentContainerStyle={[readable, { paddingHorizontal: 18, paddingTop: 12, paddingBottom: insets.bottom + 24, gap: 12 }]}>
          <View className="gap-[8px] rounded-[20px] bg-card p-[16px]">
            <Text accessibilityRole="header" className="font-mx tracking-[-0.5px] text-[20px] leading-[26px] text-foreground">
              {agency.name}
            </Text>
            <View className="flex-row flex-wrap gap-[6px]">
              <PlatformStatus label={agency.state.label} tone={agency.state.tone} />
              {agency.marks.map((mark) => (
                <PlatformStatus key={mark} label={mark} tone="quiet" />
              ))}
            </View>
            <View className="mt-[4px] flex-row">
              {agency.figures.map((figure, i) => (
                <View key={figure.label} accessible accessibilityLabel={`${figure.label}: ${figure.value === "–" ? "număr necunoscut" : figure.value}`} className={i > 0 ? "flex-1 border-l border-border pl-[14px]" : "flex-1"}>
                  <Text className="font-mx tracking-[-0.55px] text-[22px] leading-[28px] text-foreground">{figure.value}</Text>
                  <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">{figure.label}</Text>
                </View>
              ))}
            </View>
          </View>
          {already ? <PlatformNote tone="warning">{already}</PlatformNote> : null}
          {agency.note ? <PlatformNote>{agency.note}</PlatformNote> : null}

          <AdminCard title="Contact" description={agency.contact.name}>
            <ContactActions name={agency.contact.name} phone={agency.contact.phone} email={agency.contact.email} none="Agenția nu are telefon sau email." />
          </AdminCard>

          {agency.sections.map((section) => (
            <AdminCard key={section.title} title={section.title}>
              <View className="gap-[10px]">
                {section.lines.map((line) => (
                  <PlatformLine key={line.label} label={line.label} value={line.value} />
                ))}
              </View>
            </AdminCard>
          ))}

          {agency.plans.length > 0 || agency.terms.length > 0 || agency.block || agency.unblock ? (
            <AdminCard title="Acțiuni" description="Fiecare schimbare cere confirmare și rămâne în jurnalul platformei.">
              <View className="gap-[8px]">
                {agency.plans.length > 0 ? (
                  <Button variant="tinted" className="min-h-[48px]" disabled={busy} onPress={() => setSheet("plan")}>
                    Schimbă planul
                  </Button>
                ) : null}
                {agency.terms.length > 0 ? (
                  <Button variant="tinted" className="min-h-[48px]" disabled={busy} onPress={() => setSheet("term")}>
                    Prelungește abonamentul
                  </Button>
                ) : null}
                {agency.unblock ? (
                  <Button className="min-h-[48px]" disabled={busy} onPress={() => (agency.unblock ? setAsking({ ask: agency.unblock, change: { action: "unblock" } }) : undefined)}>
                    Deblochează agenția
                  </Button>
                ) : null}
                {agency.block ? (
                  <Button variant="tinted" className="min-h-[48px]" disabled={busy} onPress={() => (agency.block ? setAsking({ ask: agency.block, change: { action: "block" } }) : undefined)}>
                    Blochează agenția
                  </Button>
                ) : null}
              </View>
            </AdminCard>
          ) : null}
        </ScrollView>
      )}
      <ChoiceSheet
        title={sheet === "plan" ? "Alege planul" : sheet === "term" ? "Alege termenul" : null}
        choices={sheet === "plan" ? (agency?.plans ?? []) : (agency?.terms ?? [])}
        onPick={pick}
        onCancel={() => setSheet(null)}
      />
      <DecideModal ask={asking?.ask ?? null} busy={busy} onConfirm={send} onCancel={() => (busy ? undefined : setAsking(null))} />
    </View>
  );
}
