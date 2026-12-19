import { router } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { Linking, Share, View } from "react-native";

import { Choices } from "@/components/app/Choices";
import { SectionTitle } from "@/components/app/SectionTitle";
import { Toggle } from "@/components/native";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import { mailLink, whatsappLink } from "@/lib/agenda";
import { type AiOverview, creditsWord, type LeadAi, leadRequestProblem, toggled } from "@/lib/ai";
import { success } from "@/lib/haptics";
import { problemText, useStore } from "@/lib/store";

const SOURCES: { value: "lead" | "note"; label: string }[] = [
  { value: "lead", label: "Ultimul mesaj" },
  { value: "note", label: "Nota lead-ului" },
];

/**
 * Habi on a lead: how warm the lead is, a reply to send and the request found in the conversation.
 * The reply never leaves on its own and the request is written only when the agent confirms what was ticked.
 * Hidden when the agency has this AI function off.
 */
export function LeadAiSection({ leadId, name, phone }: { leadId: string; name: string; phone: string | null }) {
  const store = useStore();
  const toast = useToast();
  const { fetchAiOverview, fetchLeadAi } = store;
  const [ai, setAi] = useState<AiOverview | null>(null);
  const [state, setState] = useState<LeadAi | null>(null);
  const [source, setSource] = useState<"lead" | "note">("lead");
  const [text, setText] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState<"analyze" | "confirm" | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const take = useCallback((next: LeadAi) => {
    setState(next);
    setText(next.insight?.draft ?? "");
    setSelected([]);
  }, []);

  useEffect(() => {
    let live = true;
    fetchAiOverview()
      .then((overview) => {
        if (!live) return;
        setAi(overview);
        if (overview.leadAssistEnabled) void fetchLeadAi(leadId).then((next) => live && take(next)).catch(() => undefined);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [fetchAiOverview, fetchLeadAi, leadId, take]);

  if (!ai?.leadAssistEnabled) return null;

  const insight = state?.insight ?? null;
  const analyze = () => {
    if (busy) return;
    setBusy("analyze");
    setProblem(null);
    store
      .analyzeLead(leadId, state?.hasNote ? source : "lead")
      .then(take)
      .catch((error: unknown) => setProblem(problemText(error, "Analiza nu a putut fi făcută. Verifică internetul și încearcă din nou.")))
      .finally(() => setBusy(null));
  };

  const requestProblem = insight ? leadRequestProblem(selected, insight) : null;
  const confirm = () => {
    if (busy || !insight || requestProblem) return;
    setBusy("confirm");
    setProblem(null);
    store
      .confirmLeadRequest(leadId, insight.id, selected)
      .then((next) => {
        take(next);
        success();
        toast.show({ message: "Cererea a fost salvată" });
      })
      .catch((error: unknown) => setProblem(problemText(error, "Cererea nu a putut fi salvată. Verifică internetul și încearcă din nou.")))
      .finally(() => setBusy(null));
  };

  const body = text.trim();
  const mail = mailLink(state?.email, "", body);
  const sendWhatsapp = () => {
    if (store.inbox.whatsappConnected) {
      router.push({ pathname: "/whatsapp/thread", params: { leadId, name, text: body } });
      return;
    }
    const link = whatsappLink(phone, body);
    if (link) Linking.openURL(link).catch(() => toast.show({ message: "WhatsApp nu a putut fi deschis" }));
  };

  return (
    <>
      <SectionTitle className="mt-group">Habi – asistentul AI</SectionTitle>
      <View className="gap-item">
        {insight?.score !== null && insight?.score !== undefined ? (
          <View className="rounded-card bg-card p-inset">
            <Text className="font-mb" style={{ fontVariant: ["tabular-nums"] }}>
              Scor lead: {insight.score} din 100
            </Text>
            {insight.scoreReason ? (
              <Text variant="caption" className="mt-inline text-[15px] leading-[20px]">
                {insight.scoreReason}
              </Text>
            ) : null}
            {insight.intent ? (
              <Text variant="caption" className="mt-inline text-[15px] leading-[20px]">
                Clientul {insight.intent}.
              </Text>
            ) : null}
          </View>
        ) : null}

        {insight && insight.changes.length > 0 ? (
          <View className="gap-stack">
            <Text className="font-ms">{insight.hasRequest ? "Actualizează cererea" : "Cerere din conversație"}</Text>
            <View className="rounded-card bg-card px-inset py-stack">
              {insight.changes.map((change) => (
                <Toggle
                  key={change.field}
                  label={change.text}
                  detail={`„${change.evidence}”`}
                  value={selected.includes(change.field)}
                  onChange={(on) => setSelected((before) => toggled(before, change.field, on))}
                />
              ))}
            </View>
            {selected.length > 0 && requestProblem ? (
              <Text variant="caption" className="text-[15px] leading-[20px]">
                {requestProblem}
              </Text>
            ) : null}
            <Button variant="tinted" className="min-h-[48px]" disabled={busy !== null || requestProblem !== null} onPress={confirm}>
              {busy === "confirm" ? "Se salvează…" : "Confirmă și salvează cererea"}
            </Button>
          </View>
        ) : insight?.requestConfirmed ? (
          <Text variant="caption" className="text-[15px] leading-[20px]">
            Cererea din conversație a fost confirmată.
          </Text>
        ) : null}

        {insight?.draft ? (
          <View className="gap-stack">
            <Input value={text} onChangeText={setText} multiline maxLength={1500} accessibilityLabel="Răspuns propus" className="min-h-[120px]" textAlignVertical="top" />
            <View className="flex-row flex-wrap gap-stack">
              {phone ? (
                <Button variant="tinted" className="min-h-[48px] flex-1" disabled={!body} onPress={sendWhatsapp}>
                  WhatsApp
                </Button>
              ) : null}
              {mail ? (
                <Button variant="tinted" className="min-h-[48px] flex-1" disabled={!body} onPress={() => void Linking.openURL(mail).catch(() => toast.show({ message: "Emailul nu a putut fi deschis" }))}>
                  Email
                </Button>
              ) : null}
              <Button variant="tinted" className="min-h-[48px] flex-1" disabled={!body} onPress={() => void Share.share({ message: body }).catch(() => undefined)}>
                Distribuie
              </Button>
            </View>
            <Text variant="caption" className="text-[15px] leading-[20px]">
              Răspunsul nu pleacă singur: îl verifici și îl trimiți tu.
            </Text>
          </View>
        ) : null}

        {state?.hasNote ? <Choices label="Ce analizează" options={SOURCES} value={source} onChange={setSource} /> : null}
        {problem ? (
          <Text accessibilityRole="alert" className="font-m text-[15px] leading-[20px] text-destructive">
            {problem}
          </Text>
        ) : null}
        <Button variant={insight ? "ghost" : "tinted"} className="min-h-[48px]" disabled={busy !== null} onPress={analyze}>
          {busy === "analyze" ? "Se pregătește…" : `${insight ? "Analizează din nou" : "Răspunde cu AI"} · ${creditsWord(ai.leadAssistCost)}`}
        </Button>
      </View>
    </>
  );
}
