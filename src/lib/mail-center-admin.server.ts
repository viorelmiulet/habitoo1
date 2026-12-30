/**
 * Mail Center — server-only mutations behind the SuperAdmin server functions.
 *
 * ML1: the mailbox is a read-only archive. Sending, drafts and mailbox administration were retired with the old mail provider;
 * only the state of archived conversations (status, read) is still written here.
 * Thread counters are NEVER written here: the `email_messages_thread_meta` database trigger owns them.
 */

type Db = Awaited<typeof import("@/integrations/supabase/client.server")>["supabaseAdmin"];

export const THREAD_STATUSES = ["open", "archived", "spam"] as const;
export type ThreadStatus = (typeof THREAD_STATUSES)[number];

/* ------------------------------------------------------------------ */
/* Thread state                                                        */
/* ------------------------------------------------------------------ */

/** Only the three states the schema already defines. */
export async function setThreadStatus(
  db: Db,
  threadId: string,
  status: ThreadStatus,
): Promise<{ ok: boolean; error: string | null }> {
  // Trash has its own path (remembers the previous status); never bypass it.
  const { data, error } = await db
    .from("email_threads")
    .update({ status })
    .eq("id", threadId)
    .neq("status", "trash")
    .select("id")
    .maybeSingle();
  if (error) {
    console.error("[mail:thread] status failed", { code: error.code });
    return { ok: false, error: "Starea conversației nu a putut fi schimbată." };
  }
  if (!data) return { ok: false, error: "Conversația nu există." };
  return { ok: true, error: null };
}

/**
 * Marks the inbound messages of a thread as read. The counters are recomputed
 * by the database trigger, so `unread_count` can never drift from the rows.
 */
export async function markThreadRead(
  db: Db,
  threadId: string,
  read = true,
): Promise<{ ok: boolean; unreadCount: number; error: string | null }> {
  const { data: thread } = await db
    .from("email_threads")
    .select("id")
    .eq("id", threadId)
    .maybeSingle();
  if (!thread) return { ok: false, unreadCount: 0, error: "Conversația nu există." };

  const { error } = await db
    .from("email_messages")
    .update({ is_read: read })
    .eq("thread_id", threadId)
    .eq("direction", "inbound")
    .eq("is_read", !read);
  if (error) {
    console.error("[mail:thread] mark read failed", { code: error.code });
    return { ok: false, unreadCount: 0, error: "Conversația nu a putut fi actualizată." };
  }

  const { data: refreshed } = await db
    .from("email_threads")
    .select("unread_count")
    .eq("id", threadId)
    .maybeSingle();
  return { ok: true, unreadCount: refreshed?.unread_count ?? 0, error: null };
}
