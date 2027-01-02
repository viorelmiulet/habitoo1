import AsyncStorage from "@react-native-async-storage/async-storage";
import { Stack, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Choices, Field } from "@/components/app/Choices";
import { LoadError } from "@/components/app/LoadError";
import { Photo } from "@/components/app/Photo";
import { canDraw, PromoBrowser, type PromoBrowserHandle } from "@/components/app/PromoBrowser";
import { SkeletonRows } from "@/components/app/Skeleton";
import { SwitchPill } from "@/components/app/SwitchPill";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import { useHabiRoom } from "@/lib/habi-bubble-store";
import { readable, READABLE_WIDTH } from "@/lib/layout";
import { createStudio, posterAsk, posterHeight, type PosterSettings, posterStyle, type Promotion, promoSession, shareMessage, withAvailableOptions, withSavedStyle, withTransaction } from "@/lib/promotion";
import { canShareFiles, keepFile, SHARE_MISSING, shareFiles } from "@/lib/share-files";
import { problemText, useStore } from "@/lib/store";
import { space, useThemeColors } from "@/lib/theme";

const STYLE_KEY = "habitoo:poster-style";
const TEXTS = [
  { key: "title", label: "Titlu", on: null },
  { key: "labelText", label: "Etichetă", on: "labelOn" },
  { key: "overtitleText", label: "Supratitlu", on: "overtitleOn" },
  { key: "locationText", label: "Locație", on: "locationOn" },
  { key: "priceText", label: "Preț", on: "priceOn" },
] as const;

/**
 * „Poster”: the site's own models, drawn by the site's page inside the app. The phone only keeps what the agent chose;
 * the drawing, its sizes and every default come from the CRM. Nothing is posted from here.
 */
