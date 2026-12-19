/**
 * Publicarea anunțului cu verificarea pe server a câmpurilor obligatorii
 * (aceeași funcție pură ca în cardul „Grad de completare”).
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireActiveOrgAuth } from "@/lib/org-access";

type Ctx = { userId: string; supabase: import("@supabase/supabase-js").SupabaseClient };

export const publishPropertyChecked = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((d: unknown) => z.object({ propertyId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const ctx = context as unknown as Ctx;
    const { publishPropertyCheckedCore } = await import("@/lib/property-completeness.server");
    await publishPropertyCheckedCore(ctx.supabase, data.propertyId);
    return { ok: true as const };
  });
