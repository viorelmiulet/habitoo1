import * as Crypto from "expo-crypto";
import { Rise, useRise } from "@/components/app/Rise";
import { useFocusEffect } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { FlatList, type FlatList as FlatListType, RefreshControl, Share, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ConfirmModal, RowsSkeleton, Warning } from "@/components/app/DevelopmentParts";
import { CreditsLine, PhotoChoice, PlanResult, PlanRow } from "@/components/app/MediaParts";
import { OwnerProblemView } from "@/components/app/OwnerProblemView";
import { WebNote } from "@/components/app/ResultParts";
import { TopBar, TopBarTitle } from "@/components/app/TopBar";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import { success } from "@/lib/haptics";
import { readable } from "@/lib/layout";
import {
  answeredRequest,
  failedRequest,
  FLOOR_PLAN_CHANGE,
  FLOOR_PLAN_EMPTY,
  FLOOR_PLAN_GENERATING,
  FLOOR_PLAN_HISTORY,
  FLOOR_PLAN_NEW,
  FLOOR_PLAN_NO_SKETCH,
  FLOOR_PLAN_PICK,
  FLOOR_PLAN_RESULT,
  FLOOR_PLAN_SHOOT,
  FLOOR_PLAN_SKETCH,
  type FloorPlan,
  type FloorPlans,
  FLOOR_PLANNER_TITLE,
  MEDIA_POLL_MS,
  MEDIA_RUNNING_NOTE,
  type MediaRequest,
  mediaRequest,
  mediaShareText,
  runningIds,
  STUDIO_UPLOADING,
  withItem,
  withoutItem,
} from "@/lib/media";
import { openMedia } from "@/lib/media-open";
import type { OwnerProblem } from "@/lib/owner-listings";
import type { PickedPhoto } from "@/lib/photo-pick";
import { problemStatus } from "@/lib/problems";
import { mediaLoadProblem, ownerActionProblem, useStore } from "@/lib/store";
import { useThemeColors } from "@/lib/theme";

