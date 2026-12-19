/**
 * Schimbarea statusului proprietății (pagina proprietății și acțiunea în masă).
 * Statusul se salvează imediat; pentru „Vândut” / „Închiriat” / „Arhivat”
 * retragerile de pe portaluri se pun în coadă și rulează în fundal.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireActiveOrgAuth } from "@/lib/org-access";

const STATUSES = [
  "draft",
  "active",
  "reserved",
  "negotiation",
  "sold",
  "rented",
  "expired",
  "archived",
] as const;

const inputSchema = z.object({
  propertyIds: z.array(z.string().uuid()).min(1).max(200),
  status: z.enum(STATUSES),
});

type Ctx = { userId: string; supabase: import("@supabase/supabase-js").SupabaseClient };

/** Proprietățile pe care utilizatorul le poate vedea (RLS), cu agenția lor. */
async function readVisible(context: Ctx, ids: string[]) {
  const { data, error } = await context.supabase
    .from("properties")
    .select("id, organization_id, status")
    .in("id", ids);
  if (error) throw new Error(error.message);
  return (data ?? []) as { id: string; organization_id: string; status: string }[];
}

export const previewPropertyStatusWithdrawals = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((d: unknown) => inputSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { withdrawReasonForStatus, planStatusWithdrawals } = await import(
      "@/lib/portals/status-withdraw.server"
    );
    if (!withdrawReasonForStatus(data.status)) return { automatic: [], manual: [] };
    const rows = await readVisible(context as unknown as Ctx, data.propertyIds);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const byOrg = new Map<string, string[]>();
    for (const r of rows) byOrg.set(r.organization_id, [...(byOrg.get(r.organization_id) ?? []), r.id]);
    const plan = (
      await Promise.all(
        [...byOrg].map(([org, ids]) => planStatusWithdrawals(supabaseAdmin as never, org, ids)),
      )
    ).flat();
    const group = (manual: boolean) => {
      const counts = new Map<string, { portalId: string; portalName: string; count: number }>();
      for (const p of plan.filter((x) => x.manual === manual)) {
        const c = counts.get(p.portalId) ?? { portalId: p.portalId, portalName: p.portalName, count: 0 };
        c.count += 1;
        counts.set(p.portalId, c);
      }
      return [...counts.values()].sort((a, b) => a.portalName.localeCompare(b.portalName));
    };
    return { automatic: group(false), manual: group(true) };
  });

export const changePropertyStatus = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((d: unknown) => inputSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { changePropertyStatusCore } = await import("@/lib/property-status.server");
    return changePropertyStatusCore(context as unknown as Ctx, data);
  });

export type AutoWithdrawView = {
  portalId: string;
  status: "queued" | "running" | "done" | "failed" | "manual_required" | "cancelled";
  reason: "status_sold" | "status_rented" | "archived" | "deleted";
  attempts: number;
  lastError: string | null;
  message: string | null;
  createdAt: string;
  finishedAt: string | null;
};

/** Ultima retragere automată per portal, pentru fila Publicare. */
export const getPropertyAutoWithdrawals = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((d: unknown) => z.object({ propertyId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }): Promise<AutoWithdrawView[]> => {
    const ctx = context as unknown as Ctx;
    const { data: rows } = await ctx.supabase
      .from("portal_status_withdraw_items" as never)
      .select("portal_key, status, reason, attempts, last_error, message, created_at, finished_at")
      .eq("property_id", data.propertyId)
      .order("created_at", { ascending: false })
      .limit(100);
    const seen = new Set<string>();
    const out: AutoWithdrawView[] = [];
    for (const r of (rows ?? []) as Record<string, unknown>[]) {
      const key = String(r["portal_key"]);
      // Cererea „toate portalurile” (copii din ansambluri) nu e un portal: apare prin retragerile ei.
      if (key === "__all__") continue;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({
        portalId: key,
        status: r["status"] as AutoWithdrawView["status"],
        reason: r["reason"] as AutoWithdrawView["reason"],
        attempts: Number(r["attempts"] ?? 0),
        lastError: (r["last_error"] as string | null) ?? null,
        message: (r["message"] as string | null) ?? null,
        createdAt: String(r["created_at"]),
        finishedAt: (r["finished_at"] as string | null) ?? null,
      });
    }
    return out;
  });