export default function PropertyPosterScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const store = useStore();
  const toast = useToast();
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const habiRoom = useHabiRoom();
  const window = useWindowDimensions();
  const session = promoSession(id);
  const { fetchPromotion } = store;
  const [promo, setPromo] = useState<Promotion | null>(session.promo);
  const [settings, setSettings] = useState<PosterSettings | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [state, setState] = useState<"drawing" | "ready" | "failed">("drawing");
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const browser = useRef<PromoBrowserHandle>(null);
  const studio = useMemo(() => createStudio((text) => browser.current?.post(text)), []);
  useEffect(() => () => studio.close(), [studio]);

  const load = useCallback(() => {
    setFailed(null);
    (session.promo ? Promise.resolve(session.promo) : fetchPromotion(id))
      .then(async (answer) => {
        session.promo = answer;
        setPromo(answer);
        const saved = await AsyncStorage.getItem(STYLE_KEY).then((raw) => (raw ? (JSON.parse(raw) as unknown) : null)).catch(() => null);
        setSettings(withAvailableOptions(session.poster ?? withSavedStyle(answer.poster.settings, saved), answer.poster));
      })
      .catch((error: unknown) => setFailed(problemText(error, "Posterul nu a putut fi încărcat.")));
  }, [fetchPromotion, id, session]);
  useEffect(load, [load]);

  const poster = promo?.poster ?? null;
  const width = Math.min(window.width, READABLE_WIDTH) - space.margin * 2;
  const shownWidth = settings?.format === "story" ? Math.round(width * 0.62) : width;

  // One drawing per change, after the agent stops typing; a newer change makes the older answer stale.
  useEffect(() => {
    if (!poster || !settings || poster.empty || !canDraw) return;
    let live = true;
    setState("drawing");
    const timer = setTimeout(() => {
      studio
        .ask(posterAsk(poster, settings, 1080, colors.background))
        .then(() => {
          if (!live) return;
          session.poster = settings;
          setState("ready");
          setProblem(null);
        })
        .catch((error: unknown) => {
          if (!live) return;
          setState("failed");
          setProblem(error instanceof Error ? error.message : "Previzualizarea nu a putut fi creată.");
        });
    }, 300);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [poster, settings, studio, colors.background, session]);

  const update = (patch: Partial<PosterSettings>) => setSettings((now) => (now ? { ...now, ...patch } : now));

  const save = () => {
    if (!settings) return;
    AsyncStorage.setItem(STYLE_KEY, JSON.stringify(posterStyle(settings))).then(
      () => toast.show({ message: "Setările posterului au fost salvate." }),
      () => toast.show({ message: "Setările nu au putut fi salvate pe acest telefon." }),
    );
  };

  const share = async () => {
    if (!promo || busy || state !== "ready") return;
    setBusy(true);
    setProblem(null);
    try {
      const file = await studio.ask({ type: "poster-file", instagram: false, ratio: null });
      if (!file.base64) throw new Error("Posterul nu a putut fi pregătit.");
      const uri = await keepFile(file.base64, file.mime ?? "image/png", "poster-habitoo");
      const outcome = await shareFiles([uri], shareMessage("", promo.offerLink));
      if (outcome === "shared") store.logPromotionShare(id, "poster_shared");
      else if (outcome === "unavailable") setProblem("Distribuirea posterului nu este disponibilă pe acest dispozitiv.");
    } catch (error) {
      setProblem(error instanceof Error && /[ăâîșț]/i.test(error.message) ? error.message : "Posterul nu a putut fi pregătit pentru distribuire.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"} className="bg-background">
      <Stack.Screen options={{ title: "Poster" }} />
      {failed ? (
        <LoadError message={failed} onRetry={load} />
      ) : !poster || !settings ? (
        <SkeletonRows className="mt-inset" count={5} />
      ) : !canDraw ? (
        <LoadError message="Actualizează aplicația ca să creezi postere." />
      ) : poster.empty ? (
        <LoadError message={poster.empty} />
      ) : (
        <ScrollView keyboardShouldPersistTaps="handled" contentInsetAdjustmentBehavior="automatic" contentContainerStyle={[readable, { padding: space.margin, paddingBottom: insets.bottom + space.group + habiRoom, gap: space.item }]}>
          <View className="items-center">
            <View className="overflow-hidden rounded-control bg-secondary" style={{ width: shownWidth, height: posterHeight(poster, settings.format, shownWidth) }}>
              <PromoBrowser ref={browser} url={poster.pageUrl} onMessage={studio.receive} label="Previzualizarea posterului" style={{ width: shownWidth, height: posterHeight(poster, settings.format, shownWidth) }} />
            </View>
            <Text variant="caption" className="mt-inline" accessibilityLiveRegion="polite">
              {state === "drawing" ? "Se desenează…" : state === "failed" ? "Previzualizarea nu a putut fi creată." : "Acesta este posterul folosit și la postare."}
            </Text>
          </View>

          <View className="gap-stack">
            <Button className="min-h-[52px]" disabled={busy || state !== "ready" || !canShareFiles} onPress={share}>
              {busy ? "Se pregătește…" : "Distribuie posterul"}
            </Button>
            <Button variant="tinted" className="min-h-[48px]" onPress={save}>
              Salvează setările
            </Button>
          </View>
          <Text variant="caption">{canShareFiles ? "Din meniul de distribuire poți și salva posterul în telefon." : SHARE_MISSING.poster}</Text>
          {problem ? (
            <Text accessibilityRole="alert" className="font-m text-[15px] leading-[20px] text-destructive">
              {problem}
            </Text>
          ) : null}

          <Field label="Model">
            <Choices label="Model" options={poster.templates.map((t) => ({ value: t.id, label: t.label }))} value={settings.template} onChange={(template) => update({ template })} />
          </Field>
          <Field label="Format">
            <Choices label="Format" options={poster.formats.map((f) => ({ value: f.id, label: f.label }))} value={settings.format} onChange={(format) => update({ format })} />
          </Field>
          {poster.transactions.length > 0 ? (
            <Field label="Tranzacție">
              <Choices
                label="Tranzacție"
                options={poster.transactions.map((t) => ({ value: t.id, label: t.label }))}
                value={settings.transaction}
                onChange={(value) => {
                  const choice = poster.transactions.find((t) => t.id === value);
                  if (choice) setSettings((now) => (now ? withTransaction(now, choice) : now));
                }}
              />
            </Field>
          ) : null}

          <Field label="Fotografia">
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.stack }}>
              {poster.photos.map((url, i) => {
                const selected = i === settings.photoIndex;
                return (
                  <Pressable
                    key={url}
                    accessibilityRole="radio"
                    accessibilityState={{ selected }}
                    aria-checked={selected}
                    accessibilityLabel={`Fotografia ${i + 1}`}
                    onPress={() => update({ photoIndex: i })}
                    className={`h-[72px] w-[72px] overflow-hidden rounded-control border-2 active:opacity-80 ${selected ? "border-brass-text" : "border-transparent"}`}
                  >
                    <Photo url={url} flat style={{ width: "100%", height: "100%" }} />
                  </Pressable>
                );
              })}
            </ScrollView>
          </Field>

          {TEXTS.filter((field) => field.on === null || settings[field.on]).map((field) => (
            <Field key={field.key} label={field.label}>
              <Input accessibilityLabel={field.label} value={settings[field.key]} onChangeText={(value) => update({ [field.key]: value })} />
            </Field>
          ))}

          <View className="overflow-hidden rounded-card bg-card">
            {poster.options.map((option, i) => (
              <View key={option.key}>
                {i > 0 ? <View className="ml-[14px] h-[1px] bg-border" /> : null}
                <View className="min-h-[56px] flex-row items-center gap-item px-[14px] py-[6px]">
                  <View className="flex-1">
                    <Text className="font-ms text-[16px] leading-[22px]">{option.label}</Text>
                    {option.help ? <Text variant="caption">{option.help}</Text> : null}
                  </View>
                  <SwitchPill label={option.label} disabled={option.disabled} value={!option.disabled && (settings as unknown as Record<string, unknown>)[option.key] === true} onChange={(value) => update({ [option.key]: value } as Partial<PosterSettings>)} />
                </View>
              </View>
            ))}
          </View>
          {settings.stampOn ? (
            <Field label="Ștampilă">
              <Choices label="Ștampilă" options={poster.stamps.map((s) => ({ value: s.id, label: s.label }))} value={settings.stamp} onChange={(stamp) => update({ stamp })} />
            </Field>
          ) : null}
        </ScrollView>
      )}
    </KeyboardAvoidingView>
  );
}
