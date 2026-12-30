/**
 * BI2: legăturile reale ale traducerii contractelor: furnizorul AI de text cu rezerva lui
 * și tabelul `contract_translations`. Nu depinde de comutatorul Habi al agenției și nu
 * consumă creditele ei: costul se notează pe platformă (fără agenție).
 */
import { ContractTranslationError, type TranslationDeps } from "./translation";

const UNAVAILABLE = "Serviciul de traducere nu este disponibil acum. Contractul nu a fost tradus; încearcă din nou.";

export async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

type Row = { segments: unknown };

export function realTranslationDeps(actor: { userId: string }): TranslationDeps {
  const admin = async () => (await import("@/integrations/supabase/client.server")).supabaseAdmin;
  return {
    hash: sha256Hex,
    async ai({ system, user, language }) {
      // Contractele rămân mereu pe Gemini, indiferent de furnizorul de text ales (MU1).
      const { resolveContractAiProvider } = await import("@/lib/ai/providers/registry.server");
      const { withAiProviderFallback } = await import("@/lib/ai/providers/fallback.server");
      const primary = resolveContractAiProvider("standard");
      if (!primary) throw new ContractTranslationError("unavailable", UNAVAILABLE);
      const started = Date.now();
      let provider = primary;
      let fallbackUsed = false;
      let result: Awaited<ReturnType<typeof primary.generate>> | null = null;
      try {
        const done = await withAiProviderFallback(primary, (selected) =>
          selected.generate({ system, messages: [{ role: "user", content: user }], tools: [], maxOutputTokens: 32000 }));
        result = done.result;
        provider = done.provider;
        fallbackUsed = done.fallbackUsed;
      } catch (error) {
        // Doar numele erorii: mesajele furnizorului pot cita textul trimis.
        console.error("[contracts] translation call failed", error instanceof Error ? error.name : "unknown");
      }
      const { writeAiUsage } = await import("@/lib/ai/usage/tracking.server");
      await writeAiUsage((await admin()) as never, {
        // Cost al platformei, nu al agenției.
        organization_id: null as never,
        user_id: actor.userId,
        provider: provider.id,
        model: provider.model,
        capability: "contract_translation",
        fallback_used: fallbackUsed,
        input_tokens: result?.inputTokens ?? null,
        output_tokens: result?.outputTokens ?? null,
        latency_ms: Date.now() - started,
        success: result !== null,
        tool_calls: 0,
        extra_info: { language },
      });
      if (!result) throw new ContractTranslationError("unavailable", UNAVAILABLE);
      return result.text;
    },
    async cacheGet({ hash, language, promptVersion }) {
      const { data } = await (await admin()).from("contract_translations" as never)
        .select("segments").eq("source_hash", hash).eq("language", language).eq("prompt_version", promptVersion)
        .maybeSingle() as { data: Row | null };
      const segments = data?.segments;
      return Array.isArray(segments) && segments.every((segment) => typeof segment === "string") ? (segments as string[]) : null;
    },
    async cachePut({ hash, language, promptVersion }, segments) {
      await (await admin()).from("contract_translations" as never).upsert(
        { source_hash: hash, language, prompt_version: promptVersion, segments } as never,
        { onConflict: "source_hash,language,prompt_version", ignoreDuplicates: true },
      );
    },
  };
}
