import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Choices, Field } from "@/components/app/Choices";
import { OwnerProblemView } from "@/components/app/OwnerProblemView";
import { TopBar, TopBarTitle } from "@/components/app/TopBar";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";
import { useToast, ToastLift } from "@/components/ui/Toast";
import { success } from "@/lib/haptics";
import { readable } from "@/lib/layout";
import type { OwnerProblem } from "@/lib/owner-listings";
import { COMMISSION_SAVE, COMMISSION_SAVING, findGoal, GOAL_EDIT, GOAL_NEW, type GoalDraft, goalDraft, type Goals, goalSaveInput, resultsProblem, saveLock } from "@/lib/results";
import { ownerActionProblem, resultsLoadProblem, useStore } from "@/lib/store";
import { useChrome } from "@/lib/theme";

/** „Obiectiv nou” and „Editează obiectivul”, for whoever may set goals on the site: the same four fields, one save button. */
export default function GoalEditScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { fetchGoals, saveGoal } = useStore();
  const insets = useSafeAreaInsets();
  const chrome = useChrome();
  const toast = useToast();
  const [goals, setGoals] = useState<Goals | null>(null);
  const [draft, setDraft] = useState<GoalDraft | null>(null);
  const [problem, setProblem] = useState<OwnerProblem | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const lock = useRef(saveLock()).current;

  const load = useCallback(() => {
    setProblem(null);
    fetchGoals()
      .then((answer) => {
        const goal = findGoal(answer, id);
        if (!answer.canManage) setProblem(resultsProblem("access", "goals", "Doar administratorul agenției poate seta obiective."));
        else if (id && !goal) setProblem(resultsProblem("missing", "goals"));
        else {
          setGoals(answer);
          setDraft(goalDraft(answer, goal));
        }
      })
      .catch((error: unknown) => setProblem(resultsLoadProblem(error, "goals")));
  }, [id, fetchGoals]);
  useEffect(load, [load]);

  const set = (key: keyof GoalDraft, value: string) => {
    setDraft((was) => (was ? { ...was, [key]: value } : was));
    setFailed(null);
  };

  const save = () => {
    if (!goals || !draft) return;
    const ready = goalSaveInput(goals, id ?? null, draft);
    if ("problem" in ready) {
      setFailed(ready.problem);
      return;
    }
    if (!lock.take()) return;
    setSaving(true);
    setFailed(null);
    saveGoal(ready.input)
      .then((answer) => {
        success();
        toast.show({ message: answer.message });
        router.back();
      })
      .catch((error: unknown) => {
        lock.free();
        setSaving(false);
        setFailed(ownerActionProblem(error, "Obiectivul nu a putut fi salvat. Încearcă din nou."));
      });
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"} className="bg-background">
      <TopBar>
        <TopBarTitle>{id ? GOAL_EDIT : GOAL_NEW}</TopBarTitle>
      </TopBar>
      {problem ? (
        <OwnerProblemView problem={problem} onRetry={load} />
      ) : !goals || !draft ? (
        <View accessibilityLabel="Se încarcă obiectivul" className="gap-[14px] px-[20px] pt-[12px]">
          {[0, 1, 2, 3].map((i) => (
            <View key={i} className="h-[52px] rounded-[14px] bg-card" />
          ))}
        </View>
      ) : (
        <>
          <ScrollView keyboardShouldPersistTaps="handled" contentInsetAdjustmentBehavior="never" contentContainerStyle={[readable, { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 24, gap: 14 }]}>
            <Field label="Indicator">
              <Choices label="Indicator" options={goals.choices.metrics} value={draft.metric} onChange={(value) => set("metric", value)} />
            </Field>
            <Field label="Țintă">
              <Input value={draft.target} onChangeText={(value) => set("target", value)} accessibilityLabel="Țintă" keyboardType="decimal-pad" placeholderTextColor={chrome.placeholder} className="bg-card text-[16px] leading-[22px]" />
            </Field>
            <Field label="Perioadă (AAAA-LL)">
              <Input value={draft.period} onChangeText={(value) => set("period", value)} accessibilityLabel="Perioadă, an și lună" placeholder="2026-12" keyboardType="numbers-and-punctuation" autoCorrect={false} maxLength={7} placeholderTextColor={chrome.placeholder} className="bg-card text-[16px] leading-[22px]" />
            </Field>
            <Field label="Atribuit">
              <Choices label="Atribuit" options={goals.choices.agents} value={draft.userId} onChange={(value) => set("userId", value)} />
            </Field>
            {id ? (
              <Field label="Progres manual">
                <Input value={draft.progress} onChangeText={(value) => set("progress", value)} accessibilityLabel="Progres manual" keyboardType="decimal-pad" placeholderTextColor={chrome.placeholder} className="bg-card text-[16px] leading-[22px]" />
              </Field>
            ) : null}
            <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">Progresul se calculează din datele CRM pentru luna aleasă. {goals.webNote}</Text>
          </ScrollView>
          <View className="gap-[8px] border-t border-border bg-background px-[20px] pt-[10px]" style={{ paddingBottom: insets.bottom + 12 }}>
            <ToastLift />
            {failed ? (
              <Text accessibilityRole="alert" className="font-ms text-[14px] leading-[19px] text-destructive">
                {failed}
              </Text>
            ) : null}
            <Button className="min-h-[52px]" disabled={saving} onPress={save}>
              {saving ? COMMISSION_SAVING : COMMISSION_SAVE}
            </Button>
          </View>
        </>
      )}
    </KeyboardAvoidingView>
  );
}
