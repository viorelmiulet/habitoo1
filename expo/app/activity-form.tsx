import { router, Stack, useLocalSearchParams } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Choices, Field } from "@/components/app/Choices";
import { DateField } from "@/components/native";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import { ACTIVITY_KINDS, ACTIVITY_STATUSES, type ActivityFields, type ActivityKind, type ActivityStatus, type Agent, DURATIONS, durationLabel, nextQuarter } from "@/lib/agenda";
import { success } from "@/lib/haptics";
import { readable } from "@/lib/layout";
import { problemText, useStore } from "@/lib/store";
import { space } from "@/lib/theme";

type Params = { id?: string; kind?: string; at?: string; title?: string; note?: string; done?: string; about?: string; leadId?: string; contactId?: string; propertyId?: string; requestId?: string };

const isKind = (value: string | undefined): value is ActivityKind => ACTIVITY_KINDS.some((k) => k.value === value);

/** Add or change an activity: a viewing, a call, a task. The same fields as on the site. */
export default function ActivityFormScreen() {
  const params = useLocalSearchParams<Params>();
  const { id } = params;
  const store = useStore();
  const toast = useToast();
  const insets = useSafeAreaInsets();
  const existing = id ? store.activity(id) : undefined;
  const filled = useRef(false);
  const start = useMemo(() => {
    const given = params.at ? new Date(params.at) : null;
    return given && !Number.isNaN(given.getTime()) ? given : nextQuarter(new Date());
    // The starting moment is chosen once, when the form opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [kind, setKind] = useState<ActivityKind>(isKind(params.kind) ? params.kind : "call");
  const [title, setTitle] = useState(params.title ?? "");
  const [description, setDescription] = useState(params.note ?? "");
  const [at, setAt] = useState(start);
  const [duration, setDuration] = useState(30);
  const [status, setStatus] = useState<ActivityStatus>(params.done === "1" ? "done" : "planned");
  const [assignedTo, setAssignedTo] = useState<string | null>(store.profile?.userId ?? null);
  const [agents, setAgents] = useState<Agent[]>([]);
  const [pickAgent, setPickAgent] = useState(false);
  const [titleProblem, setTitleProblem] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const { fetchAgents } = store;

  useEffect(() => {
    fetchAgents()
      .then(setAgents)
      .catch(() => undefined);
  }, [fetchAgents]);

  // The saved values fill the form once; what the agent changes afterwards stays.
  useEffect(() => {
    if (!existing || filled.current) return;
    filled.current = true;
    if (existing.kind !== "__unknown__") setKind(existing.kind);
    setTitle(existing.title);
    setDescription(existing.description);
    setAt(new Date(existing.at));
    setDuration(existing.durationMinutes);
    if (existing.status !== "__unknown__") setStatus(existing.status);
    setAssignedTo(existing.assignedTo?.id ?? null);
  }, [existing]);

  const durations = useMemo(() => [...new Set([...DURATIONS, duration])].sort((a, b) => a - b).map((value) => ({ value: String(value), label: durationLabel(value) })), [duration]);
  const agentChoices = useMemo(() => {
    const list = agents.map((agent) => ({ value: agent.id, label: agent.name }));
    // A colleague who no longer shows in the list keeps their name on the activity.
    if (existing?.assignedTo && !list.some((a) => a.value === existing.assignedTo?.id)) list.unshift({ value: existing.assignedTo.id, label: existing.assignedTo.name });
    return list;
  }, [agents, existing]);
  const agentName = agentChoices.find((a) => a.value === assignedTo)?.label ?? (assignedTo === store.profile?.userId ? store.profile?.name : null) ?? "Nimeni";
  const about = existing
    ? [existing.lead?.name ?? existing.contact?.name, existing.property?.title, existing.request?.title].filter(Boolean).join(", ")
    : (params.about ?? "");

  if (id && !existing) {
    return (
      <View className="flex-1 bg-background">
        <Stack.Screen options={{ title: "Activitate" }} />
        <Text className="m-margin font-ms">Activitatea nu mai este aici. Întoarce-te la calendar și deschide-o din nou.</Text>
        <Button variant="tinted" className="mx-margin min-h-[48px]" onPress={() => router.back()}>
          Înapoi
        </Button>
      </View>
    );
  }

  const save = () => {
    if (saving) return;
    if (!title.trim()) {
      setTitleProblem("Scrie un titlu ca să poți salva activitatea.");
      return;
    }
    const fields: ActivityFields = {
      // A kind or a state this version does not know stays as the CRM has it.
      ...(existing?.kind === "__unknown__" ? {} : { kind }),
      ...(existing?.status === "__unknown__" ? {} : { status }),
      title: title.trim(),
      description: description.trim(),
      at: at.toISOString(),
      durationMinutes: duration,
      assignedTo,
      ...(id
        ? {}
        : {
            ...(params.leadId ? { leadId: params.leadId } : {}),
            ...(params.contactId ? { contactId: params.contactId } : {}),
            ...(params.propertyId ? { propertyId: params.propertyId } : {}),
            ...(params.requestId ? { requestId: params.requestId } : {}),
          }),
    };
    setSaving(true);
    setProblem(null);
    store
      .saveActivity(id ?? null, fields)
      .then(() => {
        success();
        router.back();
        toast.show({ message: id ? "Activitate salvată" : "Activitate adăugată" });
      })
      .catch((error: unknown) => {
        setProblem(problemText(error, "Activitatea nu a putut fi salvată. Verifică internetul și încearcă din nou."));
        setSaving(false);
      });
  };

  const remove = () => {
    if (!id || saving) return;
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    setSaving(true);
    store
      .removeActivity(id)
      .then(() => {
        router.back();
        toast.show({ message: "Activitate ștearsă" });
      })
      .catch((error: unknown) => {
        setProblem(problemText(error, "Activitatea nu a putut fi ștearsă."));
        setSaving(false);
        setConfirmDelete(false);
      });
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"} className="bg-background">
      <Stack.Screen options={{ title: id ? "Editează activitatea" : "Activitate nouă" }} />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={[readable, { padding: space.margin, paddingBottom: insets.bottom + space.group, gap: space.item }]}
      >
        {about ? (
          <Text variant="caption" className="text-[15px] leading-[20px]">
            Pentru: {about}
          </Text>
        ) : null}
        <Field label="Tip">
          <Choices label="Tip" options={ACTIVITY_KINDS} value={existing?.kind === "__unknown__" ? null : kind} onChange={setKind} />
        </Field>
        <Field label="Titlu" problem={titleProblem}>
          <Input
            value={title}
            onChangeText={(text) => {
              setTitle(text);
              setTitleProblem(null);
            }}
            placeholder="De exemplu: Vizionare apartament Titan"
            accessibilityLabel="Titlu"
          />
        </Field>
        <View className="rounded-card bg-card px-inset py-stack">
          <DateField label="Data" value={at} onChange={setAt} />
          <View className="my-stack h-hairline bg-border" />
          <DateField label="Ora" value={at} onChange={setAt} mode="time" />
        </View>
        <Field label="Durată">
          <Choices label="Durată" options={durations} value={String(duration)} onChange={(value) => setDuration(Number(value))} />
        </Field>
        <Field label="Stare">
          <Choices label="Stare" options={ACTIVITY_STATUSES} value={existing?.status === "__unknown__" ? null : status} onChange={setStatus} />
        </Field>
        <Field label="Responsabil">
          <View className="min-h-[52px] flex-row items-center justify-between gap-item rounded-card bg-card px-inset">
            <Text className="flex-1 font-ms" numberOfLines={1}>
              {agentName}
            </Text>
            {agentChoices.length > 1 ? (
              <Button variant="ghost" onPress={() => setPickAgent((open) => !open)}>
                {pickAgent ? "Gata" : "Schimbă"}
              </Button>
            ) : null}
          </View>
          {pickAgent ? <Choices className="mt-stack" label="Responsabil" options={agentChoices} value={assignedTo} onChange={setAssignedTo} /> : null}
        </Field>
        <Field label="Descriere">
          <Input value={description} onChangeText={setDescription} placeholder="Opțional" accessibilityLabel="Descriere" multiline className="min-h-[88px]" textAlignVertical="top" />
        </Field>
        {problem ? <Text className="font-m text-[15px] leading-[20px] text-destructive">{problem}</Text> : null}
        <Button className="mt-stack min-h-[52px]" onPress={save} disabled={saving}>
          {saving ? "Se salvează…" : id ? "Salvează" : "Salvează activitatea"}
        </Button>
        {id ? (
          <>
            <Button variant="ghost" className="min-h-[48px]" onPress={remove} disabled={saving}>
              {confirmDelete ? "Confirmă ștergerea" : "Șterge activitatea"}
            </Button>
            {confirmDelete ? (
              <Button variant="ghost" className="min-h-[48px]" onPress={() => setConfirmDelete(false)}>
                Renunță
              </Button>
            ) : null}
          </>
        ) : null}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
