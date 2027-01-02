import { router, Stack, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Icon } from "@/components/app/Icon";
import { LoadError } from "@/components/app/LoadError";
import { SkeletonRows } from "@/components/app/Skeleton";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import type { GetMobilePropertyAgentsOutput, GetMobilePropertyArchiveOutput } from "@/lib/api.gen";
import { useHabiRoom } from "@/lib/habi-bubble-store";
import { readable } from "@/lib/layout";
import { deleteRequest, moreActions, type MoreKey, type MoreRow, type PropertyActions } from "@/lib/property-actions";
import { problemText, useStore } from "@/lib/store";
import { space, useThemeColors } from "@/lib/theme";

/**
 * „Mai multe acțiuni”: clone, archive, change the agent, delete. Which rows exist, every question and every warning
 * come from the CRM; archiving and deleting ask first, and the CRM refuses a delete that was not confirmed.
 */
export default function PropertyMoreScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const store = useStore();
  const toast = useToast();
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const habiRoom = useHabiRoom();
  const { fetchPropertyActions, fetchPropertyArchive, fetchPropertyAgents } = store;
  const [actions, setActions] = useState<PropertyActions | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [open, setOpen] = useState<MoreKey | null>(null);
  const [archive, setArchive] = useState<GetMobilePropertyArchiveOutput | null>(null);
  const [agents, setAgents] = useState<GetMobilePropertyAgentsOutput | null>(null);
  const [agentId, setAgentId] = useState<string | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const flight = useRef(false);

  const load = useCallback(() => {
    fetchPropertyActions(id)
      .then(setActions)
      .finally(() => setLoaded(true));
  }, [fetchPropertyActions, id]);
  useEffect(load, [load]);

  const run = async (work: () => Promise<void>, fallback: string) => {
    if (flight.current) return;
    flight.current = true;
    setBusy(true);
    setProblem(null);
    try {
      await work();
    } catch (error) {
      setProblem(problemText(error, fallback));
    } finally {
      flight.current = false;
      setBusy(false);
    }
  };

  const choose = (row: MoreRow) => {
    setProblem(null);
    setWarnings([]);
    if (row.key === "clone") {
      setOpen(null);
      return run(async () => {
        const created = await store.cloneProperty(id);
        toast.show({ message: created.message });
        router.replace({ pathname: "/property/[id]", params: { id: created.id } });
      }, "Anunțul nu a putut fi clonat.");
    }
    if (row.key === "archive" && actions?.archive.archived) {
      setOpen(null);
      return run(async () => {
        toast.show({ message: await store.setPropertyArchived(id, false) });
        load();
      }, "Proprietatea nu a putut fi dezarhivată.");
    }
    setOpen((now) => (now === row.key ? null : row.key));
    if (row.key === "archive") {
      setArchive(null);
      fetchPropertyArchive(id)
        .then(setArchive)
        .catch((error: unknown) => setProblem(problemText(error, "Starea proprietății nu a putut fi verificată.")));
    }
    if (row.key === "agent") {
      setAgents(null);
      setAgentId(null);
      fetchPropertyAgents(id)
        .then(setAgents)
        .catch((error: unknown) => setProblem(problemText(error, "Lista agenților nu a putut fi încărcată.")));
    }
    return undefined;
  };

  const confirmArchive = () =>
    run(async () => {
      toast.show({ message: await store.setPropertyArchived(id, true) });
      router.back();
    }, "Proprietatea nu a putut fi arhivată.");

  const confirmAgent = () =>
    run(async () => {
      if (!agentId) return;
      const out = await store.reassignProperty(id, agentId);
      setWarnings(out.warnings);
      if (!out.done) {
        setProblem(out.message);
        return;
      }
      toast.show({ message: out.message });
      setOpen(out.warnings.length > 0 ? "agent" : null);
      load();
    }, "Agentul nu a putut fi schimbat.");

  const confirmDelete = () =>
    run(async () => {
      const ask = deleteRequest(id, true);
      if (!ask) return;
      toast.show({ message: await store.deleteProperty(ask.id, ask.confirmed) });
      router.dismissTo("/properties");
    }, "Anunțul nu a putut fi șters.");

  const rows = moreActions(actions);

  return (
    <View className="flex-1 bg-background">
      <Stack.Screen options={{ title: "Mai multe acțiuni" }} />
      {!loaded ? (
        <SkeletonRows className="mt-inset" count={4} />
      ) : rows.length === 0 ? (
        <LoadError message="Acțiunile nu au putut fi încărcate." onRetry={load} />
      ) : (
        <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={[readable, { padding: space.margin, paddingBottom: insets.bottom + space.group + habiRoom, gap: space.item }]}>
          <View className="overflow-hidden rounded-card bg-card">
            {rows.map((row, i) => (
              <View key={row.key}>
                {i > 0 ? <View className="ml-[14px] h-[1px] bg-border" /> : null}
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={row.detail ? `${row.label}, ${row.detail}` : row.label}
                  accessibilityState={{ expanded: open === row.key, disabled: busy }}
                  disabled={busy}
                  onPress={() => choose(row)}
                  className="min-h-[56px] flex-row items-center gap-[12px] px-[14px] py-[8px] active:bg-secondary"
                >
                  <Text className={`flex-1 font-mb text-[16px] leading-[22px] ${row.destructive ? "text-destructive" : "text-foreground"}`}>{row.label}</Text>
                  {row.detail ? (
                    <Text className="max-w-[55%] text-right font-ms text-[14px] leading-[19px] text-muted-foreground" numberOfLines={1}>
                      {row.detail}
                    </Text>
                  ) : null}
                  <Icon name="right" size={16} color={colors.mutedForeground} weight={2} />
                </Pressable>
              </View>
            ))}
          </View>

          {busy && open === null ? <Text className="font-m text-[15px] leading-[20px] text-muted-foreground">Se lucrează…</Text> : null}

          {open === "archive" ? (
            <View className="gap-item rounded-card bg-card p-inset">
              <Text className="font-mb text-[17px] leading-[22px]">Arhivează proprietatea</Text>
              {!archive ? (
                problem ? null : <Text className="font-m text-[15px] leading-[20px] text-muted-foreground">Se verifică publicările active…</Text>
              ) : (
                <>
                  <Text className="font-ms text-[15px] leading-[20px]">{archive.title}</Text>
                  {archive.blocked ? (
                    <>
                      <Text className="font-m text-[15px] leading-[21px]">{archive.blocked}</Text>
                      {archive.blockers
                        .filter((b) => b.blocks)
                        .map((b) => (
                          <Text key={b.id} className="font-ms text-[15px] leading-[20px]">{`${b.name} · ${b.status}`}</Text>
                        ))}
                      <Button variant="tinted" className="min-h-[48px]" onPress={() => router.push({ pathname: "/property-portals", params: { id } })}>
                        Deschide publicarea
                      </Button>
                    </>
                  ) : (
                    <Text className="font-m text-[15px] leading-[21px] text-muted-foreground">{archive.note}</Text>
                  )}
                  <View className="flex-row gap-stack">
                    <Button className="min-h-[48px] flex-1" disabled={busy || !archive.canArchive} onPress={confirmArchive}>
                      {busy ? "Se arhivează…" : "Arhivează"}
                    </Button>
                    <Button variant="ghost" className="min-h-[48px] flex-1" disabled={busy} onPress={() => setOpen(null)}>
                      Renunță
                    </Button>
                  </View>
                </>
              )}
            </View>
          ) : null}

          {open === "agent" ? (
            <View className="gap-item rounded-card bg-card p-inset">
              <Text className="font-mb text-[17px] leading-[22px]">Schimbă agentul</Text>
              {!agents ? (
                problem ? null : <Text className="font-m text-[15px] leading-[20px] text-muted-foreground">Se încarcă agenții…</Text>
              ) : (
                <>
                  {agents.current ? <Text variant="caption" className="text-[15px] leading-[20px]">{`Acum: ${agents.current.name}`}</Text> : null}
                  <View accessibilityRole="radiogroup" accessibilityLabel={agents.label}>
                    {agents.agents.map((agent) => {
                      const selected = agent.id === agentId;
                      return (
                        <Pressable
                          key={agent.id}
                          accessibilityRole="radio"
                          accessibilityState={{ selected }}
                          aria-checked={selected}
                          accessibilityLabel={agent.name}
                          disabled={busy}
                          onPress={() => setAgentId(agent.id)}
                          className="min-h-[48px] flex-row items-center gap-item active:opacity-70"
                        >
                          <View className={`h-[22px] w-[22px] items-center justify-center rounded-full border-2 ${selected ? "border-brass-text" : "border-border"}`}>
                            {selected ? <View className="h-[10px] w-[10px] rounded-full bg-primary" /> : null}
                          </View>
                          <Text className="flex-1 font-ms text-[16px] leading-[22px]">{agent.name}</Text>
                        </Pressable>
                      );
                    })}
                  </View>
                  {agents.agents.length === 0 ? <Text className="font-m text-[15px] leading-[20px] text-muted-foreground">Agenția nu are alt coleg activ.</Text> : null}
                  <Text variant="caption">{agents.note}</Text>
                  {warnings.map((warning) => (
                    <Text key={warning} className="font-ms text-[15px] leading-[20px] text-destructive">
                      {warning}
                    </Text>
                  ))}
                  <View className="flex-row gap-stack">
                    <Button className="min-h-[48px] flex-1" disabled={busy || !agentId} onPress={confirmAgent}>
                      {busy ? "Se procesează…" : agents.confirm}
                    </Button>
                    <Button variant="ghost" className="min-h-[48px] flex-1" disabled={busy} onPress={() => setOpen(null)}>
                      Renunță
                    </Button>
                  </View>
                </>
              )}
            </View>
          ) : null}

          {open === "remove" && actions ? (
            <View className="gap-item rounded-card bg-card p-inset">
              <Text accessibilityRole="header" className="font-mb text-[17px] leading-[22px]">
                {actions.remove.question}
              </Text>
              <Text className="font-m text-[15px] leading-[21px]">{actions.remove.text}</Text>
              <View className="flex-row gap-stack">
                <Pressable accessibilityRole="button" accessibilityLabel={actions.remove.confirm} disabled={busy} onPress={confirmDelete} className="min-h-[48px] flex-1 items-center justify-center rounded-control bg-destructive px-4 active:opacity-80" style={busy ? { opacity: 0.5 } : undefined}>
                  <Text className="text-center font-mb text-[16px] leading-[22px] text-destructive-foreground">{busy ? "Se șterge…" : actions.remove.confirm}</Text>
                </Pressable>
                <Button variant="ghost" className="min-h-[48px] flex-1" disabled={busy} onPress={() => setOpen(null)}>
                  Renunță
                </Button>
              </View>
            </View>
          ) : null}

          {problem ? (
            <Text accessibilityRole="alert" className="font-m text-[15px] leading-[20px] text-destructive">
              {problem}
            </Text>
          ) : null}
        </ScrollView>
      )}
    </View>
  );
}
