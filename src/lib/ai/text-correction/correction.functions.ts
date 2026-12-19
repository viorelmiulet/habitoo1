import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { TextCorrectionResult } from "./text";

export const correctListingText = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ field: z.enum(["title", "description"]), text: z.string().min(1).max(20000) }).parse(input))
  .handler(async ({ data, context }): Promise<TextCorrectionResult> => {
    const { correctListingTextForUser } = await import("./correction.server");
    return correctListingTextForUser(context.supabase, context.userId, data.field, data.text);
  });
