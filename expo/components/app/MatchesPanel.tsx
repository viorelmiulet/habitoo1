import { router } from "expo-router";
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { FlatList, Pressable, View } from "react-native";

import { Choices } from "@/components/app/Choices";
import { Empty } from "@/components/app/Empty";
import { LoadError } from "@/components/app/LoadError";
import { Segments } from "@/components/app/Segments";
import { SkeletonRows } from "@/components/app/Skeleton";
import { SwitchPill } from "@/components/app/SwitchPill";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import { ALERT_STATUSES, type AlertStatus, alertStatusLabel, type MatchAlert, type MatchPair, matchSummary } from "@/lib/agenda";
import { success } from "@/lib/haptics";
import { readable } from "@/lib/layout";
import { price } from "@/lib/schedule";
import { problemText, useStore } from "@/lib/store";

type Mode = "alerts" | "matching";
type Row = { kind: "alert"; key: string; alert: MatchAlert } | { kind: "pair"; key: string; pair: MatchPair };

const MODES: { label: string; value: Mode }[] = [
  { label: "Potriviri noi", value: "alerts" },
  { label: "Matching", value: "matching" },
];
const ALERT_FILTERS: { value: AlertStatus | "all"; label: string }[] = [...ALERT_STATUSES, { value: "all", label: "Toate" }];
const SCORES = [
  { value: "60", label: "De la 60%" },
  { value: "75", label: "De la 75%" },
  { value: "90", label: "De la 90%" },
];

/** Potriviri: the alerts the CRM raised for the agent, and the Matching list scored as on the site. */
export function MatchesPanel({ header, padding }: { header: ReactNode; padding: { paddingTop: number; paddingBottom: number } }) {
  const store = useStore();
  const toast = useToast();
  const [mode, setMode] = useState<Mode>("alerts");
  const [status, setStatus] = useState<AlertStatus | "all">("new");
  const [minScore, setMinScore] = useState("60");
  const [mine, setMine] = useState(false);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const turn = useRef(0);
  const { fetchMatchAlerts, fetchMatches } = store;

  const load = useCallback(() => {
    const mineTurn = ++turn.current;
    setRows(null);
    setFailed(null);
    const reading: Promise<Row[]> =
      mode === "alerts"
        ? fetchMatchAlerts(status === "all" ? {} : { status }).then((alerts) => alerts.map((alert) => ({ kind: "alert" as const, key: alert.id, alert })))
        : fetchMatches({ minScore: Number(minScore), mine }).then((pairs) => pairs.map((pair) => ({ kind: "pair" as const, key: `${pair.request.id}:${pair.property.id}`, pair })));
    reading
      .then((next) => {
        if (mineTurn === turn.current) setRows(next);
      })
      .catch((error: unknown) => {
        if (mineTurn === turn.current) setFailed(problemText(error, "Potrivirile nu au putut fi încărcate. Verifică internetul și încearcă din nou."));
      });
  }, [fetchMatchAlerts, fetchMatches, minScore, mine, mode, status]);

  useEffect(load, [load]);

  const setAlert = (alert: MatchAlert, next: AlertStatus, undo: boolean) => {
    // The list answers at once; the CRM confirms after.
    setRows((list) =>
      list
        ? list.flatMap((row) => (row.kind !== "alert" || row.alert.id !== alert.id ? [row] : status === "all" || status === next ? [{ ...row, alert: { ...row.alert, status: next } }] : []))
        : list,
    );
    store
      .setMatchAlertStatus(alert.id, next)
      .then(() => {
        if (undo) toast.show({ message: "Potrivire ignorată", action: { label: "Anulează", onPress: () => void store.setMatchAlertStatus(alert.id, "new").then(load, load) } });
      })
      .catch((error: unknown) => {
        toast.error(problemText(error, "Potrivirea nu a putut fi schimbată"));
        load();
      });
  };

  const saveLead = (pair: MatchPair) => {
    store
      .saveMatchLead(pair.request.id, pair.property.id)
      .then((lead) => {
        success();
        setRows((list) => (list ? list.map((row) => (row.kind === "pair" && row.pair === pair ? { ...row, pair: { ...pair, saved: true } } : row)) : list));
        toast.show({ message: "Lead salvat", action: { label: "Deschide", onPress: () => router.push(`/lead/${lead.id}`) } });
      })
      .catch((error: unknown) => toast.error(problemText(error, "Lead-ul nu a putut fi salvat")));
  };

  return (
    <FlatList
      className="bg-background"
      data={rows ?? []}
      keyExtractor={(row) => row.key}
      contentContainerStyle={[readable, padding, { flexGrow: 1 }]}
      ItemSeparatorComponent={Gap}
      ListHeaderComponent={
        <View className="pb-stack">
          {header}
          <View className="mt-[12px] gap-[12px] px-[20px]">
            <Segments label="Fel de potriviri" options={MODES} value={mode} onChange={setMode} />
            {mode === "alerts" ? (
              <>
                <Text className="font-m text-[14px] leading-[20px] text-muted-foreground">
                  Te anunțăm când o proprietate nouă sau mai ieftină se potrivește cu o cerere. Tu decizi ce trimiți clientului.
                </Text>
                <Choices label="Filtrează după stare" options={ALERT_FILTERS} value={status} onChange={setStatus} />
              </>
            ) : (
              <>
                <Choices label="Scor minim" options={SCORES} value={minScore} onChange={setMinScore} />
                <View className="min-h-[62px] flex-row items-center gap-[12px] rounded-[20px] bg-card py-[8px] pl-[14px] pr-[12px]">
                  <View className="min-w-0 flex-1">
                    <Text className="font-mb text-[16px] leading-[21px] text-foreground">Doar ale mele</Text>
                    <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">Cererile și proprietățile de care răspund eu</Text>
                  </View>
                  <SwitchPill label="Doar ale mele, Cererile și proprietățile de care răspund eu" value={mine} onChange={setMine} />
                </View>
              </>
            )}
          </View>
          {rows === null && !failed ? <SkeletonRows className="mt-inset" count={4} /> : null}
          {failed ? <LoadError message={failed} onRetry={load} /> : null}
        </View>
      }
      ListEmptyComponent={
        rows === null ? undefined : mode === "alerts" ? (
          <Empty title="Nicio potrivire aici" description="Potrivirile apar când se publică o proprietate sau se adaugă o cerere care i se potrivește." />
        ) : (
          <Empty title="Nicio potrivire la acest scor" description="Încearcă un scor minim mai mic sau adaugă o cerere." action={{ label: "Adaugă o cerere", onPress: () => router.push("/request-form") }} />
        )
      }
      renderItem={({ item }) =>
        item.kind === "alert" ? (
          <AlertCard alert={item.alert} onIgnore={() => setAlert(item.alert, "ignored", true)} onRestore={() => setAlert(item.alert, "new", false)} />
        ) : (
          <PairCard pair={item.pair} onSave={() => saveLead(item.pair)} />
        )
      }
    />
  );
}

