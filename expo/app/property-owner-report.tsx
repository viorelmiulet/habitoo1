import { Stack, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { FlatList, Pressable, Share, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Empty } from "@/components/app/Empty";
import { LoadError } from "@/components/app/LoadError";
import { SkeletonRows } from "@/components/app/Skeleton";
import { SwitchPill } from "@/components/app/SwitchPill";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import { useHabiRoom } from "@/lib/habi-bubble-store";
import { readable } from "@/lib/layout";
import { openMedia } from "@/lib/media-open";
import { type OwnerReport, type OwnerReports, REPORT_TONE } from "@/lib/property-actions";
import { whatsapp } from "@/lib/screen";
import { problemText, useStore } from "@/lib/store";
import { space } from "@/lib/theme";

/**
 * The owner's report: the setting and the history. A report is only ever a draft until the agent sends it;
 * the PDF address and the WhatsApp text pass from the CRM to the tap that asked and are kept nowhere.
 */
export default function PropertyOwnerReportScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const store = useStore();
  const toast = useToast();
  const insets = useSafeAreaInsets();
  const habiRoom = useHabiRoom();
  const { fetchOwnerReports } = store;
  const [panel, setPanel] = useState<OwnerReports | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [shown, setShown] = useState<string | null>(null);
  const [sentOnWhatsapp, setSentOnWhatsapp] = useState<string | null>(null);
  const flight = useRef(false);

  const load = useCallback(() => {
    setFailed(null);
    return fetchOwnerReports(id)
      .then(setPanel)
      .catch((error: unknown) => setFailed(problemText(error, "Rapoartele nu au putut fi încărcate.")));
  }, [fetchOwnerReports, id]);
  useEffect(() => {
    void load();
  }, [load]);

  const run = async (work: () => Promise<void>, fallback: string) => {
    if (flight.current) return;
    flight.current = true;
    setBusy(true);
    try {
      await work();
    } catch (error) {
      toast.error(problemText(error, fallback));
    } finally {
      flight.current = false;
      setBusy(false);
    }
  };
  const say = (out: { done: boolean; message: string }) => {
    if (!out.message) return;
    if (out.done) toast.show({ message: out.message });
    else toast.error(out.message);
  };

  const setEnabled = (enabled: boolean) =>
    run(async () => {
      say(await store.saveOwnerReportSetting(id, enabled));
      await load();
    }, "Setarea nu a putut fi salvată.");

  const generate = () =>
    run(async () => {
      setGenerating(true);
      try {
        say(await store.generateOwnerReport(id));
        await load();
      } finally {
        setGenerating(false);
      }
    }, "Raportul nu a putut fi generat.");

  const openPdf = (report: OwnerReport) =>
    run(async () => {
      await openMedia((await store.fetchOwnerReportLinks(report.id)).pdfUrl);
    }, "PDF-ul nu a putut fi deschis.");

  const onWhatsapp = (report: OwnerReport) =>
    run(async () => {
      const links = await store.fetchOwnerReportLinks(report.id);
      // Without the owner's number, the text goes to the share sheet and the agent picks the conversation.
      if (!(await whatsapp(links.phone, links.text))) await Share.share({ message: links.text });
      setSentOnWhatsapp(report.id);
    }, "Raportul nu a putut fi pregătit pentru WhatsApp.");

  const act = (report: OwnerReport, action: "email" | "skip" | "whatsapp") =>
    run(async () => {
      const out = await store.actOwnerReport(report.id, action);
      say(out);
      if (out.done) setSentOnWhatsapp(null);
      await load();
    }, "Raportul nu a putut fi actualizat.");

  const header = panel ? (
    <View className="gap-item pb-item">
      <View className="flex-row items-center gap-item rounded-card bg-card p-inset">
        <View className="flex-1">
          <Text className="font-mb text-[17px] leading-[22px]">{panel.title}</Text>
          <Text variant="caption" className="mt-inline text-[15px] leading-[20px]">
            {panel.note}
          </Text>
        </View>
        <SwitchPill label={panel.title} value={panel.enabled} disabled={!panel.hasOwner || busy} onChange={setEnabled} />
      </View>
      <Button variant="tinted" className="min-h-[52px]" disabled={!panel.hasOwner || busy} onPress={generate}>
        {generating ? "Se generează…" : panel.generate}
      </Button>
    </View>
  ) : undefined;

  return (
    <View className="flex-1 bg-background">
      <Stack.Screen options={{ title: "Raport pentru proprietar" }} />
      {failed ? (
        <LoadError message={failed} onRetry={() => void load()} />
      ) : !panel ? (
        <SkeletonRows className="mt-inset" count={4} />
      ) : !panel.allowed ? (
        <Empty title="Raport pentru proprietar" description={panel.note} />
      ) : (
        <FlatList
          data={panel.reports}
          keyExtractor={(report) => report.id}
          contentInsetAdjustmentBehavior="automatic"
          contentContainerStyle={[readable, { padding: space.margin, paddingBottom: insets.bottom + space.group + habiRoom }]}
          ListHeaderComponent={header}
          ListEmptyComponent={<Empty title={panel.empty} description="Primul raport apare aici după ce îl generezi." />}
          ItemSeparatorComponent={Separator}
          renderItem={({ item }) => {
            const tone = item.tone in REPORT_TONE ? REPORT_TONE[item.tone as keyof typeof REPORT_TONE] : "text-foreground";
            const open = shown === item.id;
            return (
              <View className="gap-stack rounded-card bg-card p-inset">
                <Text className="font-mb text-[17px] leading-[22px]">{item.period}</Text>
                <Text className={`font-ms text-[15px] leading-[20px] ${tone}`}>{[item.statusLabel, item.detail].filter(Boolean).join(" · ")}</Text>
                {item.problem ? <Text className="font-m text-[15px] leading-[20px] text-destructive">{item.problem}</Text> : null}
                {item.preview ? (
                  <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => setShown(open ? null : item.id)} className="min-h-[44px] justify-center active:opacity-70">
                    <Text className="font-ms text-[15px] leading-[20px] text-brass-text">{open ? "Ascunde previzualizarea" : "Previzualizare"}</Text>
                  </Pressable>
                ) : null}
                {open && item.preview ? <Text className="rounded-control bg-secondary p-inset font-m text-[15px] leading-[21px]">{item.preview}</Text> : null}
                {item.hasPdf ? (
                  <Button variant="tinted" className="min-h-[48px]" disabled={busy} onPress={() => openPdf(item)}>
                    Deschide PDF
                  </Button>
                ) : null}
                {item.canSend ? (
                  <>
                    <Button className="min-h-[48px]" disabled={busy} onPress={() => act(item, "email")}>
                      Trimite pe email
                    </Button>
                    <Button variant="tinted" className="min-h-[48px]" disabled={busy} onPress={() => onWhatsapp(item)}>
                      WhatsApp
                    </Button>
                    {sentOnWhatsapp === item.id ? (
                      <Button variant="tinted" className="min-h-[48px]" disabled={busy} onPress={() => act(item, "whatsapp")}>
                        Am trimis pe WhatsApp
                      </Button>
                    ) : null}
                    <Button variant="ghost" className="min-h-[48px]" disabled={busy} onPress={() => act(item, "skip")}>
                      Nu trimite raportul
                    </Button>
                  </>
                ) : null}
              </View>
            );
          }}
        />
      )}
    </View>
  );
}

function Separator() {
  return <View className="h-[8px]" />;
}
