import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { descriptionInputSchema, type DescriptionResult } from "./schema";

export const generateListingDescription = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((raw: unknown) => descriptionInputSchema.parse(raw))
  .handler(async ({ data, context }): Promise<DescriptionResult> => {
    const { generateDescriptionForUser } = await import("./generate.server");
    return generateDescriptionForUser(context.supabase, context.userId, data);
  });
