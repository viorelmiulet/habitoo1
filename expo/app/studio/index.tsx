import * as Crypto from "expo-crypto";
import { Rise, useRise } from "@/components/app/Rise";
import { useFocusEffect } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { FlatList, KeyboardAvoidingView, Platform, RefreshControl, Share, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AcpChoice } from "@/components/app/AcpParts";
import { ConfirmModal, RowsSkeleton, Warning } from "@/components/app/DevelopmentParts";
import { Empty } from "@/components/app/Empty";
import { CreditsLine, PhotoChoice, StudioCard } from "@/components/app/MediaParts";
import { OwnerProblemView } from "@/components/app/OwnerProblemView";
import { WebNote } from "@/components/app/ResultParts";
import { TopBar, TopBarTitle } from "@/components/app/TopBar";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import { success } from "@/lib/haptics";
import { readable } from "@/lib/layout";
import {
  answeredRequest,
  creditsCost,
  failedRequest,
  MEDIA_POLL_MS,
  MEDIA_RUNNING_NOTE,
  type MediaRequest,
  mediaRequest,
  mediaShareText,
  runningIds,
  type Studio,
  STUDIO_CHANGE_PHOTO,
  STUDIO_DELETE,
  STUDIO_EMPTY_NOTE,
  STUDIO_EMPTY_TITLE,
  STUDIO_NEW,
  STUDIO_PHOTO_READY,
  STUDIO_PICK,
  STUDIO_RESULTS,
  STUDIO_SHOOT,
  STUDIO_STARTING,
  STUDIO_TITLE,
  STUDIO_UPLOADING,
  studioBlocker,
  type StudioItem,
  studioPayload,
  withItem,
  withoutItem,
} from "@/lib/media";
import { openMedia } from "@/lib/media-open";
import type { OwnerProblem } from "@/lib/owner-listings";
import type { PickedPhoto } from "@/lib/photo-pick";
import { problemStatus } from "@/lib/problems";
import { mediaLoadProblem, ownerActionProblem, useStore } from "@/lib/store";
import { useChrome, useThemeColors } from "@/lib/theme";

