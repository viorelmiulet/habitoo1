import { Stack } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Fact } from "@/components/app/Choices";
import { LoadError } from "@/components/app/LoadError";
import { Segments } from "@/components/app/Segments";
import { SkeletonRows } from "@/components/app/Skeleton";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { ToastLift, useToast } from "@/components/ui/Toast";
import { success } from "@/lib/haptics";
import { readable } from "@/lib/layout";
import { type Republish, republishPolls, republishRequest } from "@/lib/portal-hub";
import { problemText, useStore } from "@/lib/store";
import { space } from "@/lib/theme";
import { cn } from "@/lib/utils";

/** „Republică anunțurile”: what would be sent again, the start after the numbers were seen, and the progress. */
export default function PortalRepublishScreen() {
  const { fetchRepublish, startRepublish, stopRepublish } = useStore();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const [scope, setScope] = useState<"mine" | "all">("mine");
  const [view, setView] = useState<Republish | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const batch = useRef<string | null>(null);

  const load = useCallback(
    (quiet = false) => {
      if (!quiet) setFailed(null);
      fetchRepublish(scope, batch.current)
        .then((answer) => {
          setView(answer);
          setFailed(null);
        })
        .catch((error: unknown) => {
          if (!quiet) setFailed(problemText(error, "Republicarea nu a putut fi citită. Încearcă din nou."));
        });
    },
    [fetchRepublish, scope],
  );
  useEffect(() => load(), [load]);
  const polls = republishPolls(view);
  useEffect(() => {
    if (!polls) return;
    const timer = setInterval(() => load(true), 3000);
    return () => clearInterval(timer);
  }, [polls, load]);

  const start = () => {
    const request = republishRequest(view, true);
    if (!request || busy) return;
    setBusy(true);
    setProblem(null);
    startRepublish(request)
      .then((answer) => {
        success();
        batch.current = answer.batchId;
        toast.show({ message: answer.message });
        load(true);
      })
      .catch((error: unknown) => setProblem(problemText(error, "Republicarea nu a putut fi pornită. Încearcă din nou peste câteva minute.")))
      .finally(() => setBusy(false));
  };
  const stop = () => {
    const id = view?.batch?.id;
    if (!id || busy) return;
    setBusy(true);
    stopRepublish(id)
      .then((answer) => {
        toast.show({ message: answer.message });
        load(true);
      })
      .catch((error: unknown) => setProblem(problemText(error, "Republicarea nu a putut fi oprită.")))
      .finally(() => setBusy(false));
  };
  const again = () => {
    batch.current = null;
    setView((was) => (was ? { ...was, batch: null } : was));
    load(true);
  };

  const running = view?.batch ?? null;
  return (
    <View className="flex-1 bg-background">
      <Stack.Screen options={{ title: view?.title ?? "Republică anunțurile" }} />
      {failed && !view ? (
        <LoadError message={failed} onRetry={() => load()} />
      ) : !view ? (
        <SkeletonRows className="mt-inset" count={4} />
      ) : (
        <>
          <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={[readable, { padding: space.margin, paddingBottom: space.group, gap: 12 }]}>
            <Text className="font-m text-[15px] leading-[22px] text-foreground">{view.description}</Text>
            <Text variant="caption" className="text-[14px] leading-[19px]">
              {view.feeds}
            </Text>
            {running ? (
              <View className="gap-[8px] rounded-card bg-card p-inset" accessibilityLiveRegion="polite">
                <Text accessibilityRole="header" className="font-mb text-[17px] leading-[23px] text-foreground">
                  {running.title}
                </Text>
                {running.stalled ? <Text accessibilityRole="alert" className="font-mb text-[15px] leading-[21px] text-destructive">{running.stalled}</Text> : null}
                <Text className="font-ms text-[15px] leading-[21px] text-foreground" style={{ fontVariant: ["tabular-nums"] }}>
                  {running.summary}
                </Text>
                {running.developments ? <Text className="font-m text-[14px] leading-[20px] text-foreground">{running.developments}</Text> : null}
                {running.sections.map((section) => (
                  <View key={section.title} className="gap-[2px] pt-[6px]">
                    <Text className={cn("font-mb text-[15px] leading-[21px]", section.bad ? "text-destructive" : "text-foreground")}>{section.title}</Text>
                    {section.lines.map((line) => (
                      <Text key={line} className="font-m text-[14px] leading-[20px] text-muted-foreground">
                        {line}
                      </Text>
                    ))}
                  </View>
                ))}
              </View>
            ) : (
              <>
                {view.scopes.length > 1 ? <Segments label="Ce anunțuri" options={view.scopes.map((item) => ({ label: item.label, value: item.id === "all" ? ("all" as const) : ("mine" as const) }))} value={scope} onChange={(value: "mine" | "all") => setScope(value)} /> : null}
                <View className="gap-[8px] rounded-card bg-card p-inset">
                  <Text className="font-mb text-[16px] leading-[22px] text-foreground" style={{ fontVariant: ["tabular-nums"] }}>
                    {view.summary}
                  </Text>
                  {view.developments ? <Text className="font-m text-[14px] leading-[20px] text-foreground">{view.developments}</Text> : null}
                  {view.lines.length > 0 ? (
                    <View className="overflow-hidden rounded-[14px] bg-secondary">
                      {view.lines.map((line, index) => (
                        <Fact key={line.id} label={line.name} value={line.value} first={index === 0} />
                      ))}
                    </View>
                  ) : null}
                </View>
                {view.blocked ? <Text className="font-mb text-[15px] leading-[21px] text-destructive">{view.blocked}</Text> : null}
              </>
            )}
          </ScrollView>
          <View className="gap-[8px] border-t border-border bg-background px-[20px] pt-[10px]" style={{ paddingBottom: insets.bottom + 12 }}>
            <ToastLift />
            {problem ? (
              <Text accessibilityRole="alert" className="font-ms text-[14px] leading-[19px] text-destructive">
                {problem}
              </Text>
            ) : null}
            {running ? (
              <>
                {running.canStop ? (
                  <Button variant="tinted" className="min-h-[52px]" disabled={busy} onPress={stop}>
                    {running.canStop}
                  </Button>
                ) : null}
                {running.again ? (
                  <Button className="min-h-[52px]" disabled={busy} onPress={again}>
                    {running.again}
                  </Button>
                ) : (
                  <Text variant="caption" className="text-center text-[14px] leading-[19px]">
                    Rulează în fundal. Poți continua să lucrezi.
                  </Text>
                )}
              </>
            ) : (
              <Button className="min-h-[52px]" disabled={busy || !view.canStart} onPress={start}>
                {busy ? "Se pornește…" : view.startLabel}
              </Button>
            )}
          </View>
        </>
      )}
    </View>
  );
}
