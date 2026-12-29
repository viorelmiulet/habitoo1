/** Rezervă creditele, rulează pașii (cu reluare și rezervă) și restituie la eșec. O completare = o rezervare, oricâți pași. */
import {
  recordAiFailureUsage,
  withAiCredits,
  type AiCreditActor,
  type AiFailureUsageInfo,
  type UsageInsertClient,
} from "@/lib/ai/credits/credits.server";
import { AiProviderError, type AIProvider } from "@/lib/ai/providers/types";
import { resolveAutofillReserve } from "@/lib/ai/providers/registry.server";
import { newAutofillRuntime, providerAcceptsImages, runAutofillPipeline, type AutofillInput, type AutofillResult, type AutofillRuntime, type AutofillStepOutputs } from "./autofill.server";
import { AUTOFILL_RESUME_TTL_MS, signAutofillResume } from "./resume.server";
import { AUTOFILL_INVALID_MESSAGE } from "./schema";
import type { AutofillStepId } from "./steps";
import type { AutofillTextLimits } from "./texts";

export { providerAcceptsImages };
export const AUTOFILL_OVERLOADED_MESSAGE = "AI-ul este momentan supraîncărcat. Încearcă din nou peste un minut.";
export function autofillFailureMessage(error: unknown): string {
  return error instanceof AiProviderError && (error.status === 503 || error.status === 504)
    ? AUTOFILL_OVERLOADED_MESSAGE : AUTOFILL_INVALID_MESSAGE;
}

type CreditClient = NonNullable<Parameters<typeof withAiCredits>[3]>["client"];

/** Rezerva fără suport de imagini primește doar textul (descrierea agentului). */
export function inputForProvider(provider: AIProvider, input: AutofillInput): AutofillInput {
  return providerAcceptsImages(provider) ? input : { ...input, images: [] };
}

export type AutofillRetry = { steps: readonly AutofillStepId[]; carried: AutofillStepOutputs; failedBefore: readonly AutofillStepId[]; nonce: string };
export type AutofillExecuteOptions = {
  client?: CreditClient; usageClient?: UsageInsertClient; recordUsage?: boolean;
  primaryTimeoutMs?: number; fallbackTimeoutMs?: number; pausesMs?: readonly number[]; sleep?: (ms: number) => Promise<void>;
  resolveReserve?: typeof resolveAutofillReserve; limits?: AutofillTextLimits;
  /** Reluarea unor pași eșuați: fără o nouă rezervare de credite. */
  retry?: AutofillRetry;
  /** Cu secret, un rezultat parțial primește cheia de reluare a pașilor eșuați. */
  resumeSecret?: string; newNonce?: () => string; now?: () => number;
};

export async function executeListingAutofill(actor: AiCreditActor, provider: AIProvider, input: AutofillInput, options: AutofillExecuteOptions = {}): Promise<AutofillResult> {
  const started = Date.now();
  const timeouts = options.primaryTimeoutMs !== undefined ? { text: options.primaryTimeoutMs, photos: options.primaryTimeoutMs, order: options.primaryTimeoutMs, write: options.primaryTimeoutMs } : undefined;
  const rt: AutofillRuntime = newAutofillRuntime(provider, {
    reserve: (options.resolveReserve ?? resolveAutofillReserve)(provider),
    ...(options.pausesMs ? { pausesMs: options.pausesMs } : {}), ...(options.sleep ? { sleep: options.sleep } : {}), ...(timeouts ? { timeoutMs: timeouts } : {}),
    ...(options.fallbackTimeoutMs !== undefined ? { reserveTimeoutMs: options.fallbackTimeoutMs } : {}), ...(options.limits ? { limits: options.limits } : {}),
  });
  // Citit de withAiCredits abia la eșec: reflectă providerul și modelul reale.
  const info: AiFailureUsageInfo = { provider: provider.id, model: provider.model, capability: "listing_autofill", attempts: rt.attempts };
  const retry = options.retry;
  const work = async () => {
    try {
      return await runAutofillPipeline(rt, input, retry ? { only: retry.steps, carried: retry.carried, failedBefore: retry.failedBefore } : {});
    } finally {
      info.provider = rt.last?.provider ?? provider.id;
      info.model = rt.last?.model ?? provider.model;
      info.latencyMs = Date.now() - started;
      console.info("[ai_listing_autofill] steps", JSON.stringify({ photos: input.images.length, attempts: rt.attempts }));
    }
  };
  let result: Awaited<ReturnType<typeof runAutofillPipeline>>;
  if (retry) {
    try { result = await work(); }
    catch (error) { await recordAiFailureUsage(actor, "listing_autofill", error, info, options.usageClient); throw error; }
  } else {
    result = await withAiCredits(actor, "listing_autofill", work, { isSuccess: (r) => r.ok, client: options.client, usage: info, usageClient: options.usageClient });
  }

  if (options.recordUsage !== false) {
    if (!result.ok) {
      // Fără excepție, dar răspuns invalid: se jurnalizează cu motivul.
      await recordAiFailureUsage(actor, "listing_autofill", new Error(`Răspuns invalid: ${result.message}`), info, options.usageClient);
    } else {
      try {
        const writer = options.usageClient ?? ((await import("@/integrations/supabase/client.server")).supabaseAdmin as never);
        const { writeAiUsage } = await import("@/lib/ai/usage/tracking.server");
        await writeAiUsage(writer as never, {
          organization_id: actor.organizationId, user_id: actor.userId, provider: rt.last?.provider ?? provider.id, model: rt.last?.model ?? provider.model,
          capability: "listing_autofill", input_tokens: rt.usage.reported ? rt.usage.input : null, output_tokens: rt.usage.reported ? rt.usage.output : null,
          latency_ms: Date.now() - started, success: true, tool_calls: 0, fallback_used: rt.usage.fallback,
          extra_info: { attempts: rt.attempts, calls: rt.usage.calls, steps: Object.fromEntries(result.steps.map((s) => [s.id, s.status])), ...(retry ? { retry_of: retry.nonce } : {}) },
        });
      } catch {
        /* best-effort */
      }
    }
  }
  if (!result.ok) return { ok: false, message: result.message };
  const failed = result.steps.filter((s) => s.status === "failed").map((s) => s.id);
  let resume: string | null = null;
  if (failed.length && options.resumeSecret) {
    const nonce = retry?.nonce ?? (options.newNonce ?? (() => crypto.randomUUID()))();
    resume = await signAutofillResume(options.resumeSecret, { v: 1, user: actor.userId, nonce, exp: (options.now ?? Date.now)() + AUTOFILL_RESUME_TTL_MS, failed, done: result.outputs });
  }
  return { ok: true, proposal: { ...result.proposal, resume } };
}
