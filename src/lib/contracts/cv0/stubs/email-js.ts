// CV0 — emailul cu linkul de semnare nu pleacă nicăieri: se notează în memorie.
import { cv0 } from "../state";
export async function sendLovableEmail(mail: { to: string; subject: string; text: string }) {
  cv0.signEmails.push({ to: mail.to, subject: mail.subject, text: mail.text });
  return { success: true };
}
