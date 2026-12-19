import { useEffect, useState } from "react";
import { View } from "react-native";

import { SectionTitle } from "@/components/app/SectionTitle";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { type AiOverview, creditsWord } from "@/lib/ai";
import { problemText, useStore } from "@/lib/store";

/**
 * The AI summary of a contact: sentences taken from the contact's own history, asked for by the agent.
 * It changes nothing in the record and is not kept. Hidden when the agency has this AI function off.
 */
export function ContactSummary({ contactId }: { contactId: string }) {
  const { fetchAiOverview, summarizeContact } = useStore();
  const [ai, setAi] = useState<AiOverview | null>(null);
  const [summary, setSummary] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    fetchAiOverview()
      .then((overview) => {
        if (live) setAi(overview);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [fetchAiOverview]);

  if (!ai?.summaryEnabled) return null;

  const run = () => {
    if (busy) return;
    setBusy(true);
    setProblem(null);
    summarizeContact(contactId)
      .then(setSummary)
      .catch((error: unknown) => setProblem(problemText(error, "Rezumatul nu a putut fi făcut. Verifică internetul și încearcă din nou.")))
      .finally(() => setBusy(false));
  };

  return (
    <>
      <SectionTitle className="mt-group">Rezumat AI</SectionTitle>
      <View className="gap-item">
        {summary ? (
          <View className="rounded-card bg-card p-inset">
            <Text className="font-m text-[15px] leading-[22px]">{summary}</Text>
          </View>
        ) : busy ? (
          <View className="h-[96px] rounded-card bg-muted" accessibilityLabel="Se face rezumatul" />
        ) : (
          <Text variant="caption" className="text-[15px] leading-[20px]">
            Doar propoziții din istoricul contactului: cereri, activități, notițe și mesaje.
          </Text>
        )}
        {problem ? (
          <Text accessibilityRole="alert" className="font-m text-[15px] leading-[20px] text-destructive">
            {problem}
          </Text>
        ) : null}
        <Button variant="tinted" className="min-h-[48px]" disabled={busy} onPress={run}>
          {busy ? "Se face rezumatul…" : `${summary ? "Fă din nou rezumatul" : "Rezumat cu AI"} · ${creditsWord(ai.summaryCost)}`}
        </Button>
      </View>
    </>
  );
}
