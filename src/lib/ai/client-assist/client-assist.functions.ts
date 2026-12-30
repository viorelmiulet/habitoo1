import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { entitySchema, type AnalyzedCall } from "./schema";
import { leadAiResponseSchema } from "../lead-assist/schema";

type Result<T> = { ok: true; value: T } | { ok: false; message: string };

export const summarizeContact = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }): Promise<Result<string>> => {
    const { summarizeContactForUser } = await import("./summary.server");
    return summarizeContactForUser(context.supabase, context.userId, data.id);
  });

export const analyzeDictatedCall = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ entity: entitySchema, audio: z.object({ mimeType: z.literal("audio/wav"), base64: z.string().min(60).max(8_000_000).regex(/^[A-Za-z0-9+/]+={0,2}$/) }) }).parse(input))
  .handler(async ({ data, context }): Promise<Result<AnalyzedCall>> => {
    const { clientScope } = await import("./context.server");
    const { analyzeCall } = await import("./analysis.server");
    const { paidClientAnalysis, clientAiError } = await import("./paid.server");
    try {
      const scope = await clientScope(context.supabase, context.userId, data.entity);
      const header = atob(data.audio.base64.slice(0, 60));
      if (header.slice(0, 4) !== "RIFF" || header.slice(8, 12) !== "WAVE") return { ok: false, message: "Înregistrarea audio nu este validă." };
      const proposal = await paidClientAnalysis(scope.organizationId, context.userId, "dictated_call", async provider => {
        // Cu Muse pornit, cererea cu înregistrare audio este dusă de registry direct la Gemini.
        if (provider.id !== "gemini" && provider.id !== "muse") throw new Error("Gemini nu este configurat pentru înregistrări audio.");
        const r = await analyzeCall(provider, data.audio); return { value: r.proposal, usage: r.usage };
      });
      return proposal ? { ok: true, value: { ...proposal, organizationId: scope.organizationId } } : { ok: false, message: "Notița nu a putut fi validată. Nu s-a salvat nimic." };
    } catch (error) { return { ok: false, message: clientAiError(error) }; }
    finally { data.audio.base64 = ""; }
  });

export const loadCallRequests = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => entitySchema.parse(input))
  .handler(async ({ data, context }) => {
    const { callRequestsForUser } = await import("./call.server");
    return callRequestsForUser(context.supabase, context.userId, data);
  });

/** Only an explicit confirmation invokes this endpoint; generation has no CRM writes. */
export const confirmCallRequest = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ entity: entitySchema, requestId: z.string().uuid().nullable(), source: z.string().trim().min(1).max(12000), request: leadAiResponseSchema.shape.request, fields: z.array(z.string()).min(1).max(20) }).parse(input))
  .handler(async ({ data, context }): Promise<Result<string>> => {
    const { confirmCallRequestForUser } = await import("./call.server");
    return confirmCallRequestForUser(context.supabase, context.userId, data);
  });