function Gap() {
  return <View className="h-[12px]" />;
}

function Score({ score, note }: { score: number; note?: string }) {
  return (
    <View className="rounded-full bg-primary/15 px-3 py-1">
      <Text className="font-mb text-[13px] leading-[18px] text-foreground dark:text-brass-text">{note ? `${score}%, ${note}` : `Potrivire ${score}%`}</Text>
    </View>
  );
}

function AlertCard({ alert, onIgnore, onRestore }: { alert: MatchAlert; onIgnore: () => void; onRestore: () => void }) {
  const summary = matchSummary(alert.reasons, alert.misses);
  return (
    <View className="mx-margin rounded-card bg-card p-inset">
      <View className="flex-row flex-wrap items-center gap-stack">
        <Score score={alert.score} />
        {alert.priceDrop ? (
          <View className="rounded-full bg-secondary px-3 py-1">
            <Text className="font-ms text-[13px] leading-[18px]">Preț scăzut</Text>
          </View>
        ) : null}
        <Text variant="caption">{alertStatusLabel(alert.status)}</Text>
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Deschide proprietatea ${alert.property.title}`}
        onPress={() => router.push(`/property/${alert.property.id}`)}
        className="mt-stack min-h-[44px] justify-center active:opacity-70"
      >
        <Text className="font-mb text-[17px] leading-[22px]">{alert.property.title}</Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Deschide cererea lui ${alert.clientName}`}
        onPress={() => router.push(`/request/${alert.requestId}`)}
        className="min-h-[44px] justify-center active:opacity-70"
      >
        <Text className="font-ms text-[15px] leading-[20px] text-brass-text">pentru {alert.clientName}</Text>
      </Pressable>
      {summary ? (
        <Text variant="caption" className="text-[15px] leading-[20px]">
          {summary}
        </Text>
      ) : null}
      <View className="mt-item flex-row gap-stack">
        <Button
          className="min-h-[48px] flex-1"
          onPress={() => router.push({ pathname: "/match-alert/[id]", params: { id: alert.id, title: alert.property.title, client: alert.clientName, status: alert.status } })}
        >
          Pregătește mesajul
        </Button>
        {alert.status === "new" ? (
          <Button variant="tinted" className="min-h-[48px]" onPress={onIgnore}>
            Ignoră
          </Button>
        ) : alert.status === "ignored" ? (
          <Button variant="tinted" className="min-h-[48px]" onPress={onRestore}>
            Readu
          </Button>
        ) : null}
      </View>
    </View>
  );
}

function PairCard({ pair, onSave }: { pair: MatchPair; onSave: () => void }) {
  const who = pair.request.contact?.name ?? pair.request.title;
  const summary = matchSummary(pair.reasons, pair.misses);
  return (
    <View className="mx-margin rounded-card bg-card p-inset">
      <View className="flex-row">
        <Score score={pair.score} note={pair.label} />
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Deschide proprietatea ${pair.property.title}`}
        onPress={() => router.push(`/property/${pair.property.id}`)}
        className="mt-stack min-h-[44px] justify-center active:opacity-70"
      >
        <Text className="font-mb text-[17px] leading-[22px]">{pair.property.title}</Text>
        <Text variant="caption" className="text-[15px] leading-[20px]">
          {[price(pair.property.price, pair.property.deal, pair.property.currency), pair.property.zone].filter(Boolean).join(", ")}
        </Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Deschide cererea lui ${who}`}
        onPress={() => router.push(`/request/${pair.request.id}`)}
        className="min-h-[44px] justify-center active:opacity-70"
      >
        <Text className="font-ms text-[15px] leading-[20px] text-brass-text">pentru {who}</Text>
      </Pressable>
      {summary ? (
        <Text variant="caption" className="text-[15px] leading-[20px]">
          {summary}
        </Text>
      ) : null}
      {pair.saved ? (
        <Text variant="caption" className="mt-item font-ms text-[15px] leading-[20px]">
          Lead salvat pentru această potrivire
        </Text>
      ) : (
        <Button variant="tinted" className="mt-item min-h-[48px]" onPress={onSave}>
          Salvează lead
        </Button>
      )}
    </View>
  );
}
