// CV0 — emailul cu documentul final nu pleacă nicăieri: se notează în memorie.
import { cv0 } from "../state";
export async function sendTemplateEmail(template: string, to: string, options: { templateData?: Record<string, unknown>; idempotencyKey?: string } = {}) {
  const answer = cv0.finalEmailAnswer(to);
  cv0.finalEmails.push({ template, to, data: options.templateData ?? {}, key: options.idempotencyKey });
  return answer;
}
