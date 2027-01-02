import { router, Stack, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Choices, Field } from "@/components/app/Choices";
import { LoadError } from "@/components/app/LoadError";
import { Photo } from "@/components/app/Photo";
import { canDraw, PromoBrowser, type PromoBrowserHandle } from "@/components/app/PromoBrowser";
import { SkeletonRows } from "@/components/app/Skeleton";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import { useHabiRoom } from "@/lib/habi-bubble-store";
import { readable } from "@/lib/layout";
import {
  counter,
  createStudio,
  type FacebookKind,
  facebookMissing,
  facebookRequest,
  googleRequest,
  instagramHasCaption,
  instagramHasRatio,
  type InstagramKind,
  instagramMissing,
  instagramPhotoIds,
  instagramRequest,
  posterAsk,
  type PromoGoogle,
  type Promotion,
  promoSession,
  type PromoTarget,
} from "@/lib/promotion";
import { keepFile } from "@/lib/share-files";
import { problemText, useStore } from "@/lib/store";
import { space, useThemeColors } from "@/lib/theme";

const TITLES: Record<PromoTarget, string> = { facebook: "Postează pe Facebook", instagram: "Postează pe Instagram", google: "Google" };

/**
 * Posting on the agency's Facebook page, Instagram account or Google profile. The button only asks; the post leaves
 * after the agent answers the question, and the CRM refuses a request that does not carry that answer.
 */
