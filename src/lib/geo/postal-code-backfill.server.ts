/** SuperAdmin → Nomenclator localități → „Coduri poștale lipsă”: un lot, în ritmul furnizorului de adrese. Cine cheamă a verificat deja că utilizatorul este superadmin. */
import { POSTAL_REASON_LABELS, type PostalResolution } from "./postal-code.server";
import { PROPERTY_COLUMNS, realPorts, type PropertyRow } from "./postal-code.ports.server";
import type { PostalCodeReport } from "./postal-code.functions";

const report = (result: PostalResolution, property: PropertyRow): PostalCodeReport => ({ ...result, reference: property.reference, title: property.title, reasonLabel: POSTAL_REASON_LABELS[result.reason] ?? result.reason });

export async function backfillPostalCodesCore(data: { organizationId?: string | undefined; limit?: number | undefined }): Promise<{ processed: number; items: PostalCodeReport[] }> {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { resolvePostalCodeFor } = await import("./postal-code.server");

    let query = supabaseAdmin
      .from("properties")
      .select(PROPERTY_COLUMNS)
      .is("deleted_at", null)
      .or("postal_code.is.null,postal_code.eq.")
      .order("updated_at", { ascending: false })
      .limit(data.limit ?? 10);
    if (data.organizationId) query = query.eq("organization_id", data.organizationId);

    const { data: rows } = await query;
    const items: PostalCodeReport[] = [];
    for (const raw of (rows ?? []) as unknown as PropertyRow[]) {
      const result = await resolvePostalCodeFor(
        raw.id,
        raw,
        await realPorts(raw.organization_id, raw),
      );
      items.push(report(result, raw));
      // Politica furnizorului: maximum o cerere pe secundă. Pauza ține și când
      // rezolvarea a venit din cache (cost zero), ca ritmul să rămână sigur.
      if (result.usedProvider) await new Promise((r) => setTimeout(r, 1100));
    }
    return { processed: items.length, items };
}