/** Floor Planner: a 3D plan from the photograph of the apartment's sketch, with its cost said on the button, and the plans made so far. */
export default function FloorPlannerScreen() {
  const rise = useRise();
  const { fetchFloorPlans, startFloorPlan, fetchFloorPlan, deleteFloorPlan } = useStore();
  const insets = useSafeAreaInsets();
  const colors = useThemeColors();
  const toast = useToast();
  const [plans, setPlans] = useState<FloorPlans | null>(null);
  const [problem, setProblem] = useState<OwnerProblem | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [photo, setPhoto] = useState<PickedPhoto | null>(null);
  const [stage, setStage] = useState<"upload" | "start" | null>(null);
  const [formProblem, setFormProblem] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [toDelete, setToDelete] = useState<FloorPlan | null>(null);
  const [deleting, setDeleting] = useState(false);
  const turn = useRef(0);
  const request = useRef<MediaRequest | null>(null);
  const seen = useRef(false);
  const list = useRef<FlatListType<FloorPlan>>(null);

  const load = useCallback(
    (mode: "first" | "refresh" | "quiet") => {
      const mine = ++turn.current;
      if (mode === "first") setProblem(null);
      else if (mode === "refresh") setRefreshing(true);
      fetchFloorPlans()
        .then((answer) => {
          if (mine !== turn.current) return;
          setPlans(answer);
          setProblem(null);
        })
        .catch((error: unknown) => {
          if (mine !== turn.current) return;
          if (mode === "refresh") toast.show({ message: ownerActionProblem(error, "Planurile nu au putut fi reîmprospătate.") });
          else if (mode === "first") setProblem(mediaLoadProblem(error, "plans"));
        })
        .finally(() => {
          if (mine === turn.current) setRefreshing(false);
        });
    },
    [fetchFloorPlans, toast],
  );
  useFocusEffect(
    useCallback(() => {
      load(seen.current ? "quiet" : "first");
      seen.current = true;
    }, [load]),
  );

  // While a plan is being made the screen asks again; the work itself goes on at the CRM, whether the app is open or not.
  const running = runningIds(plans?.items ?? []).join(",");
  useFocusEffect(
    useCallback(() => {
      if (!running) return;
      const timer = setInterval(() => {
        for (const id of running.split(",")) {
          fetchFloorPlan(id)
            .then(({ item }) => {
              setPlans((was) => (was ? { ...was, items: withItem(was.items, item) } : was));
              if (!item.running) load("quiet");
            })
            .catch(() => undefined);
        }
      }, MEDIA_POLL_MS);
      return () => clearInterval(timer);
    }, [running, fetchFloorPlan, load]),
  );

  const items = plans?.enabled ? plans.items : [];
  const selected = items.find((item) => item.id === selectedId) ?? items[0] ?? null;
  const busy = stage !== null || Boolean(plans?.busy);

  const generate = () => {
    if (busy || !photo) return;
    setFormProblem(null);
    const sent = mediaRequest(request.current, photo.uri, () => Crypto.randomUUID());
    request.current = sent;
    setStage("upload");
    startFloorPlan({ requestId: sent.id, photo }, setStage)
      .then((answer) => {
        request.current = answeredRequest(sent);
        setPlans((was) => (was ? { ...was, items: withItem(was.items, answer.item) } : was));
        setSelectedId(answer.item.id);
        setPhoto(null);
        success();
        toast.show({ message: answer.message });
        load("quiet");
      })
      .catch((error: unknown) => {
        request.current = failedRequest(sent, problemStatus(error) !== null);
        setFormProblem(ownerActionProblem(error, "Planul nu a putut fi pornit. Verifică internetul și încearcă din nou."));
        load("quiet");
      })
      .finally(() => setStage(null));
  };

  const open = (url: string) => void openMedia(url).catch(() => toast.show({ message: "Imaginea nu a putut fi deschisă." }));
  const share = (plan: FloorPlan) => {
    if (plan.outputUrl) void Share.share({ message: mediaShareText(FLOOR_PLAN_RESULT, plan.outputUrl) }).catch(() => undefined);
  };
  const remove = () => {
    const plan = toDelete;
    if (!plan || deleting) return;
    setDeleting(true);
    deleteFloorPlan(plan.id)
      .then((answer) => {
        setPlans((was) => (was ? { ...was, items: withoutItem(was.items, plan.id) } : was));
        setSelectedId(null);
        toast.show({ message: answer.message });
      })
      .catch((error: unknown) => toast.show({ message: ownerActionProblem(error, "Planul nu a putut fi șters.") }))
      .finally(() => {
        setDeleting(false);
        setToDelete(null);
      });
  };

  return (
    <View className="flex-1 bg-background">
      <TopBar icon="floor-planner" title={FLOOR_PLANNER_TITLE}>
        <TopBarTitle>{FLOOR_PLANNER_TITLE}</TopBarTitle>
      </TopBar>
      {problem ? (
        <OwnerProblemView problem={problem} onRetry={() => load("first")} />
      ) : (
        <FlatList
          ref={list}
          data={items}
          keyExtractor={(item) => item.id}
          contentInsetAdjustmentBehavior="never"
          contentContainerStyle={[readable, { flexGrow: 1, paddingHorizontal: 20, paddingTop: 12, paddingBottom: insets.bottom + 24 }]}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load("refresh")} tintColor={colors.mutedForeground} />}
          ListHeaderComponent={
            plans ? (
              <View className="gap-[12px] pb-[14px]">
                <Text className="font-m text-[14px] leading-[20px] text-muted-foreground">{plans.description}</Text>
                {!plans.enabled ? (
                  <Warning>{plans.message ?? "Floor Planner nu este activat pentru agenția ta."}</Warning>
                ) : (
                  <>
                    <View className="gap-[12px] rounded-[20px] bg-card p-[14px]">
                      <Text accessibilityRole="header" className="font-mb text-[17px] leading-[24px] text-foreground">
                        {FLOOR_PLAN_NEW}
                      </Text>
                      <Text className="font-m text-[14px] leading-[20px] text-muted-foreground">{plans.hint}</Text>
                      <PhotoChoice photo={photo} onChange={(next) => { setPhoto(next); setFormProblem(null); }} disabled={busy} pickLabel={FLOOR_PLAN_PICK} shootLabel={FLOOR_PLAN_SHOOT} changeLabel={FLOOR_PLAN_CHANGE} readyLabel="Schița aleasă" />
                      {formProblem ? (
                        <Text accessibilityRole="alert" className="font-m text-[14px] leading-[20px] text-destructive">
                          {formProblem}
                        </Text>
                      ) : null}
                      <Button className="min-h-[52px]" disabled={busy || !photo} onPress={generate}>
                        {stage === "upload" ? STUDIO_UPLOADING : stage === "start" || plans.busy ? FLOOR_PLAN_GENERATING : plans.button}
                      </Button>
                      <CreditsLine line={plans.credits?.line} />
                    </View>
                    {running || stage === "start" ? <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">{MEDIA_RUNNING_NOTE}</Text> : null}
                    {selected ? (
                      <PlanResult plan={selected} labels={{ sketch: FLOOR_PLAN_SKETCH, result: FLOOR_PLAN_RESULT, noSketch: FLOOR_PLAN_NO_SKETCH }} note={plans.resultNote} runningNote={plans.runningNote} onOpen={open} onShare={share} onDelete={setToDelete} />
                    ) : null}
                    <Text accessibilityRole="header" className="mt-[4px] font-mb text-[15px] leading-[21px] text-foreground">
                      {FLOOR_PLAN_HISTORY}
                    </Text>
                  </>
                )}
              </View>
            ) : undefined
          }
          ListEmptyComponent={!plans ? <RowsSkeleton label="Se încarcă planurile" /> : plans.enabled ? <Text className="font-m text-[14px] leading-[20px] text-muted-foreground">{FLOOR_PLAN_EMPTY}</Text> : undefined}
          ItemSeparatorComponent={Gap}
          ListFooterComponent={
            plans?.enabled ? (
              <View className="pt-[16px]">
                <WebNote>{plans.webNote}</WebNote>
              </View>
            ) : undefined
          }
          renderItem={({ item, index }) => (
          <Rise by={rise} index={index}>
            {(
            <PlanRow
              plan={item}
              selected={item.id === selected?.id}
              onPress={() => {
                setSelectedId(item.id);
                list.current?.scrollToOffset({ offset: 0, animated: true });
              }}
            />
          )}
          </Rise>
        )}
        />
      )}
      <ConfirmModal question={toDelete ? (plans?.deleteQuestion.title ?? null) : null} warning={plans?.deleteQuestion.body ?? null} confirm={plans?.deleteQuestion.confirm ?? "Șterge planul"} busy={deleting} busyLabel="Se șterge…" onConfirm={remove} onCancel={() => setToDelete(null)} />
    </View>
  );
}

function Gap() {
  return <View className="h-[10px]" />;
}
