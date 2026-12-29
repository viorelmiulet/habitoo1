import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { AUTOFILL_MAX_PHOTOS } from "./schema";
import { AUTOFILL_STEPS } from "./steps";
import type { AutofillResult } from "./autofill.server";

const base64 = z.string().regex(/^[A-Za-z0-9+/=]+$/);
const inputSchema = z.object({
  images: z.array(z.object({ mimeType: z.enum(["image/jpeg", "image/png", "image/webp"]), base64: base64.max(1_500_000) })).max(AUTOFILL_MAX_PHOTOS),
  text: z.string().max(4000),
  context: z.object({
    title: z.string().max(500).optional(),
    description: z.string().max(20000).optional(),
    known: z.record(z.string(), z.union([z.string().max(500), z.number(), z.boolean(), z.array(z.string().max(200)).max(60), z.null()])).optional(),
    portalIds: z.array(z.string().max(100)).max(80).optional(),
    portalTargets: z.array(z.object({ portalId: z.string().max(100), portalName: z.string().max(200), key: z.string().max(100), label: z.string().max(500), reason: z.string().max(1500) })).max(240).optional(),
    location: z.object({
      propertyId: z.string().uuid().optional(), address: z.string().max(500).optional(), city: z.string().max(200).optional(),
      street: z.string().max(300).optional(), streetNumber: z.string().max(50).optional(), residentialComplex: z.string().max(300).optional(),
      lat: z.number().min(-90).max(90).optional(), lng: z.number().min(-180).max(180).optional(), localitySirutaCode: z.number().int().optional(),
    }).optional(),
  }).optional(),
  retry: z.object({ token: z.string().max(200_000), steps: z.array(z.enum(AUTOFILL_STEPS)).min(1).max(4) }).optional(),
});

/** Completează formularul proprietății din poze și text. Nu scrie nimic în proprietate. */
export const autofillListing = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => inputSchema.parse(data))
  .handler(async ({ data, context }): Promise<AutofillResult> => {
    const { autofillListingForUser } = await import("./for-user.server");
    return autofillListingForUser(context.supabase, context.userId, data);
  });
