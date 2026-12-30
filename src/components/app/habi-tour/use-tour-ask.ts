/**
 * „Am o întrebare”: întrebarea pleacă la Habi pe calea obișnuită, cu regulile și creditele obișnuite, împreună
 * cu locul la care a ajuns turul; răspunsul apare în aceeași replică. Textele fixe ale turului nu consumă credite.
 */
import { useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useAssistantAvailable } from "@/components/app/ai-bubble/assistant-store";
import { rememberConversation, rememberedConversation } from "@/components/app/ai-bubble/current-conversation";
import { sendAiMessage } from "@/lib/ai/ai.functions";
import { getMyAiCredits } from "@/lib/ai/credits/credits.functions";
import { tourCopy, tourQuestion } from "@/lib/habi-tour/tour";

export type TourAsk = { kind: "none" } | { kind: "form" } | { kind: "wait" } | { kind: "answer"; text: string };
const NONE: TourAsk = { kind: "none" };

export function useTourAsk(options: {
  /** Replica e pe ecran. */
  on: boolean;
  /** Locul curent; la altă replică întrebarea se închide. */
  at: string;
  /** La ce se referă întrebarea (opțiunea sau pasul arătat). */
  subject: string | null;
}) {
  const { on, at, subject } = options;
  const queryClient = useQueryClient();
  const habi = useAssistantAvailable();
  const send = useServerFn(sendAiMessage);
  const loadCredits = useServerFn(getMyAiCredits);
  const [state, setState] = useState<{ at: string; ask: TourAsk }>({ at, ask: NONE });
  const ask = state.at === at ? state.ask : NONE;
  const credits = useQuery({ queryKey: ["ai-credits", "mine"], queryFn: () => loadCredits(), enabled: on && habi, staleTime: 60_000 });
  // Asistent oprit sau credite terminate: butonul nu apare.
  const canAsk = habi && !(credits.data && credits.data.used >= credits.data.limit);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const text = String(new FormData(event.currentTarget).get("q") ?? "").trim();
    if (text === "" || !subject || ask.kind !== "form") return;
    setState({ at, ask: { kind: "wait" } });
    let answer: string = tourCopy.askFailed;
    try {
      const conversationId = rememberedConversation();
      const known = conversationId && /^[0-9a-f-]{36}$/i.test(conversationId) ? conversationId : null;
      const response = await send({
        data: { message: tourQuestion(subject, text), conversationId: known, newConversationId: known ? null : crypto.randomUUID(), propertyId: null, leadId: null, contactId: null, home: false, shortcut: null },
      });
      if (response.conversationId) rememberConversation(response.conversationId);
      if (response.status === "ok") answer = [response.answer, response.run?.status === "suspended" ? tourCopy.askProposal : ""].filter(Boolean).join("\n\n");
      else if (response.message) answer = response.message;
      void queryClient.invalidateQueries({ queryKey: ["ai", "conversations"] });
      void queryClient.invalidateQueries({ queryKey: ["ai-credits", "mine"] });
    } catch {
      // Rămâne mesajul fix; turul continuă.
    }
    // Răspunsul apare numai dacă replica e încă aceeași.
    setState((now) => (now.at === at && now.ask.kind === "wait" ? { at, ask: { kind: "answer", text: answer } } : now));
  };

  return {
    ask,
    canAsk,
    open: () => setState({ at, ask: { kind: "form" } }),
    reset: () => setState({ at, ask: NONE }),
    submit,
  };
}
