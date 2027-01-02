import { useFocusEffect } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AdminCard } from "@/components/app/AdminParts";
import { Empty } from "@/components/app/Empty";
import { OwnerProblemView } from "@/components/app/OwnerProblemView";
import { ActionRow, AskSheet, Chips, Lines, SiteLinks } from "@/components/app/PlatformControlParts";
import { PlatformNote, RequestsSkeleton } from "@/components/app/PlatformParts";
import { TopBar, TopBarTitle } from "@/components/app/TopBar";
import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import { readable } from "@/lib/layout";
import type { OwnerProblem } from "@/lib/owner-listings";
import { QA_TITLE, type Qa, qaRequest } from "@/lib/platform-control";
import { platformProblem, problemText, useStore } from "@/lib/store";

type QaAction = Qa["actions"][number];

/**
 * „Date de test”: the QA agency, what it holds and its demo accounts. From here the demo data can be reset and the
 * agency cleared, each after its question. Filling it for the first time and making new passwords stay on the site,
 * because they show passwords once; no password is ever shown in the app.
 */
export default function QaScreen() {
  const { fetchPlatformQa, actPlatformQa } = useStore();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const [qa, setQa] = useState<Qa | null>(null);
  const [problem, setProblem] = useState<OwnerProblem | null>(null);
  const [asking, setAsking] = useState<QaAction | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const sending = useRef(false);

  const load = useCallback(
    (quiet: boolean) => {
      if (!quiet) setProblem(null);
      fetchPlatformQa()
        .then((answer) => {
          setQa(answer);
          setProblem(null);
        })
        .catch((error: unknown) => (quiet ? undefined : setProblem(platformProblem(error, "Datele de test nu au putut fi încărcate"))));
    },
    [fetchPlatformQa],
  );
  const seen = useRef(false);
  useFocusEffect(
    useCallback(() => {
      load(seen.current);
      seen.current = true;
    }, [load]),
  );

  const send = (typed: string) => {
    // One action at a time: a second tap while the first is on its way sends nothing.
    const request = asking ? qaRequest(asking, typed) : null;
    if (!request || sending.current) return;
    sending.current = true;
    setBusy(true);
    actPlatformQa(request)
      .then((result) => {
        setQa(result.qa);
        setNote(result.note);
        setAsking(null);
        toast.show({ message: result.message });
      })
      .catch((error: unknown) => toast.error(problemText(error, "Acțiunea nu a reușit. Încearcă din nou.")))
      .finally(() => {
        sending.current = false;
        setBusy(false);
      });
  };

  return (
    <View className="flex-1 bg-background">
      <TopBar icon="platform-qa" title={QA_TITLE}>
        <TopBarTitle>{QA_TITLE}</TopBarTitle>
      </TopBar>
      {problem ? (
        <OwnerProblemView problem={problem} onRetry={() => load(false)} />
      ) : !qa ? (
        <View className="px-[18px] pt-[12px]">
          <RequestsSkeleton label="Se încarcă datele de test" />
        </View>
      ) : (
        <ScrollView contentInsetAdjustmentBehavior="never" contentContainerStyle={[readable, { paddingHorizontal: 18, paddingTop: 12, paddingBottom: insets.bottom + 24, gap: 12 }]}>
          {note ? <PlatformNote tone="warning">{note}</PlatformNote> : null}
          {qa.agency ? (
            <View className="gap-[10px] rounded-[20px] bg-card p-[16px]">
              <Text accessibilityRole="header" className="font-mx tracking-[-0.5px] text-[20px] leading-[26px] text-foreground">
                {qa.agency.name}
              </Text>
              <Chips chips={qa.agency.marks} />
              <Lines lines={qa.agency.lines} />
            </View>
          ) : qa.empty ? (
            <Empty title={qa.empty.title} description={qa.empty.description} />
          ) : null}

          {qa.figures.length > 0 ? (
            <AdminCard title="Ce conține">
              <Lines lines={qa.figures} />
            </AdminCard>
          ) : null}

          {qa.agency ? (
            <AdminCard title="Conturi demo" description={qa.accountsNote}>
              {qa.accounts.length === 0 ? (
                <Text className="font-m text-[14px] leading-[20px] text-muted-foreground">Niciun cont demo încă.</Text>
              ) : (
                <View className="gap-[10px]">
                  {qa.accounts.map((account) => (
                    <View key={account.detail} className="gap-[1px]">
                      <Text className="font-mb text-[15px] leading-[21px] text-foreground">
                        {account.name} · {account.role}
                      </Text>
                      <Text selectable className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">
                        {account.detail}
                      </Text>
                    </View>
                  ))}
                </View>
              )}
            </AdminCard>
          ) : null}

          {qa.actions.length > 0 ? (
            <AdminCard title="Acțiuni" description="Fiecare acțiune cere confirmare și rămâne în jurnalul platformei.">
              <View>
                {qa.actions.map((action, i) => (qaRequest(action, action.typed ?? "") || action.typed !== null ? <ActionRow key={action.id} first={i === 0} label={action.label} danger={action.danger} refusal={action.refusal} disabled={busy || !action.ask} onPress={() => setAsking(action)} /> : null))}
              </View>
            </AdminCard>
          ) : null}

          <AdminCard title="Pe site">
            <SiteLinks links={qa.site} />
          </AdminCard>
        </ScrollView>
      )}
      <AskSheet
        ask={asking?.ask ?? null}
        danger={asking?.danger}
        text={asking?.typed ? { kind: "word", word: asking.typed } : null}
        busy={busy}
        onConfirm={send}
        onCancel={() => (busy ? undefined : setAsking(null))}
      />
    </View>
  );
}