/** Studio AI: the site's three operations on a photograph from the phone, with the cost said before and the results under the form. */
export default function StudioScreen() {
  const rise = useRise();
  const { fetchStudio, startStudio, refreshStudioItem, deleteStudioItem } = useStore();
  const insets = useSafeAreaInsets();
  const colors = useThemeColors();
  const chrome = useChrome();
  const toast = useToast();
  const [studio, setStudio] = useState<Studio | null>(null);
  const [problem, setProblem] = useState<OwnerProblem | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [kind, setKind] = useState<string | null>(null);
  const [prompt, setPrompt] = useState("");
  const [photo, setPhoto] = useState<PickedPhoto | null>(null);
  const [stage, setStage] = useState<"upload" | "start" | null>(null);
  const [formProblem, setFormProblem] = useState<string | null>(null);
  const [toDelete, setToDelete] = useState<StudioItem | null>(null);
  const [deleting, setDeleting] = useState(false);
  const turn = useRef(0);
  const request = useRef<MediaRequest | null>(null);
  const seen = useRef(false);

  const load = useCallback(
    (mode: "first" | "refresh" | "quiet") => {
      const mine = ++turn.current;
      if (mode === "first") setProblem(null);
      else if (mode === "refresh") setRefreshing(true);
      fetchStudio()
        .then((answer) => {
          if (mine !== turn.current) return;
          setStudio(answer);
          setProblem(null);
        })
        .catch((error: unknown) => {
          if (mine !== turn.current) return;
          if (mode === "refresh") toast.show({ message: ownerActionProblem(error, "Rezultatele nu au putut fi reîmprospătate.") });
          else if (mode === "first") setProblem(mediaLoadProblem(error, "studio"));
        })
        .finally(() => {
          if (mine === turn.current) setRefreshing(false);
        });
    },
    [fetchStudio, toast],
  );
  useFocusEffect(
    useCallback(() => {
      load(seen.current ? "quiet" : "first");
      seen.current = true;
    }, [load]),
  );

  // While something runs, the screen asks again; the work itself goes on at the CRM, whether the app is open or not.
  const running = runningIds(studio?.items ?? []).join(",");
  useFocusEffect(
    useCallback(() => {
      if (!running) return;
      const timer = setInterval(() => {
        for (const id of running.split(",")) {
          refreshStudioItem(id)
            .then(({ item }) => {
              setStudio((was) => (was ? { ...was, items: withItem(was.items, item) } : was));
              if (!item.running) load("quiet");
            })
            .catch(() => undefined);
        }
      }, MEDIA_POLL_MS);
      return () => clearInterval(timer);
    }, [running, refreshStudioItem, load]),
  );

  const active = studio?.kinds.find((option) => option.kind === kind) ?? studio?.kinds[0] ?? null;
  const busy = stage !== null;

  const generate = () => {
    if (busy || !active) return;
    const blocker = studioBlocker(active, prompt, photo !== null);
    if (blocker) return setFormProblem(blocker);
    setFormProblem(null);
    const sent = mediaRequest(request.current, studioPayload(active.kind, prompt, active.needsPhoto ? (photo?.uri ?? null) : null), () => Crypto.randomUUID());
    request.current = sent;
    setStage("start");
    startStudio({ requestId: sent.id, kind: active.kind, prompt, photo: active.needsPhoto ? photo : null }, setStage)
      .then((answer) => {
        request.current = answeredRequest(sent);
        setStudio((was) => (was ? { ...was, items: withItem(was.items, answer.item) } : was));
        setPhoto(null);
        setPrompt("");
        success();
        toast.show({ message: answer.message });
        load("quiet");
      })
      .catch((error: unknown) => {
        request.current = failedRequest(sent, problemStatus(error) !== null);
        setFormProblem(ownerActionProblem(error, "Generarea nu a putut fi pornită. Verifică internetul și încearcă din nou."));
        load("quiet");
      })
      .finally(() => setStage(null));
  };

  const open = (url: string) => void openMedia(url).catch(() => toast.show({ message: "Rezultatul nu a putut fi deschis." }));
  const share = (item: StudioItem) => {
    if (item.outputUrl) void Share.share({ message: mediaShareText(item.kindLabel, item.outputUrl) }).catch(() => undefined);
  };
  const remove = () => {
    const item = toDelete;
    if (!item || deleting) return;
    setDeleting(true);
    deleteStudioItem(item.id)
      .then((answer) => {
        setStudio((was) => (was ? { ...was, items: withoutItem(was.items, item.id) } : was));
        toast.show({ message: answer.message });
      })
      .catch((error: unknown) => toast.show({ message: ownerActionProblem(error, "Rezultatul nu a putut fi șters.") }))
      .finally(() => {
        setDeleting(false);
        setToDelete(null);
      });
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"} className="bg-background">
      <TopBar icon="studio" title={STUDIO_TITLE}>
        <TopBarTitle>{STUDIO_TITLE}</TopBarTitle>
      </TopBar>
      {problem ? (
        <OwnerProblemView problem={problem} onRetry={() => load("first")} />
      ) : (
        <FlatList
          data={studio?.enabled ? studio.items : []}
          keyExtractor={(item) => item.id}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          contentInsetAdjustmentBehavior="never"
          contentContainerStyle={[readable, { flexGrow: 1, paddingHorizontal: 20, paddingTop: 12, paddingBottom: insets.bottom + 24 }]}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load("refresh")} tintColor={colors.mutedForeground} />}
          ListHeaderComponent={
            studio ? (
              <View className="gap-[12px] pb-[14px]">
                <Text className="font-m text-[14px] leading-[20px] text-muted-foreground">{studio.description}</Text>
                {!studio.enabled ? (
                  <Warning>{studio.message ?? "Studio AI nu este activat pentru agenția ta."}</Warning>
                ) : (
                  <>
                    <View className="gap-[12px] rounded-[20px] bg-card p-[14px]">
                      <Text accessibilityRole="header" className="font-mb text-[17px] leading-[24px] text-foreground">
                        {STUDIO_NEW}
                      </Text>
                      {studio.configuredNote ? <Warning>{studio.configuredNote}</Warning> : null}
                      <View className="gap-[8px]">
                        {studio.kinds.map((option) => (
                          <AcpChoice
                            key={option.kind}
                            label={option.label}
                            detail={creditsCost(option.cost)}
                            on={option.kind === active?.kind}
                            onPress={() => {
                              if (busy) return;
                              setKind(option.kind);
                              setFormProblem(null);
                            }}
                          />
                        ))}
                      </View>
                      {active ? <Text className="font-m text-[14px] leading-[20px] text-muted-foreground">{active.hint}</Text> : null}
                      {active?.needsPhoto ? <PhotoChoice photo={photo} onChange={(next) => { setPhoto(next); setFormProblem(null); }} disabled={busy} pickLabel={STUDIO_PICK} shootLabel={STUDIO_SHOOT} changeLabel={STUDIO_CHANGE_PHOTO} readyLabel={STUDIO_PHOTO_READY} /> : null}
                      {active ? (
                        <View className="gap-[6px]">
                          <Text className="font-ms text-[14px] leading-[20px] text-foreground">{active.promptLabel}</Text>
                          <Input
                            value={prompt}
                            onChangeText={(text) => {
                              setPrompt(text);
                              setFormProblem(null);
                            }}
                            accessibilityLabel={active.promptLabel}
                            placeholder={active.placeholder}
                            placeholderTextColor={chrome.placeholder}
                            multiline
                            maxLength={2000}
                            editable={!busy}
                            textAlignVertical="top"
                            className="min-h-[88px] bg-secondary text-[16px] leading-[22px]"
                          />
                        </View>
                      ) : null}
                      {formProblem ? (
                        <Text accessibilityRole="alert" className="font-m text-[14px] leading-[20px] text-destructive">
                          {formProblem}
                        </Text>
                      ) : null}
                      {active ? (
                        <Button className="min-h-[52px]" disabled={busy || !studio.configured} onPress={generate}>
                          {stage === "upload" ? STUDIO_UPLOADING : stage === "start" ? STUDIO_STARTING : active.button}
                        </Button>
                      ) : null}
                      <CreditsLine line={studio.credits?.line} />
                      <WebNote>{studio.note}</WebNote>
                    </View>
                    {running ? <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">{MEDIA_RUNNING_NOTE}</Text> : null}
                    <Text accessibilityRole="header" className="mt-[4px] font-mb text-[15px] leading-[21px] text-foreground">
                      {STUDIO_RESULTS}
                    </Text>
                  </>
                )}
              </View>
            ) : undefined
          }
          ListEmptyComponent={!studio ? <RowsSkeleton label="Se încarcă Studio AI" tall /> : studio.enabled ? <Empty title={STUDIO_EMPTY_TITLE} description={STUDIO_EMPTY_NOTE} /> : undefined}
          ItemSeparatorComponent={Gap}
          ListFooterComponent={
            studio?.enabled ? (
              <View className="pt-[16px]">
                <WebNote>{studio.webNote}</WebNote>
              </View>
            ) : undefined
          }
          renderItem={({ item, index }) => (
            <Rise by={rise} index={index}>
              <StudioCard item={item} onOpen={open} onShare={share} onDelete={setToDelete} />
            </Rise>
          )}
        />
      )}
      <ConfirmModal question={toDelete ? STUDIO_DELETE.question : null} warning={STUDIO_DELETE.warning} confirm={STUDIO_DELETE.confirm} busy={deleting} busyLabel="Se șterge…" onConfirm={remove} onCancel={() => setToDelete(null)} />
    </KeyboardAvoidingView>
  );
}

function Gap() {
  return <View className="h-[10px]" />;
}
