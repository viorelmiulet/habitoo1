import { notifyPlatformInbox } from "../platform-request-email.server";
import { META_DELETION_EMAIL_ACTION, metaDataDeletionEmail, metaDeletionAuditId } from "./data-deletion-email";

/**
 * Anunță căsuța platformei că o cerere de ștergere venită de la Meta a fost procesată. Primește codul de confirmare
 * și agențiile ale căror conexiuni au fost șterse (câte una pentru fiecare conexiune); starea și ora se citesc aici,
 * fără identificatorul Meta. Nu aruncă: ștergerea rămâne făcută și răspunsul către Meta nu se schimbă.
 */
export async function notifyMetaDataDeletion(input: { code: string; organizationIds: string[] }) {
  try {
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const ids = Array.from(new Set(input.organizationIds));
    const [{ data: request }, { data: orgs }] = await Promise.all([
      db.from("meta_data_deletion_requests").select("status, created_at").eq("confirmation_code", input.code).maybeSingle(),
      ids.length > 0 ? db.from("organizations").select("id, name").in("id", ids) : Promise.resolve({ data: [] as { id: string; name: string }[] }),
    ]);
    const names = new Map((orgs ?? []).map((org) => [org.id, org.name]));
    const email = metaDataDeletionEmail({
      code: input.code,
      deletedConnections: input.organizationIds.length,
      agencies: ids.map((id) => names.get(id)?.trim() || "Agenție"),
      status: request?.status ?? "completed",
      receivedAt: request?.created_at ?? new Date().toISOString(),
    });
    return await notifyPlatformInbox(email.data, {
      idempotencyKey: email.idempotencyKey,
      audit: { entity: "meta_data_deletion_requests", entityId: metaDeletionAuditId(input.code), action: META_DELETION_EMAIL_ACTION, actorId: null, organizationId: null },
    });
  } catch {
    console.error("[meta] Data deletion email notification failed");
    return null;
  }
}
