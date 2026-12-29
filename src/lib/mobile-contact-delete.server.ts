// CT1: ștergerea contactelor pentru telefon. Aceleași funcții din baza de date ca pe site; aici numai citirea
// răspunsului și mesajele în clar pentru refuzuri.
import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/integrations/supabase/types";
import { apiError } from "@/lib/api-route";
import { CONTACT_DELETE_ADMIN_ONLY, blockedReason, deleteOutcome, deleteTotals, linkLines, needsTypedCount, parseDeleteLinks, parseDeleteResult, typedCountPrompt } from "@/lib/contact-delete";

type Db = SupabaseClient<Database>;
type RpcError = { code?: string; message?: string };

/** Refuzurile bazei de date, cu textul lor: fără drept (403) sau cerere greșită (400). */
function refuse(error: RpcError): never {
  if (error.code === "42501") throw apiError(403, error.message || CONTACT_DELETE_ADMIN_ONLY);
  if (error.code === "22023") throw apiError(400, error.message || "Cererea nu este validă.");
  throw error as Error;
}

export async function mobileContactDeletionPreview(db: Db, ids: string[]) {
  const { data, error } = await db.rpc("contact_delete_preview", { _ids: ids });
  if (error) refuse(error);
  const rows = parseDeleteLinks(data);
  const totals = deleteTotals(rows);
  return {
    contacts: totals.contacts,
    deletable: totals.contacts - totals.blocked,
    links: linkLines(totals).map((line) => ({ label: line.label, count: line.value })),
    blocked: rows.flatMap((row) => (row.blocking ? [{ contactId: row.contactId, contractId: row.blocking.id, reason: blockedReason(row.blocking) }] : [])),
    confirmCount: needsTypedCount(ids.length) ? ids.length : null,
    confirmPrompt: needsTypedCount(ids.length) ? typedCountPrompt(ids.length) : null,
  };
}

export async function mobileDeleteContacts(db: Db, ids: string[], confirmCount: number | undefined) {
  const { data, error } = await db.rpc("delete_contacts", { _ids: ids, ...(confirmCount === undefined ? {} : { _confirm_count: confirmCount }) });
  if (error) refuse(error);
  const result = parseDeleteResult(data);
  return {
    deleted: result.deleted,
    skipped: result.skipped.map((row) => ({ contactId: row.id, contractId: row.contract.id, reason: blockedReason(row.contract) })),
    message: deleteOutcome(result, ids.length).message,
  };
}
