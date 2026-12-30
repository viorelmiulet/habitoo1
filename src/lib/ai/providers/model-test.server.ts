import { AiProviderError } from "./types";
import { AI_MODEL_DEFAULTS, type AiModelSlot } from "./models";
import { MUSE_DEFAULT_MODEL, museModelProblem } from "./models";
import { createAiProviderForSlot, createMuseTestProvider } from "./registry.server";
import type { AIProvider } from "./types";

/** Un apel scurt, fără date CRM. Răspunsul nu conține niciodată cheia. */
export async function runAiModelTest(slot: AiModelSlot, rawModel: string): Promise<{ ok: boolean; message: string }> {
  const model = rawModel.trim() || AI_MODEL_DEFAULTS[slot];
  const provider = createAiProviderForSlot(slot, model);
  if (!provider) {
    return { ok: false, message: slot === "fallback" ? "Cheia Mistral nu este configurată." : "Cheia Gemini nu este configurată." };
  }
  return testCall(provider, model);
}

/** MU1 — testul Muse: modelul trebuie să fie din nivelul Standard, iar cheia să existe. */
export async function runMuseModelTest(rawModel: string): Promise<{ ok: boolean; message: string; model: string }> {
  const model = rawModel.trim() || MUSE_DEFAULT_MODEL;
  const problem = museModelProblem(model);
  if (problem) return { ok: false, message: problem, model };
  const provider = createMuseTestProvider(model);
  if (!provider) return { ok: false, message: "Cheia Meta Model API (META_MODEL_API_KEY) nu este configurată.", model };
  return { ...(await testCall(provider, model)), model };
}

async function testCall(provider: AIProvider, model: string): Promise<{ ok: boolean; message: string }> {
  try {
    await provider.generate({
      system: "Răspunde scurt.",
      messages: [{ role: "user", content: "Răspunde doar cu OK." }],
      tools: [],
      maxOutputTokens: 32,
    });
    return { ok: true, message: `OK · ${model}` };
  } catch (error) {
    if (error instanceof AiProviderError) {
      const status = error.status;
      if (status === 404) return { ok: false, message: `Modelul „${model}” nu există sau nu este disponibil.` };
      if (status === 401 || status === 403) return { ok: false, message: "Cheia furnizorului a fost refuzată." };
      if (status === 400) return { ok: false, message: `Furnizorul a refuzat cererea pentru „${model}” (400).` };
      if (status === 429) return { ok: false, message: "Furnizorul limitează cererile (429). Încearcă mai târziu." };
      if (status) return { ok: false, message: `Furnizorul a răspuns cu ${status}.` };
      return { ok: false, message: error.message };
    }
    return { ok: false, message: "Testul nu a putut fi efectuat." };
  }
}
