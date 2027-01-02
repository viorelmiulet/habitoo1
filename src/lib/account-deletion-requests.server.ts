/** SuperAdmin → Utilizatori → „Cereri de ștergere a contului”: cererile deschise și cele din ultimele 90 de zile. Cine cheamă a verificat deja că utilizatorul este superadmin. */
import type { SelfDeletionRequestRow } from "@/lib/account-self-deletion";

export async function listAccountDeletionRequestsCore(): Promise<SelfDeletionRequestRow[]> {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const since = new Date(Date.now() - 90 * 86_400_000).toISOString();
    const { data, error } = await supabaseAdmin
      .from("account_deletion_requests")
      .select("id,user_id,full_name,email,agency_name,organization_id,kind,status,requested_at,deadline_at,last_error")
      .or(`status.in.(pending,executing,failed),requested_at.gte.${since}`)
      .order("requested_at", { ascending: false })
      .limit(100);
    if (error) throw new Error(error.message);
    return (data ?? []).map((row) => ({
      id: row.id,
      userId: row.user_id,
      name: row.full_name,
      email: row.email,
      agencyName: row.agency_name,
      organizationId: row.organization_id,
      kind: row.kind as SelfDeletionRequestRow["kind"],
      status: row.status as SelfDeletionRequestRow["status"],
      requestedAt: row.requested_at,
      deadlineAt: row.deadline_at,
      lastError: row.last_error,
    }));
}
