/**
 * ML1 — singura cale pe care pleacă e-mailurile de serviciu: Lovable Emails, cu cheia platformei citită pe server.
 * Newsletterul și prospectarea au calea lor (Gmail-ul platformei); autentificarea și contractele au șabloanele lor.
 */
import { sendServiceEmailCore, type ServiceEmail, type ServiceEmailResult } from "./service-email";

export type { ServiceEmail, ServiceEmailResult } from "./service-email";

export async function sendServiceEmail(mail: ServiceEmail): Promise<ServiceEmailResult> {
  const apiKey = (process.env["LOVABLE_API_KEY"] ?? "").trim();
  const { sendLovableEmail } = await import("@lovable.dev/email-js");
  return sendServiceEmailCore(mail, {
    configured: Boolean(apiKey),
    send: (payload) => sendLovableEmail(payload, { apiKey, sendUrl: process.env["LOVABLE_SEND_URL"] }),
    now: () => Date.now(),
    log: (event, fields) => console.error(`[service-email] ${event}`, JSON.stringify(fields)),
  });
}
