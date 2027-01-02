import { router, Stack, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, Share, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Choices } from "@/components/app/Choices";
import { LoadError } from "@/components/app/LoadError";
import { Photo } from "@/components/app/Photo";
import { canDraw } from "@/components/app/PromoBrowser";
import { SectionTitle } from "@/components/app/SectionTitle";
import { SkeletonRows } from "@/components/app/Skeleton";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import { useHabiRoom } from "@/lib/habi-bubble-store";
import { readable } from "@/lib/layout";
import { openMedia } from "@/lib/media-open";
import { counter, overLimit, type PromoGoogle, type Promotion, promoSession, type PromoTarget, shareMessage, togglePhoto } from "@/lib/promotion";
import { canCopy, canShareFiles, copyText, fetchPhoto, SHARE_MISSING, shareFiles } from "@/lib/share-files";
import { problemText, useStore } from "@/lib/store";
import { space } from "@/lib/theme";

const NEEDS_UPDATE = "Actualizează aplicația ca să folosești această funcție.";

/**
 * „Promovare”: the post's text for each network, the photographs that go with it, the poster, and posting on the
 * agency's connected pages. Every text, limit, right and reason is the CRM's; nothing is posted from this screen.
 */
export default function PropertyPromotionScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const store = useStore();
  const toast = useToast();
  const insets = useSafeAreaInsets();
  const habiRoom = useHabiRoom();
  const session = promoSession(id);
  const { fetchPromotion, fetchGooglePost } = store;
  const [promo, setPromo] = useState<Promotion | null>(session.promo);
  const [google, setGoogle] = useState<PromoGoogle | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [network, setNetwork] = useState("facebook");
  const [texts, setTexts] = useState<Record<string, string>>(session.texts);
  const [selected, setSelected] = useState<string[]>(session.selected ?? []);
  const [suggested, setSuggested] = useState<string | null>(null);
  const [busy, setBusy] = useState<"ai" | "share" | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const flight = useRef(false);

  const load = useCallback(() => {
    setFailed(null);
    fetchPromotion(id)
      .then((answer) => {
        session.promo = answer;
        setPromo(answer);
        // What the agent already wrote or ticked stays; only what is missing is filled from the CRM.
        setTexts((now) => {
          const next = { ...Object.fromEntries(answer.networks.map((n) => [n.id, n.text])), ...now };
          session.texts = next;
          return next;
        });
        if (session.selected === null) {
          session.selected = answer.defaultPhotoIds;
          setSelected(answer.defaultPhotoIds);
        }
        fetchGooglePost(id, answer.photos[0]?.id ?? null).then(setGoogle);
      })
      .catch((error: unknown) => {
        if (!session.promo) setFailed(problemText(error, "Promovarea nu a putut fi încărcată."));
      });
  }, [fetchPromotion, fetchGooglePost, id, session]);
  // Read again at every return to the screen, so the last post and the poster are the current ones.
  useFocusEffect(load);

  const current = promo?.networks.find((n) => n.id === network) ?? promo?.networks[0] ?? null;
  const text = current ? (texts[current.id] ?? current.text) : "";
  const setText = (value: string) => {
    if (!current) return;
    const next = { ...texts, [current.id]: value };
    session.texts = next;
    setTexts(next);
  };
  const tick = (photoId: string) => {
    if (!promo) return;
    const next = togglePhoto(selected, photoId, promo.maxPhotos);
    session.selected = next;
    setSelected(next);
  };

  const run = async (kind: "ai" | "share", work: () => Promise<void>, fallback: string) => {
    if (flight.current) return;
    flight.current = true;
    setBusy(kind);
    setProblem(null);
    try {
      await work();
    } catch (error) {
      setProblem(problemText(error, fallback));
    } finally {
      flight.current = false;
      setBusy(null);
    }
  };

  const rewrite = () =>
    run(
      "ai",
      async () => {
        if (!current) return;
        setSuggested(await store.rewritePromotionText(id, current.id as "facebook" | "instagram" | "whatsapp"));
      },
      "Textul nu a putut fi generat acum.",
    );

  const copy = async () => {
    if (!promo) return;
    toast.show({ message: (await copyText(text)) ? "Textul a fost copiat." : "Copierea nu a funcționat. Selectează manual textul." });
  };

  const share = () =>
    run(
      "share",
      async () => {
        if (!promo) return;
        const message = shareMessage(text, promo.offerLink);
        const chosen = selected.map((photoId) => promo.photos.find((p) => p.id === photoId)?.url).filter((url): url is string => Boolean(url));
        if (!canShareFiles || chosen.length === 0) {
          const shared = await Share.share({ message });
          if (shared.action !== Share.dismissedAction) store.logPromotionShare(id, "phone");
          return;
        }
        const uris: string[] = [];
        for (const [i, url] of chosen.entries()) uris.push(await fetchPhoto(url, `foto-${String(i + 1).padStart(2, "0")}`));
        // Some apps drop the text sent next to photographs, so it is also on the clipboard, as on the site.
        if (await copyText(message)) toast.show({ message: promo.copied });
        const outcome = await shareFiles(uris, message);
        if (outcome === "shared") store.logPromotionShare(id, "phone");
        else if (outcome === "unavailable") setProblem("Distribuirea fotografiilor nu este disponibilă pe acest dispozitiv.");
      },
      "Fotografiile nu au putut fi pregătite pentru distribuire.",
    );

  const openPost = (target: PromoTarget) => router.push({ pathname: "/property-post", params: { id, target } });
  const openPoster = () => {
    store.logPromotionShare(id, "poster");
    router.push({ pathname: "/property-poster", params: { id } });
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"} className="bg-background">
      <Stack.Screen options={{ title: "Promovare" }} />
      {failed ? (
        <LoadError message={failed} onRetry={load} />
      ) : !promo || !current ? (
        <SkeletonRows className="mt-inset" count={5} />
      ) : (
        <ScrollView keyboardShouldPersistTaps="handled" contentInsetAdjustmentBehavior="automatic" contentContainerStyle={[readable, { padding: space.margin, paddingBottom: insets.bottom + space.group + habiRoom, gap: space.item }]}>
          {promo.notPublic ? (
            <View accessibilityRole="alert" className="rounded-card bg-card p-inset">
              <Text className="font-mb text-[16px] leading-[22px]">{promo.notPublic}</Text>
              <Text className="mt-[2px] font-m text-[15px] leading-[20px] text-muted-foreground">Linkul ofertei nu poate fi distribuit sau postat până când oferta devine publică.</Text>
            </View>
          ) : null}

          <PromoCard title="Poster" text="Creează un poster pentru feed sau story, gata de postat." action="Creează poster" onPress={openPoster} disabled={!canDraw || Boolean(promo.poster.empty)} notes={[!canDraw ? NEEDS_UPDATE : promo.poster.empty]} />

          <PromoCard
            title={promo.facebook.title}
            text={promo.facebook.text}
            action={promo.facebook.action}
            onPress={() => openPost("facebook")}
            disabled={promo.facebook.pages.length === 0 || Boolean(promo.facebook.reason)}
            notes={[promo.facebook.reason, promo.facebook.note, promo.facebook.lastPost?.line, promo.catalog]}
            link={promo.facebook.lastPost?.url ?? null}
          />

          <PromoCard
            title={promo.instagram.title}
            text={promo.instagram.text}
            action={promo.instagram.action}
            onPress={() => openPost("instagram")}
            disabled={promo.instagram.accounts.length === 0 || Boolean(promo.instagram.reason)}
            notes={[promo.instagram.reason, promo.instagram.note, promo.instagram.lastPost?.line]}
            link={promo.instagram.lastPost?.url ?? null}
          />

          {google ? (
            <PromoCard
              title={google.title}
              text={google.text}
              action={google.actions.publish}
              onPress={() => openPost("google")}
              disabled={Boolean(google.reason)}
              notes={[google.reason, google.profile, google.postedLine ? `${google.state} · ${google.postedLine}` : google.state, google.stateNote]}
              link={google.url}
              linkLabel="Vezi pe Google"
            />
          ) : null}

          <SectionTitle className="mb-0 mt-group">Postare pe rețele sociale</SectionTitle>
          <Text className="font-m text-[15px] leading-[20px] text-muted-foreground">{promo.intro}</Text>
          <Choices label="Rețea" options={promo.networks.map((n) => ({ value: n.id, label: n.label }))} value={current.id} onChange={(value) => { setNetwork(value); setSuggested(null); }} />

          <View className="gap-inline">
            <View className="flex-row items-center justify-between">
              <Text variant="caption" className="font-ms">Text postare</Text>
              <Text variant="caption" className={overLimit(text, current.limit) ? "text-destructive" : ""} style={{ fontVariant: ["tabular-nums"] }}>{counter(text, current.limit)}</Text>
            </View>
            <Input accessibilityLabel="Text postare" multiline value={text} onChangeText={setText} textAlignVertical="top" className="min-h-[200px]" />
            {overLimit(text, current.limit) ? <Text className="font-m text-[13px] leading-[18px] text-destructive">{current.overLimit}</Text> : null}
            {current.hashtags.length > 0 ? <Text className="font-m text-[13px] leading-[18px] text-muted-foreground">{current.hashtags.join("  ")}</Text> : null}
          </View>

          <View className="gap-stack">
            {promo.rewrite ? (
              <Button variant="tinted" className="min-h-[48px]" disabled={busy !== null} onPress={rewrite}>
                {busy === "ai" ? "Se generează…" : promo.rewrite}
              </Button>
            ) : null}
            <Button variant="tinted" className="min-h-[48px]" disabled={!canCopy} onPress={copy}>
              Copiază textul
            </Button>
          </View>
          {!canCopy ? <Text variant="caption">{NEEDS_UPDATE}</Text> : null}

          {suggested ? (
            <View className="gap-item rounded-card bg-card p-inset">
              <Text variant="caption" className="font-ms">Text propus</Text>
              <Text className="font-m text-[15px] leading-[21px]">{suggested}</Text>
              <View className="flex-row gap-stack">
                <Button className="min-h-[48px] flex-1" onPress={() => { setText(suggested); setSuggested(null); }}>Aplică textul</Button>
                <Button variant="ghost" className="min-h-[48px] flex-1" onPress={() => setSuggested(null)}>Ignoră</Button>
              </View>
            </View>
          ) : null}

          <Text className="mt-stack font-mb text-[16px] leading-[22px]">{`Fotografii în postare (${selected.length}/${Math.min(promo.maxPhotos, promo.photos.length)})`}</Text>
          {promo.photos.length === 0 ? (
            <Text className="font-m text-[15px] leading-[20px] text-muted-foreground">{promo.noPhotos}</Text>
          ) : (
            <View className="flex-row flex-wrap gap-stack">
              {promo.photos.map((photo, i) => {
                const order = selected.indexOf(photo.id);
                return (
                  <Pressable
                    key={photo.id}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: order >= 0 }}
                    aria-checked={order >= 0}
                    accessibilityLabel={order >= 0 ? `Fotografia ${i + 1}, a ${order + 1}-a în postare` : `Fotografia ${i + 1}, nealeasă`}
                    onPress={() => tick(photo.id)}
                    className={`h-[84px] w-[84px] overflow-hidden rounded-control border-2 active:opacity-80 ${order >= 0 ? "border-brass-text" : "border-transparent"}`}
                    style={order >= 0 ? undefined : { opacity: 0.6 }}
                  >
                    <Photo url={photo.url} flat style={{ width: "100%", height: "100%" }} />
                    {order >= 0 ? (
                      <View className="absolute left-[4px] top-[4px] h-[22px] min-w-[22px] items-center justify-center rounded-full bg-primary px-[5px]">
                        <Text className="font-mb text-[13px] leading-[16px] text-primary-foreground">{String(order + 1)}</Text>
                      </View>
                    ) : null}
                  </Pressable>
                );
              })}
            </View>
          )}

          <Button className="min-h-[52px]" disabled={busy !== null} onPress={share}>
            {busy === "share" ? "Se pregătește…" : canShareFiles && selected.length > 0 ? "Distribuie pozele și textul" : "Distribuie textul"}
          </Button>
          <Text variant="caption">
            {canShareFiles ? "Se deschide meniul de distribuire al telefonului. De acolo poți și salva fotografiile în telefon." : SHARE_MISSING.photos}
          </Text>

          {problem ? (
            <Text accessibilityRole="alert" className="font-m text-[15px] leading-[20px] text-destructive">
              {problem}
            </Text>
          ) : null}
        </ScrollView>
      )}
    </KeyboardAvoidingView>
  );
}

function PromoCard({ title, text, action, onPress, disabled, notes, link, linkLabel }: { title: string; text: string; action: string; onPress: () => void; disabled?: boolean; notes?: (string | null | undefined)[]; link?: string | null; linkLabel?: string }) {
  const lines = (notes ?? []).filter((note): note is string => Boolean(note));
  return (
    <View className="gap-stack rounded-card bg-card p-inset">
      <View>
        <Text accessibilityRole="header" className="font-mb text-[17px] leading-[22px]">{title}</Text>
        <Text className="mt-[2px] font-m text-[15px] leading-[20px] text-muted-foreground">{text}</Text>
      </View>
      {lines.map((line) => (
        <Text key={line} className="font-ms text-[14px] leading-[19px]">{line}</Text>
      ))}
      <View className="flex-row gap-stack">
        <Button variant="tinted" className="min-h-[48px] flex-1" disabled={disabled} onPress={onPress}>{action}</Button>
        {link ? (
          <Button variant="ghost" className="min-h-[48px] flex-1" onPress={() => void openMedia(link)}>{linkLabel ?? "Vezi postarea"}</Button>
        ) : null}
      </View>
    </View>
  );
}
