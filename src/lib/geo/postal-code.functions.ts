/**
 * Codul poștal dedus din adresă: punctul de intrare din aplicație.
 *
 * `resolvePropertyPostalCode` se apelează după salvarea unei oferte; agenția și
 * drepturile vin din sesiune, niciodată din input. `backfillPostalCodes` este
 * acțiunea manuală de superadmin pentru ofertele deja existente.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireActiveOrgAuth } from "@/lib/org-access";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { PostalCodeRow, PostalCodeSource } from "./postal-code";
import { POSTAL_REASON_LABELS, type PostalResolution } from "./postal-code.server";
import { PROPERTY_COLUMNS, realPorts, type PropertyRow } from "./postal-code.ports.server";

export type PostalCodeReport = PostalResolution & {
  reference: string | null;
  title: string | null;
  reasonLabel: string;
};

export function postalReport(result: PostalResolution, property: PropertyRow): PostalCodeReport {
  return {
    ...result,
    reference: property.reference,
    title: property.title,
    reasonLabel: POSTAL_REASON_LABELS[result.reason] ?? result.reason,
  };
}

export const resolvePropertyPostalCode = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ propertyId: z.string().uuid() }).parse(data))
  .handler(async ({ data, context }): Promise<PostalCodeReport | null> => {
    const { data: profile } = await context.supabase
      .from("profiles")
      .select("organization_id")
      .eq("id", context.userId)
      .maybeSingle();
    const organizationId = profile?.organization_id;
    if (!organizationId) return null;

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: property } = await supabaseAdmin
      .from("properties")
      .select(PROPERTY_COLUMNS)
      .eq("id", data.propertyId)
      .eq("organization_id", organizationId)
      .maybeSingle();
    if (!property) return null;

    const row = property as unknown as PropertyRow;
    const { resolvePostalCodeFor } = await import("./postal-code.server");
    try {
      const result = await resolvePostalCodeFor(row.id, row, await realPorts(organizationId, row));
      return postalReport(result, row);
    } catch (error) {
      // Salvarea ofertei a reușit deja: eșecul se consemnează și se întoarce ca
      // notificare, niciodată înghițit în silence.
      const message = error instanceof Error ? error.message : String(error);
      await supabaseAdmin.from("postal_code_resolution_attempts").insert({
        organization_id: organizationId,
        property_id: row.id,
        outcome: "failed",
        postal_code: null,
        source: null,
        used_provider: false,
        detail: message.slice(0, 500),
      });
      return postalReport(
        {
          propertyId: row.id,
          status: "failed",
          postalCode: (row.postal_code ?? "").trim() || null,
          source: null,
          reason: "failed",
          usedProvider: false,
        },
        row,
      );
    }
  });


export const backfillPostalCodes = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((data: unknown) =>
    z
      .object({
        organizationId: z.string().uuid().optional(),
        limit: z.number().int().min(1).max(25).optional(),
      })
      .parse(data ?? {}),
  )
  .handler(async ({ data, context }): Promise<{ processed: number; items: PostalCodeReport[] }> => {
    const { data: isSuperadmin } = await (
      context as unknown as { supabase: { rpc: (fn: string) => Promise<{ data: unknown }> } }
    ).supabase.rpc("is_superadmin");
    if (isSuperadmin !== true) {
      throw new Error("Această operațiune este rezervată administratorilor platformei.");
    }
    const { backfillPostalCodesCore } = await import("./postal-code-backfill.server");
    return backfillPostalCodesCore(data);
  });

export type { PostalCodeSource };
