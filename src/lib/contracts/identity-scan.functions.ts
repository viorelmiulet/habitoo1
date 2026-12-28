/**
 * C4/C6 — singurul scanner de acte: pe fișa clientului și în „Document nou”. Funcționează pentru toate agențiile,
 * indiferent de setarea AI a agenției. Nimic din act nu se salvează aici; imaginile
 * rămân doar în memoria cererii și nu sunt logate.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { SCAN_DOC_TYPES } from "@/lib/contracts/id/scan";
import type { IdentityScanAnswer } from "./identity-scan.server";

const image = z.object({ contentType: z.string().trim().max(100), base64: z.string().min(1).max(14_500_000) });
const input = z.object({
  contactId: z.string().uuid().nullable().optional(),
  images: z.array(image).max(2),
  certificate: image.nullable().optional(),
  docType: z.enum(SCAN_DOC_TYPES).nullable().optional(),
});

export const scanContactIdentity = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => input.parse(data))
  .handler(async ({ data, context }): Promise<IdentityScanAnswer> => {
    const { scanIdentityCore } = await import("./identity-scan.server");
    return scanIdentityCore(context, data);
  });
