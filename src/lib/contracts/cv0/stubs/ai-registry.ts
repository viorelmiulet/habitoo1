// CV0 — furnizorul AI este traducătorul simulat.
import { cv0 } from "../state";
import { simulatedTranslator } from "../translator";
export const resolveAiProvider = () => (cv0.ai.mode === "down" ? null : {
  id: "simulat", model: "traducator-de-proba",
  generate: async (request: { system: string; messages: { content: string }[] }) => {
    const language = /language code "([a-z]+)"/.exec(request.system)?.[1] ?? "en";
    const user = request.messages[0]?.content ?? "{}";
    cv0.ai.calls.push({ language, user });
    return { text: simulatedTranslator(cv0.ai.mode, language, user), inputTokens: 1, outputTokens: 1 };
  },
});
