import { router, Stack, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Choices } from "@/components/app/Choices";
import { SectionTitle } from "@/components/app/SectionTitle";
import { SkeletonRows } from "@/components/app/Skeleton";
import { Empty } from "@/components/app/Empty";
import { Toggle } from "@/components/native";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import { type AiOverview, CALL_NOTE_MIN, type CallNote, callRequestValues, creditsLine, creditsWord, leadRequestProblem, toggled } from "@/lib/ai";
import { success } from "@/lib/haptics";
import { readable } from "@/lib/layout";
import { type CallEntity, problemText, useStore } from "@/lib/store";
import { space, useThemeColors } from "@/lib/theme";
import { HABI_TEXT, habiCallNoteIntro } from "@/lib/habi-texts";
import { useHabiNamed } from "@/lib/use-habi-name";

type Params = { kind?: string; id?: string; name?: string };
const NEW = "new";

/**
 * A call note: the agent writes or dictates what was said, Habi proposes the activity, the next step and the
 * request. Each proposal is saved only by the agent: through the activity form or by confirming what was ticked.
 */
export default function CallNoteScreen() {
  const params = useLocalSearchParams<Params>();
  const store = useStore();
  const named = useHabiNamed();
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const entity = useMemo<CallEntity | null>(() => (params.id && (params.kind === "lead" || params.kind === "contact") ? { kind: params.kind, id: params.id } : null), [params.kind, params.id]);
  const { fetchAiOverview, fetchCallRequests } = store;
  const [ai, setAi] = useState<AiOverview | null>(null);
  const [text, setText] = useState("");
  // The words the proposals were read from: the confirmation is checked against these, not against later edits.
  const [analyzed, setAnalyzed] = useState("");
  const [note, setNote] = useState<CallNote | null>(null);
  const [requests, setRequests] = useState<{ id: string; title: string }[]>([]);
  const [target, setTarget] = useState<string>(NEW);
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState<"analyze" | "confirm" | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const loadCredits = useCallback(() => {
    fetchAiOverview()
      .then(setAi)
      .catch(() => setAi((before) => before));
  }, [fetchAiOverview]);
  useEffect(loadCredits, [loadCredits]);

  useEffect(() => {
    if (!entity) return;
    fetchCallRequests(entity)
      .then((rows) => {
        setRequests(rows);
        // A lead keeps one request: when it has one, the note completes that one.
        if (rows[0] && entity.kind === "lead") setTarget(rows[0].id);
      })
      .catch(() => undefined);
  }, [entity, fetchCallRequests]);

  const analyze = () => {
    const body = text.trim();
    if (!entity || busy || body.length < CALL_NOTE_MIN) return;
    setBusy("analyze");
    setProblem(null);
    setSaved(false);
    store
      .analyzeCallNote(entity, body)
      .then((next) => {
        setNote(next);
        setAnalyzed(body);
        setSelected([]);
      })
      .catch((error: unknown) => setProblem(problemText(error, "Notița nu a putut fi analizată. Verifică internetul și încearcă din nou.")))
      .finally(() => {
        setBusy(null);
        loadCredits();
      });
  };

  const isNew = target === NEW;
  const requestProblem = note ? leadRequestProblem(selected, { hasRequest: !isNew }) : null;

  const confirm = () => {
    if (!entity || !note || busy || requestProblem) return;
    setBusy("confirm");
    setProblem(null);
    store
      .confirmCallRequest(entity, isNew ? null : target, analyzed, callRequestValues(note, selected), selected)
      .then(() => {
        success();
        setSaved(true);
        setNote((before) => (before ? { ...before, changes: before.changes.filter((change) => !selected.includes(change.field)) } : before));
        setSelected([]);
        toast.show({ message: "Cererea a fost salvată." });
      })
      .catch((error: unknown) => setProblem(problemText(error, "Cererea nu a putut fi salvată. Verifică internetul și încearcă din nou.")))
      .finally(() => setBusy(null));
  };

  const link = entity ? (entity.kind === "lead" ? { leadId: entity.id } : { contactId: entity.id }) : {};
  const who = params.name ? ` cu ${params.name}` : "";
  const targets = [...(entity?.kind === "lead" && requests.length > 0 ? [] : [{ value: NEW, label: "Cerere nouă" }]), ...requests.map((row) => ({ value: row.id, label: row.title }))];
  const empty = note !== null && !note.activity && !note.followup && note.changes.length === 0 && !saved;

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"} keyboardVerticalOffset={Platform.OS === "ios" ? 96 : 0} className="bg-background">
      <Stack.Screen options={{ title: "Notiță de apel" }} />
      {!entity ? (
        <Empty title="Fișa nu mai este aici" action={{ label: "Înapoi", onPress: () => router.back() }} />
      ) : !ai ? (
        <SkeletonRows className="mt-inset" count={4} />
      ) : !ai.callNoteEnabled ? (
        <Empty title="Funcția nu este pornită" description="Notița de apel cu AI este oprită pentru agenția ta. Administratorul o poate porni de pe site." action={{ label: "Înapoi", onPress: () => router.back() }} />
      ) : (
        <ScrollView keyboardShouldPersistTaps="handled" contentInsetAdjustmentBehavior="automatic" contentContainerStyle={[readable, { padding: space.margin, paddingBottom: insets.bottom + space.group, gap: space.item }]}>
          <Text variant="caption" className="text-[15px] leading-[20px]">
            {named(habiCallNoteIntro(who))}
          </Text>
          <Input
            value={text}
            onChangeText={setText}
            multiline
            maxLength={4000}
            editable={busy === null}
            placeholder="De exemplu: vrea să cumpere un apartament cu 3 camere în Aviatorilor, buget 180.000 EUR. Revin cu oferte pe 12 ianuarie 2027."
            placeholderTextColor={colors.mutedForeground}
            accessibilityLabel="Notița apelului"
            className="min-h-[160px]"
          />
          <Text variant="caption">Poți dicta cu microfonul de pe tastatură. Nu se înregistrează nimic.</Text>
          {problem ? (
            <Text accessibilityRole="alert" className="font-m text-[15px] leading-[20px] text-destructive">
              {problem}
            </Text>
          ) : null}
          <Button variant={note ? "ghost" : "default"} className="min-h-[52px]" disabled={busy !== null || text.trim().length < CALL_NOTE_MIN} onPress={analyze}>
            {busy === "analyze" ? named(HABI_TEXT.callNoteBusy) : `${note ? "Analizează din nou" : "Analizează notița"} · ${creditsWord(ai.callNoteCost)}`}
          </Button>
          <Text variant="caption">{creditsLine(ai)}</Text>

          {busy === "analyze" && !note ? <View className="h-[160px] rounded-card bg-muted" accessibilityLabel="Se analizează notița" /> : null}
          {empty ? <Text className="font-m">{named(HABI_TEXT.callNoteEmpty)}</Text> : null}

          {note?.activity ? (
            <>
              <SectionTitle className="mt-stack">Activitate</SectionTitle>
              <View className="gap-item rounded-card bg-card p-inset">
                <Text className="font-m text-[15px] leading-[22px]">{note.activity}</Text>
                <Button variant="tinted" className="min-h-[48px]" onPress={() => router.push({ pathname: "/activity-form", params: { kind: "call", title: `Apel${who}`, note: note.activity ?? "", done: "1", at: new Date().toISOString(), ...link } })}>
                  Adaugă apelul în activități
                </Button>
              </View>
            </>
          ) : null}

          {note?.followup ? (
            <>
              <SectionTitle className="mt-stack">Pasul următor</SectionTitle>
              <View className="gap-item rounded-card bg-card p-inset">
                <Text className="font-m text-[15px] leading-[22px]">{note.followup.excerpt}</Text>
                <Text variant="caption">{note.followup.date ? `Data din notiță: ${note.followup.date}` : "Fără dată în notiță: o alegi tu."}</Text>
                <Button
                  variant="tinted"
                  className="min-h-[48px]"
                  onPress={() => router.push({ pathname: "/activity-form", params: { kind: "followup", title: `Follow-up${who}`, note: note.followup?.excerpt ?? "", ...(note.followup?.date ? { at: `${note.followup.date}T10:00:00` } : {}), ...link } })}
                >
                  Programează follow-up
                </Button>
              </View>
            </>
          ) : null}

          {note && note.changes.length > 0 ? (
            <>
              <SectionTitle className="mt-stack">Cerere</SectionTitle>
              <View className="gap-stack rounded-card bg-card p-inset">
                {targets.length > 1 ? <Choices label="Salvează în" options={targets} value={target} onChange={setTarget} /> : null}
                {note.changes.map((change) => (
                  <Toggle key={change.field} label={change.text} detail={`„${change.evidence}”`} value={selected.includes(change.field)} onChange={(on) => setSelected((before) => toggled(before, change.field, on))} disabled={busy !== null} />
                ))}
                {requestProblem ? <Text variant="caption" className="text-[15px] leading-[20px]">{requestProblem}</Text> : null}
                <Button className="min-h-[52px]" disabled={busy !== null || requestProblem !== null} onPress={confirm}>
                  {busy === "confirm" ? "Se salvează…" : isNew ? "Creează cererea" : "Salvează în cerere"}
                </Button>
              </View>
            </>
          ) : null}
          {saved ? <Text className="font-m">Cererea a fost salvată. O găsești în fila Clienți.</Text> : null}
        </ScrollView>
      )}
    </KeyboardAvoidingView>
  );
}
