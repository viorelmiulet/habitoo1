import { router, Stack, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { FlatList, KeyboardAvoidingView, Linking, Modal, Platform, Pressable, RefreshControl, ScrollView, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Icon } from "@/components/app/Icon";
import { LoadError } from "@/components/app/LoadError";
import { DateField } from "@/components/native";
import { PortalLogos } from "@/components/app/PortalLogos";
import { SwitchPill } from "@/components/app/SwitchPill";
import { PortalSearchEmpty, PortalSearchField } from "@/components/app/PortalSearch";
import { SkeletonRows } from "@/components/app/Skeleton";
import { Empty } from "@/components/app/Empty";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { useToast, ToastHost } from "@/components/ui/Toast";
import { success, tick } from "@/lib/haptics";
import { readable } from "@/lib/layout";
import { extraChecks, type Portal, portalActiveLine, portalAnnouncement, portalChecks, portalGrid, portalInitials, portalLock, portalLogos, portalPending, portalPendingLine, portalSlots, portalStateView, portalTicked, portalToggle, type PropertyPortals, type PublishingExtra, publishingExtras, publishSummary } from "@/lib/listing";
import { scheduleInput, scheduleOffer, scheduleStart } from "@/lib/portal-hub";
import { searchPortals } from "@/lib/portal-search";
import { problemText, useStore } from "@/lib/store";
import { brand, space, useThemeColors, useWaitingTones } from "@/lib/theme";
import { cn } from "@/lib/utils";

const TONE_CLASS = { good: "text-brass-text", waiting: "text-foreground", bad: "text-destructive", quiet: "text-muted-foreground" } as const;

/** The site's Publicare tab: tick the portals, then "Publică" sends the listing to them in the background. */
export default function PropertyPortalsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const store = useStore();
  const toast = useToast();
  const insets = useSafeAreaInsets();
  const colors = useThemeColors();
  const { fetchPropertyPortals } = store;

  const [data, setData] = useState<PropertyPortals | null>(null);
  const [loadProblem, setLoadProblem] = useState<string | null>(null);
  const [changed, setChanged] = useState<Record<string, boolean>>({});
  const [refused, setRefused] = useState<string[]>([]);
  const [notes, setNotes] = useState<string[]>([]);
  const [problem, setProblem] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [details, setDetails] = useState<{ name: string; text: string; bad: boolean } | null>(null);
  const [query, setQuery] = useState("");
  // MB3: the scheduled publication, „Publică acum”, „Retrimite” and Storia's automatic renewal, each one operation.
  const [planning, setPlanning] = useState<{ portal: Portal; at: Date } | null>(null);
  const [acting, setActing] = useState<string | null>(null);
  const viewport = useWindowDimensions();
  const grid = portalGrid(viewport.width, viewport.fontScale);
  const waiting = useWaitingTones();
  const toneColor = { good: waiting.green.icon, waiting: colors.brassText, bad: colors.destructive, quiet: colors.mutedForeground } as const;

  const load = useCallback(
    (quiet: boolean) => {
      if (!quiet) setLoadProblem(null);
      return fetchPropertyPortals(id)
        .then((answer) => {
          setData(answer);
          setLoadProblem(null);
        })
        .catch((error: unknown) => {
          if (!quiet) setLoadProblem(problemText(error, "Portalurile nu au putut fi încărcate."));
        });
    },
    [id, fetchPropertyPortals],
  );

  useEffect(() => {
    void load(false);
  }, [load]);

  const portals = data?.portals ?? [];
  const checks = portalChecks(portals, changed);
  const anyTicked = checks.some((check) => check.enabled);
  // Catalog Facebook, the agency's site and Colaborare Habitoo come first, as on the site; only their changed ticks are sent.
  const extras = publishingExtras(data);
  const extraChanges = extraChecks(extras, changed);
  const rows: (Portal | PublishingExtra)[] = [...extras, ...portals];
  // MA1: the search only hides cards; `checks` and `extraChanges` above are built from the whole list.
  const search = searchPortals(rows, query, portals.length);
  const anyChange = extraChanges.length > 0 || portals.some((portal) => portalTicked(portal, changed) !== portal.selected);
  const pendingLine = portalPendingLine(portalPending(portals, changed, extras));
  const stopped = anyTicked ? (data?.blocked ?? data?.missing ?? null) : null;

  const publish = () => {
    if (sending || !data) return;
    setSending(true);
    setProblem(null);
    setRefused([]);
    setNotes([]);
    store
      .publishProperty(id, checks, extraChanges)
      .then(async (answer) => {
        const summary = publishSummary(answer.results, answer.extras);
        setRefused(summary.refused);
        setNotes(summary.notes);
        setChanged({});
        if (answer.results.some((result) => result.queued) || answer.extras.some((extra) => extra.saved)) success();
        toast.show({ message: summary.message });
        await load(true);
      })
      .catch((error: unknown) => setProblem(problemText(error, "Anunțul nu a putut fi trimis. Verifică internetul și încearcă din nou.")))
      .finally(() => setSending(false));
  };

  const act = (key: string, run: () => Promise<{ done?: boolean; message: string }>, fallback: string) => {
    if (acting) return;
    setActing(key);
    setProblem(null);
    run()
      .then(async (answer) => {
        if (answer.done === false) toast.error(answer.message);
        else {
          success();
          toast.show({ message: answer.message });
        }
        setPlanning(null);
        await load(true);
      })
      .catch((error: unknown) => toast.error(problemText(error, fallback)))
      .finally(() => setActing(null));
  };

  const card = (portal: Portal | PublishingExtra) => {
    // A changed tick on one of the first three cards says when it takes effect, as on the site.
    const explained = "note" in portal ? (portalTicked(portal, changed) !== portal.selected ? "Se aplică la următoarea apăsare pe „Publică”." : portal.note) : null;
    const initials = "initials" in portal && portal.initials ? portal.initials : portalInitials(portal.name);
    const ticked = portalTicked(portal, changed);
    const lock = portalLock(portal);
    const offer = "note" in portal ? null : scheduleOffer(portal, data?.scheduling);
    const resend = "note" in portal ? null : (portal.resend ?? null);
    const { label, tone } = portalStateView(portal);
    const slots = portalSlots(portal);
    const note = portal.error ?? portal.warning;
    return (
      <View
        className={cn("rounded-card bg-card", !portal.configured && !ticked ? "opacity-60" : "")}
        style={{ width: grid.card, borderWidth: ticked ? 2 : 1, borderColor: ticked ? brand.brass : colors.border, padding: ticked ? 11 : 12 }}
      >
        <Pressable
          accessibilityRole="checkbox"
          accessibilityLabel={portalAnnouncement(portal, ticked)}
          accessibilityState={{ checked: ticked, disabled: sending || lock !== null }}
          aria-checked={ticked}
          disabled={sending || lock !== null}
          className="min-h-[44px] flex-1 gap-stack active:opacity-70"
          onPress={() => {
            const next = portalToggle(portal, changed);
            if (!next) return;
            tick();
            setChanged(next);
            setProblem(null);
          }}
        >
          <View className="flex-row items-start justify-between gap-stack">
            <PortalLogos logos={portalLogos(portal)} initials={initials} />
            {!portal.configured || (lock && !ticked) ? null : (
              <View
                className={cn("h-[26px] w-[26px] items-center justify-center rounded-full", lock ? "opacity-40" : "")}
                style={ticked ? { backgroundColor: brand.brass } : { borderWidth: 1.5, borderColor: colors.mutedForeground }}
              >
                {ticked ? <Icon name="check" size={16} weight={2.4} color={brand.navy} /> : null}
              </View>
            )}
          </View>
          <Text className="font-mb text-[16px] leading-[21px]">{portal.name}</Text>
          <View className="flex-row items-center gap-[6px]">
            <View className="h-[8px] w-[8px] rounded-full" style={{ backgroundColor: toneColor[tone] }} />
            <Text className={cn("flex-1 font-ms text-[14px] leading-[19px]", TONE_CLASS[tone])}>{label}</Text>
          </View>
          {slots ? <Text variant="caption" className="text-[14px] leading-[19px]">{slots}</Text> : null}
          {explained ? <Text variant="caption" className="text-[14px] leading-[19px]">{explained}</Text> : null}
          {offer?.line ? <Text className="font-ms text-[14px] leading-[19px] text-brass-text">{offer.line}</Text> : lock ? <Text variant="caption" className="text-[14px] leading-[19px]">{lock}</Text> : null}
          {note ? (
            <Text numberOfLines={2} className={cn("font-m text-[14px] leading-[19px]", portal.error ? "text-destructive" : "text-muted-foreground")}>
              {note}
            </Text>
          ) : null}
        </Pressable>
        {note ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Detalii despre ${portal.name}`}
            className="min-h-[44px] min-w-[44px] justify-center self-start active:opacity-60"
            onPress={() => setDetails({ name: portal.name, text: note, bad: portal.error !== null })}
          >
            <Text className="font-ms text-[15px] leading-[20px] text-brass-text">Detalii</Text>
          </Pressable>
        ) : null}
        {offer && (offer.create || offer.change) && !("note" in portal) ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${offer.create ?? offer.change}, ${portal.name}`}
            disabled={acting !== null}
            className="min-h-[44px] min-w-[44px] justify-center self-start active:opacity-60"
            onPress={() => {
              const at = scheduleStart(portal, data?.scheduling);
              if (at) setPlanning({ portal, at });
            }}
          >
            <Text className="font-ms text-[15px] leading-[20px] text-brass-text">{offer.create ?? offer.change}</Text>
          </Pressable>
        ) : null}
        {offer?.publishNow ? (
          <Pressable accessibilityRole="button" accessibilityLabel={`${offer.publishNow}, ${portal.name}`} disabled={acting !== null} className="min-h-[44px] min-w-[44px] justify-center self-start active:opacity-60" onPress={() => act(`now:${portal.id}`, () => store.sendPortal(id, portal.id, "publish_now"), "Anunțul nu a putut fi trimis. Încearcă din nou.")}>
            <Text className="font-ms text-[15px] leading-[20px] text-brass-text">{acting === `now:${portal.id}` ? "Se trimite…" : offer.publishNow}</Text>
          </Pressable>
        ) : null}
        {offer?.cancel ? (
          <Pressable accessibilityRole="button" accessibilityLabel={`${offer.cancel}, ${portal.name}`} disabled={acting !== null} className="min-h-[44px] min-w-[44px] justify-center self-start active:opacity-60" onPress={() => act(`cancel:${portal.id}`, () => store.cancelPortalSchedule(id, portal.id), "Programarea nu a putut fi anulată. Încearcă din nou.")}>
            <Text className="font-ms text-[15px] leading-[20px] text-destructive">{acting === `cancel:${portal.id}` ? "Se anulează…" : offer.cancel}</Text>
          </Pressable>
        ) : null}
        {resend ? (
          <Pressable accessibilityRole="button" accessibilityLabel={`${resend}, ${portal.name}`} disabled={acting !== null || sending} className="min-h-[44px] min-w-[44px] justify-center self-start active:opacity-60" onPress={() => act(`resend:${portal.id}`, () => store.sendPortal(id, portal.id, "resend"), "Anunțul nu a putut fi retrimis. Încearcă din nou.")}>
            <Text className="font-ms text-[15px] leading-[20px] text-brass-text">{acting === `resend:${portal.id}` ? "Se trimite…" : resend}</Text>
          </Pressable>
        ) : null}
        {portal.id === "storia" && data?.storiaRenew ? (
          <View className="gap-[2px] pt-[4px]">
            <View className="min-h-[44px] flex-row items-center justify-between gap-[8px]">
              <Text className="flex-1 font-ms text-[14px] leading-[19px] text-foreground">{data.storiaRenew.label}</Text>
              <SwitchPill label={`${data.storiaRenew.label} Storia`} value={data.storiaRenew.value} disabled={acting !== null} onChange={(next) => act("renew", () => store.setStoriaRenew(id, next), "Prelungirea automată nu a putut fi salvată.")} />
            </View>
            <Text variant="caption" className="text-[13px] leading-[18px]">{data.storiaRenew.note}</Text>
            {data.storiaRenew.reset ? (
              <Pressable accessibilityRole="button" disabled={acting !== null} className="min-h-[44px] justify-center self-start active:opacity-60" onPress={() => act("renew", () => store.setStoriaRenew(id, null), "Prelungirea automată nu a putut fi salvată.")}>
                <Text className="font-ms text-[14px] leading-[19px] text-brass-text">{data.storiaRenew.reset}</Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}
        {portal.publicUrl ? (
          <Pressable
            accessibilityRole="link"
            accessibilityLabel={`Vezi anunțul pe ${portal.name}`}
            className="min-h-[44px] min-w-[44px] justify-center self-start active:opacity-60"
            onPress={() => void Linking.openURL(portal.publicUrl ?? "").catch(() => undefined)}
          >
            <Text className="font-ms text-[15px] leading-[20px] text-brass-text">Vezi anunțul</Text>
          </Pressable>
        ) : null}
      </View>
    );
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"} className="bg-background">
      <Stack.Screen options={{ title: "Publicare" }} />
      <FlatList
        data={search.visible}
        keyboardShouldPersistTaps="handled"
        key={grid.columns}
        numColumns={grid.columns}
        columnWrapperStyle={grid.columns > 1 ? { gap: grid.gap } : undefined}
        keyExtractor={(portal) => portal.id}
        contentInsetAdjustmentBehavior="automatic"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              void load(true).finally(() => setRefreshing(false));
            }}
          />
        }
        contentContainerStyle={{ width: "100%", maxWidth: grid.content, alignSelf: "center", padding: grid.margin, paddingBottom: insets.bottom + space.group, flexGrow: 1, gap: grid.gap }}
        ListHeaderComponent={
          <View className="gap-item">
            {data && rows.length > 0 ? <Text className="font-ms text-[15px] leading-[20px] text-foreground">{portalActiveLine(portals, extras)}</Text> : null}
            {data && rows.length > 0 ? <Text variant="caption" className="text-[15px] leading-[20px]">Bifează portalurile, apoi apasă „Publică”. Un portal debifat retrage anunțul de acolo.</Text> : null}
            {data && search.shown ? <PortalSearchField value={query} onChange={setQuery} /> : null}
            {loadProblem ? (
              <View className="-mx-margin">
                <LoadError message={loadProblem} onRetry={() => void load(false)} />
              </View>
            ) : null}
            {!data && !loadProblem ? <SkeletonRows count={4} /> : undefined}
          </View>
        }
        ListEmptyComponent={
          !data ? undefined : search.empty ? <PortalSearchEmpty onReset={() => setQuery("")} /> : <Empty title="Niciun portal activat" description="Portalurile agenției se activează și se conectează din Setări, pe site. Apoi apar aici." />
        }
        renderItem={({ item }) => card(item)}
        ListFooterComponent={
          data && rows.length > 0 ? (
            <View className="gap-item pt-stack" style={readable}>
              {stopped ? <Text className="font-m text-[15px] leading-[20px] text-destructive">{stopped}</Text> : null}
              {problem ? <Text className="font-m text-[15px] leading-[20px] text-destructive">{problem}</Text> : null}
              {refused.map((message) => (
                <Text key={message} className="font-m text-[15px] leading-[20px] text-destructive">
                  {message}
                </Text>
              ))}
              {notes.map((message) => (
                <Text key={message} className="font-m text-[15px] leading-[20px] text-foreground">
                  {message}
                </Text>
              ))}
              {pendingLine ? <Text variant="caption" className="text-center text-[15px] leading-[20px]">{pendingLine}</Text> : null}
              <Button className="min-h-[52px]" onPress={publish} disabled={sending || stopped !== null || (!anyTicked && !anyChange)}>
                {sending ? "Se trimite…" : anyTicked ? "Publică" : portals.some((portal) => portalTicked(portal, changed) !== portal.selected) || extraChanges.length === 0 ? "Retrage de pe portaluri" : "Salvează"}
              </Button>
              <Text variant="caption" className="text-center">
                Trimiterea continuă în fundal. Trage în jos ca să vezi starea nouă.
              </Text>
              <Button variant="ghost" className="min-h-[48px]" onPress={() => router.push("/portal-republish")}>
                Republică anunțurile
              </Button>
            </View>
          ) : undefined
        }
      />
      <Modal visible={planning !== null} transparent animationType="fade" onRequestClose={() => setPlanning(null)}>
        <View className="flex-1 items-center justify-center p-margin">
          <Pressable accessibilityRole="button" accessibilityLabel="Renunță" className="absolute bottom-0 left-0 right-0 top-0 bg-black/50 dark:bg-black/60" onPress={() => setPlanning(null)} />
          <View accessibilityViewIsModal className="w-full gap-item rounded-card bg-card p-inset" style={{ maxWidth: 480 }}>
            <Text accessibilityRole="header" className="font-mb text-[19px] leading-[25px]">
              {`${data?.scheduling?.button ?? "Publicare programată"} — ${planning?.portal.name ?? ""}`}
            </Text>
            <Text variant="caption" className="text-[14px] leading-[19px]">{data?.scheduling?.note ?? ""}</Text>
            {planning ? (
              <View className="rounded-card bg-secondary px-inset py-stack">
                <DateField label="Data" value={planning.at} onChange={(at) => setPlanning((was) => (was ? { ...was, at } : was))} />
                <View className="my-stack h-hairline bg-border" />
                <DateField label="Ora" value={planning.at} onChange={(at) => setPlanning((was) => (was ? { ...was, at } : was))} mode="time" />
              </View>
            ) : null}
            <Button
              className="min-h-[48px]"
              disabled={acting !== null}
              onPress={() => (planning ? act(`plan:${planning.portal.id}`, () => store.schedulePortal(id, planning.portal.id, scheduleInput(planning.at)), "Programarea nu a putut fi salvată. Încearcă din nou.") : undefined)}
            >
              {acting?.startsWith("plan:") ? "Se programează…" : (data?.scheduling?.save ?? "Programează")}
            </Button>
            <Button variant="tinted" className="min-h-[48px]" disabled={acting !== null} onPress={() => setPlanning(null)}>
              Renunță
            </Button>
          </View>
        </View>
        <ToastHost edge="top" open={planning !== null} />
      </Modal>
      <Modal visible={details !== null} transparent animationType="fade" onRequestClose={() => setDetails(null)}>
        <View className="flex-1 items-center justify-center p-margin">
          <Pressable accessibilityRole="button" accessibilityLabel="Închide" className="absolute bottom-0 left-0 right-0 top-0 bg-black/50 dark:bg-black/60" onPress={() => setDetails(null)} />
          <View accessibilityViewIsModal className="max-h-[80%] w-full gap-item rounded-card bg-card p-inset" style={{ maxWidth: 480 }}>
            <Text accessibilityRole="header" className="font-mb text-[19px] leading-[25px]">
              {details?.name}
            </Text>
            <ScrollView className="shrink">
              <Text selectable className={cn("font-m text-[16px] leading-[23px]", details?.bad ? "text-destructive" : "text-foreground")}>
                {details?.text}
              </Text>
            </ScrollView>
            <Button variant="tinted" onPress={() => setDetails(null)}>
              Închide
            </Button>
          </View>
        </View>
        {/* Deasupra acestei ferestre, ca mesajele să nu rămână ascunse sub ea. */}
        <ToastHost edge="top" open={details !== null} />
      </Modal>
    </KeyboardAvoidingView>
  );
}
