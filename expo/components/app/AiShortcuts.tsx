import { router } from "expo-router";
import { useEffect, useState } from "react";
import { View } from "react-native";

import { NavRow } from "@/components/app/NavRow";
import { SectionTitle } from "@/components/app/SectionTitle";
import type { AiOverview } from "@/lib/ai";
import { useStore } from "@/lib/store";

/** The ways into Habi from a lead or a contact. Each row is shown only when the agency has that AI function on. */
export function AiShortcuts({ kind, id, name }: { kind: "lead" | "contact"; id: string; name: string }) {
  const { fetchAiOverview } = useStore();
  const [ai, setAi] = useState<AiOverview | null>(null);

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

  if (!ai?.assistantEnabled && !ai?.callNoteEnabled) return null;
  return (
    <>
      <SectionTitle className="mt-group">Habi – asistentul AI</SectionTitle>
      <View className="overflow-hidden rounded-card bg-card">
        {ai.callNoteEnabled ? <NavRow first label="Notiță de apel" detail="Scrie sau dictează" onPress={() => router.push({ pathname: "/call-note", params: { kind, id, name } })} /> : null}
        {ai.assistantEnabled ? <NavRow first={!ai.callNoteEnabled} label="Întreabă-l pe Habi" onPress={() => router.push({ pathname: "/habi", params: kind === "lead" ? { leadId: id } : { contactId: id } })} /> : null}
      </View>
    </>
  );
}
