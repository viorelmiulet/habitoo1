/**
 * Reguli pure de e-mail, fără secrete, rețea sau importuri de server: verificarea unei adrese
 * și previzualizarea unei conversații din arhiva SuperAdmin → Email.
 */

const EMAIL_RE = /^[^\s@<>",;]+@[^\s@<>",;]+\.[A-Za-z]{2,}$/;

export function isEmail(value: string): boolean {
  return EMAIL_RE.test(value.trim());
}

export const THREAD_PREVIEW_LENGTH = 160;

/**
 * Preview text for the thread list, built from the LAST message only.
 * Plain text wins (`stripped-text` before the full body); an HTML-only
 * message never leaks raw markup into the list — it gets a safe placeholder.
 */
export function threadPreview(
  input: { strippedText?: string | null; textBody?: string | null; hasHtml?: boolean | null },
  maxLength: number = THREAD_PREVIEW_LENGTH,
): string {
  const raw = input.strippedText ?? input.textBody ?? "";
  const normalized = raw
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!normalized) return input.hasHtml ? "Mesaj HTML" : "";
  const limit = Math.max(20, maxLength);
  return normalized.length > limit ? `${normalized.slice(0, limit).trimEnd()}…` : normalized;
}