export default function PropertyPostScreen() {
  const params = useLocalSearchParams<{ id: string; target?: string }>();
  const id = params.id;
  const target: PromoTarget = params.target === "instagram" ? "instagram" : params.target === "google" ? "google" : "facebook";
  const store = useStore();
  const toast = useToast();
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const habiRoom = useHabiRoom();
  const session = promoSession(id);
  const { fetchPromotion, fetchGooglePost } = store;
  const [promo, setPromo] = useState<Promotion | null>(session.promo);
  const [google, setGoogle] = useState<PromoGoogle | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [where, setWhere] = useState<string | null>(null);
  const [kind, setKind] = useState<string>(target === "instagram" ? "ig_poster" : "photos");
  const [ratio, setRatio] = useState("4:5");
  const [text, setText] = useState("");
  const [cta, setCta] = useState("learn_more");
  const [imageId, setImageId] = useState<string | null>(null);
  const [asking, setAsking] = useState<"post" | "remove" | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const flight = useRef(false);
  const browser = useRef<PromoBrowserHandle>(null);
  const studio = useMemo(() => createStudio((message) => browser.current?.post(message)), []);
  useEffect(() => () => studio.close(), [studio]);

  const load = useCallback(() => {
    setFailed(null);
    (session.promo ? Promise.resolve(session.promo) : fetchPromotion(id))
      .then(async (answer) => {
        session.promo = answer;
        setPromo(answer);
        if (target === "facebook") {
          setWhere(answer.facebook.defaultPageId);
          setText(session.texts["facebook"] ?? answer.networks.find((n) => n.id === "facebook")?.text ?? "");
        } else if (target === "instagram") {
          setWhere(answer.instagram.accounts[0]?.id ?? null);
          setText(answer.instagram.caption);
        } else {
          const card = await fetchGooglePost(id, answer.photos[0]?.id ?? null);
          if (!card) throw new Error("google");
          setGoogle(card);
          setText(card.draft.text);
          setCta(card.draft.cta);
          setImageId(card.draft.imageId);
        }
      })
      .catch((error: unknown) => setFailed(target === "google" ? "Postarea pe Google nu este disponibilă acum." : problemText(error, "Postarea nu a putut fi pregătită.")));
  }, [fetchPromotion, fetchGooglePost, id, session, target]);
  useEffect(load, [load]);

  const selected = session.selected ?? promo?.defaultPhotoIds ?? [];
  const have = { photos: selected.length, poster: session.poster !== null };
  const missing = !promo
    ? null
    : target === "facebook"
      ? (promo.facebook.reason ?? facebookMissing(kind, have, where))
      : target === "instagram"
        ? (promo.instagram.reason ?? instagramMissing(kind, have, promo.instagram, where))
        : (google?.reason ?? (!imageId ? "Alege fotografia." : null));
  const needsPoster = missing === "Creează întâi posterul.";
  const name =
    target === "facebook" ? (promo?.facebook.pages.find((p) => p.id === where)?.name ?? "") : target === "instagram" ? (promo?.instagram.accounts.find((a) => a.id === where)?.name ?? "") : "profilul Google al agenției";

  const run = async (work: () => Promise<void>) => {
    if (flight.current) return;
    flight.current = true;
    setBusy(true);
    setProblem(null);
    try {
      await work();
    } catch (error) {
      setProblem(problemText(error, "Postarea nu a reușit. Încearcă din nou."));
    } finally {
      flight.current = false;
      setBusy(false);
    }
  };

  /** The poster, drawn again by the site's page from what the agent chose, then sent to the address the CRM prepared. */
  const posterFile = async (instagram: boolean, crop: string | null) => {
    if (!promo || !session.poster) throw new Error("Creează întâi posterul.");
    await studio.ask(posterAsk(promo.poster, session.poster, 1080, colors.background));
    const file = await studio.ask({ type: "poster-file", instagram, ratio: crop });
    const uri = await keepFile(file.base64 ?? "", file.mime ?? "image/png", "postare-poster");
    return store.sendPromotionFile(id, uri, instagram ? "jpeg" : "png");
  };

  const post = () =>
    run(async () => {
      if (!promo || !where) return;
      if (target === "facebook") {
        const file = kind === "poster" ? await posterFile(false, null) : null;
        const ask = facebookRequest(id, { pageId: where, kind: kind as FacebookKind, message: text, photoIds: selected.slice(0, promo.facebook.maxPhotos), file }, true);
        if (!ask) return;
        const done = await store.postToFacebook(ask);
        toast.show({ message: done.message });
      } else {
        const files: string[] = [];
        const crop = instagramHasRatio(kind) ? ratio : null;
        const photoIds = instagramPhotoIds(kind, selected, promo.instagram);
        if (photoIds.length === 0) files.push(await posterFile(true, crop));
        for (const [i, photoId] of photoIds.entries()) {
          const url = promo.photos.find((p) => p.id === photoId)?.url;
          if (!url) continue;
          const image = await studio.ask({ type: "photo-jpeg", url, ratio: crop });
          files.push(await store.sendPromotionFile(id, await keepFile(image.base64 ?? "", "image/jpeg", `postare-foto-${i + 1}`), "jpeg"));
        }
        const ask = instagramRequest(id, { accountId: where, kind: kind as InstagramKind, text: instagramHasCaption(kind) ? text : "", files }, true);
        if (!ask) return;
        const done = await store.postToInstagram(ask);
        toast.show({ message: done.message });
      }
      setAsking(null);
      router.back();
    });

  const postGoogle = () =>
    run(async () => {
      if (!google) return;
      const ask = googleRequest(id, { text, cta, imageId, edit: google.posted }, true);
      if (!ask) return;
      const next = await store.postToGoogle(ask);
      setAsking(null);
      toast.show({ message: google.posted ? "Modificările au fost trimise la Google." : "Postarea a fost trimisă la Google." });
      if (next) setGoogle(next);
      router.back();
    });

  const removeGoogle = () =>
    run(async () => {
      await store.deleteGooglePost(id, true);
      setAsking(null);
      toast.show({ message: "Postarea a fost ștearsă de pe Google." });
      router.back();
    });

  const sheet = target === "facebook" ? promo?.facebook.sheet : target === "instagram" ? promo?.instagram.sheet : null;
  const confirmLabel = target === "google" ? (google?.actions.confirm ?? "") : (sheet?.confirm ?? "");
  const warning = target === "google" ? (google?.actions.warning ?? "") : (sheet?.warning ?? "");
  const ready = Boolean(promo) && (target !== "google" || google !== null);
  const needsBrowser = target !== "google" && canDraw && promo !== null;

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"} className="bg-background">
      <Stack.Screen options={{ title: TITLES[target] }} />
      {failed ? (
        <LoadError message={failed} onRetry={load} />
      ) : !ready || !promo ? (
        <SkeletonRows className="mt-inset" count={5} />
      ) : (
        <ScrollView keyboardShouldPersistTaps="handled" contentInsetAdjustmentBehavior="automatic" contentContainerStyle={[readable, { padding: space.margin, paddingBottom: insets.bottom + space.group + habiRoom, gap: space.item }]}>
          {target === "facebook" ? (
            <>
              <Field label="Pagina">
                <Choices label="Pagina" options={promo.facebook.pages.map((p) => ({ value: p.id, label: p.name }))} value={where} onChange={setWhere} />
              </Field>
              <Field label="Ce postezi">
                <Choices label="Ce postezi" options={promo.facebook.kinds.map((k) => ({ value: k.id, label: k.label }))} value={kind} onChange={setKind} />
              </Field>
            </>
          ) : null}
          {target === "instagram" ? (
            <>
              <Field label="Contul">
                <Choices label="Contul" options={promo.instagram.accounts.map((a) => ({ value: a.id, label: a.name }))} value={where} onChange={setWhere} />
              </Field>
              <Field label="Ce postezi">
                <Choices label="Ce postezi" options={promo.instagram.kinds.map((k) => ({ value: k.id, label: k.label }))} value={kind} onChange={setKind} />
              </Field>
              {instagramHasRatio(kind) ? (
                <Field label="Formatul pozelor">
                  <Choices label="Formatul pozelor" options={promo.instagram.ratios.map((r) => ({ value: r.id, label: r.label }))} value={ratio} onChange={setRatio} />
                </Field>
              ) : null}
            </>
          ) : null}
          {target === "google" && google ? (
            <>
              {google.profile ? <Text className="font-ms text-[15px] leading-[20px]">{google.profile}</Text> : null}
              <Text variant="caption">{google.postedLine ? `${google.state} · ${google.postedLine}` : google.state}</Text>
              <Field label="Fotografia">
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.stack }}>
                  {promo.photos.map((photo, i) => {
                    const chosen = photo.id === imageId;
                    return (
                      <Pressable key={photo.id} accessibilityRole="radio" accessibilityState={{ selected: chosen }} aria-checked={chosen} accessibilityLabel={`Fotografia ${i + 1}`} onPress={() => setImageId(photo.id)} className={`h-[72px] w-[72px] overflow-hidden rounded-control border-2 active:opacity-80 ${chosen ? "border-brass-text" : "border-transparent"}`}>
                        <Photo url={photo.url} flat style={{ width: "100%", height: "100%" }} />
                      </Pressable>
                    );
                  })}
                </ScrollView>
              </Field>
              <Field label="Butonul din postare">
                <Choices label="Butonul din postare" options={google.ctas.map((c) => ({ value: c.id, label: c.label }))} value={cta} onChange={setCta} />
              </Field>
              <Text variant="caption">{google.ctas.find((c) => c.id === cta)?.hint ?? ""}</Text>
            </>
          ) : null}

          {target !== "instagram" || instagramHasCaption(kind) ? (
            <View className="gap-inline">
              <View className="flex-row items-center justify-between">
                <Text variant="caption" className="font-ms">{target === "instagram" ? "Descrierea" : "Text"}</Text>
                {target !== "facebook" ? (
                  <Text variant="caption" style={{ fontVariant: ["tabular-nums"] }}>{counter(text, target === "google" ? (google?.max ?? 1500) : promo.instagram.captionMax)}</Text>
                ) : null}
              </View>
              <Input accessibilityLabel={target === "instagram" ? "Descrierea" : "Text"} multiline value={text} onChangeText={setText} editable={!busy} textAlignVertical="top" className="min-h-[170px]" />
              <Text variant="caption">{target === "facebook" ? promo.facebook.linkNote : target === "instagram" ? promo.instagram.captionNote : ""}</Text>
            </View>
          ) : null}

          {target !== "google" && !missing ? (
            <Text variant="caption">
              {kind === "photos" || kind === "ig_album" ? `${target === "facebook" ? Math.min(selected.length, promo.facebook.maxPhotos) : instagramPhotoIds(kind, selected, promo.instagram).length} poze alese în „Promovare”.` : kind === "ig_photo" ? "Prima poză aleasă în „Promovare”." : kind === "link" ? "Se postează textul și linkul ofertei." : "Se postează posterul creat în „Poster”."}
            </Text>
          ) : null}
          {missing ? <Text className="font-ms text-[15px] leading-[20px] text-destructive">{missing}</Text> : null}
          {needsPoster ? (
            <Button variant="tinted" className="min-h-[48px]" onPress={() => router.push({ pathname: "/property-poster", params: { id } })}>
              Creează poster
            </Button>
          ) : null}
          {target !== "google" && !canDraw && (kind === "poster" || target === "instagram") ? <Text variant="caption">Actualizează aplicația ca să postezi posterul sau pe Instagram.</Text> : null}

          {asking === null ? (
            <>
              <Button className="min-h-[52px]" disabled={busy || Boolean(missing) || (target !== "google" && !canDraw && (kind === "poster" || target === "instagram"))} onPress={() => { setProblem(null); setAsking("post"); }}>
                {confirmLabel}
              </Button>
              {target === "google" && google?.actions.remove ? (
                <Button variant="ghost" className="min-h-[48px]" disabled={busy} onPress={() => setAsking("remove")}>
                  {google.actions.remove}
                </Button>
              ) : null}
            </>
          ) : (
            <View accessibilityRole="alert" className="gap-item rounded-card bg-card p-inset">
              <Text accessibilityRole="header" className="font-mb text-[17px] leading-[22px]">
                {asking === "remove" ? (google?.actions.removeQuestion ?? "") : target === "google" ? (google?.posted ? "Trimiți modificările la Google?" : "Publici acum pe profilul Google al agenției?") : `Postezi acum pe ${name}?`}
              </Text>
              <Text className="font-m text-[15px] leading-[21px]">{asking === "remove" ? "Postarea dispare de pe profilul agenției." : warning}</Text>
              <View className="flex-row gap-stack">
                <Button className="min-h-[48px] flex-1" disabled={busy} onPress={asking === "remove" ? removeGoogle : target === "google" ? postGoogle : post}>
                  {busy ? "Se trimite…" : asking === "remove" ? "Da, șterge" : target === "google" ? confirmLabel : "Da, publică"}
                </Button>
                <Button variant="ghost" className="min-h-[48px] flex-1" disabled={busy} onPress={() => setAsking(null)}>
                  Renunță
                </Button>
              </View>
            </View>
          )}

          {problem ? (
            <Text accessibilityRole="alert" className="font-m text-[15px] leading-[20px] text-destructive">
              {problem}
            </Text>
          ) : null}
          {needsBrowser ? (
            <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ height: 1, width: 1, opacity: 0, overflow: "hidden" }}>
              <PromoBrowser ref={browser} url={promo.poster.pageUrl} onMessage={studio.receive} style={{ width: 320, height: 320 }} />
            </View>
          ) : null}
        </ScrollView>
      )}
    </KeyboardAvoidingView>
  );
}
