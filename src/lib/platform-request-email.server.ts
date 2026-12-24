import { sendTemplateEmail } from "./email-templates/send-email";
import { sendPlatformRequestEmail, type PlatformRequestEmailData } from "./platform-request-email";

export interface PlatformEmailAudit {
  entity: string;
  entityId: string;
  /** De exemplu `registration.request_email`. */
  action: string;
  actorId: string | null;
  organizationId: string | null;
}

/**
 * Trimite o „cerere către platformă” în căsuța platformei și scrie rezultatul în `audit_logs`.
 * Apelantul a citit deja cererea pe server, cu drepturile celui care a făcut-o; nimic de aici nu vine din browser.
 */
export async function notifyPlatformInbox(data: PlatformRequestEmailData, options: { idempotencyKey: string; replyTo?: string | null; audit: PlatformEmailAudit }) {
  const to = process.env["CONTACT_INBOX"] ?? "contact@habitoo.ro";
  const { audit } = options;
  return sendPlatformRequestEmail(data, { to, idempotencyKey: options.idempotencyKey, ...(options.replyTo ? { replyTo: options.replyTo } : {}) }, {
    now: () => new Date().toISOString(),
    send: (templateData, delivery) => sendTemplateEmail("platform-request", delivery.to, {
      templateData,
      idempotencyKey: delivery.idempotencyKey,
      ...(delivery.replyTo ? { replyTo: delivery.replyTo } : {}),
    }),
    save: async (evidence) => {
      const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
      const { error } = await db.from("audit_logs").insert({ organization_id: audit.organizationId, actor_id: audit.actorId, entity: audit.entity, entity_id: audit.entityId, action: audit.action, new_values: { ...evidence } });
      if (error) throw new Error("Confirmarea emailului nu a putut fi înregistrată.");
    },
  });
}
