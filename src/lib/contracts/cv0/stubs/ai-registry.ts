// CV0 — furnizorul AI este traducătorul simulat.
import { cv0 } from "../state";
import { simulatedTranslator } from "../translator";
export const resolveAiProvider = () => (cv0.ai.mode === "down" ? null : {
  id: "simulat", model: "traducator-de-proba",
  generate: async (request: { system: string; messages: { content: string }[] }) => {
    const language = /language code "([a-z]+)"/.exec(request.system)?.[1] ?? "en";
    const user = request.messages[0]?.content ?? "{}";
    cv0.ai.calls.push({ language, user, system: request.system });
    const text = simulatedTranslator(cv0.ai.mode, language, user);
    const spoiled = cv0.ai.spoil && cv0.ai.mode !== "garbage"
      ? JSON.stringify(cv0.ai.spoil(JSON.parse(text) as Record<string, string>, cv0.ai.calls.length, request.system)) : text;
    return { text: spoiled, inputTokens: 1, outputTokens: 1 };
  },
});
