import { notifyPlatformInbox } from "./platform-request-email.server";
import { agencyName, person } from "./portal-activation-email.server";
import { SUPPORT_REPLY_EMAIL_ACTION, SUPPORT_TICKET_EMAIL_ACTION, supportTicketEmail, type SupportEmailTicket } from "./support-ticket-email";

async function loadAdmin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}
type Admin = Awaited<ReturnType<typeof loadAdmin>>;

async function loadTicket(db: Admin, ticketId: string) {
  const { data: row } = await db.from("support_tickets").select("id, subject, category, context_path, created_at, created_by, organization_id").eq("id", ticketId).maybeSingle();
  if (!row) return null;
  const ticket: SupportEmailTicket = {
    id: row.id,
    subject: row.subject,
    category: row.category,
    contextPath: row.context_path,
    createdAt: row.created_at ?? new Date().toISOString(),
    agencyName: row.organization_id ? await agencyName(db, row.organization_id) : null,
  };
  return { ticket, createdBy: row.created_by, organizationId: row.organization_id };
}

/**
 * Anunță căsuța platformei despre tichetul tocmai salvat de server. Tichetul și primul lui mesaj se citesc aici,
 * după id; din browser nu vine nimic. Nu aruncă: tichetul rămâne salvat.
 */
export async function notifySupportTicketCreated(ticketId: string) {
  try {
    const db = await loadAdmin();
    const loaded = await loadTicket(db, ticketId);
    if (!loaded) return null;
    const { data: first } = await db
      .from("support_ticket_messages")
      .select("body")
      .eq("ticket_id", ticketId)
      .eq("is_internal_note", false)
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle();
    const email = supportTicketEmail({ ticket: loaded.ticket, user: await person(db, loaded.createdBy), body: first?.body ?? "" });
    return await notifyPlatformInbox(email.data, {
      idempotencyKey: email.idempotencyKey,
      replyTo: email.replyTo,
      audit: { entity: "support_tickets", entityId: loaded.ticket.id, action: SUPPORT_TICKET_EMAIL_ACTION, actorId: loaded.createdBy, organizationId: loaded.organizationId },
    });
  } catch {
    console.error("[support] Ticket email notification failed");
    return null;
  }
}

/**
 * Anunță căsuța platformei despre răspunsul unui utilizator. Mesajul se citește aici, după id: un răspuns de
 * suport sau o notă internă nu trimite nimic, oricine ar apela. Nu aruncă: răspunsul rămâne salvat.
 */
export async function notifySupportTicketReply(messageId: string) {
  try {
    const db = await loadAdmin();
    const { data: message } = await db.from("support_ticket_messages").select("id, ticket_id, sender_id, body, is_staff, is_internal_note").eq("id", messageId).maybeSingle();
    if (!message || message.is_staff || message.is_internal_note) return null;
    const loaded = await loadTicket(db, message.ticket_id);
    if (!loaded) return null;
    const email = supportTicketEmail({ ticket: loaded.ticket, user: await person(db, message.sender_id), body: message.body, replyMessageId: message.id });
    return await notifyPlatformInbox(email.data, {
      idempotencyKey: email.idempotencyKey,
      replyTo: email.replyTo,
      audit: { entity: "support_tickets", entityId: loaded.ticket.id, action: SUPPORT_REPLY_EMAIL_ACTION, actorId: message.sender_id, organizationId: loaded.organizationId },
    });
  } catch {
    console.error("[support] Reply email notification failed");
    return null;
  }
}
