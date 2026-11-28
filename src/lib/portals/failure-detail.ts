/** Preserve provider wording while removing credentials from display surfaces. */
export function safePortalFailureText(text: string): string {
  return text
    .replace(/(Bearer\s+)[^\s"<>]+/gi, "$1[redacted]")
    .replace(/(("?)(?:api[_-]?key|key|access[_-]?token|refresh[_-]?token|token|secret|client_secret|password|authorization|signature|sig|cookie)\2\s*[:=]\s*)"[^"\r\n]*"/gi, '$1"[redacted]"')
    .replace(/((?:api[_-]?key|key|access[_-]?token|refresh[_-]?token|token|secret|client_secret|password|authorization|signature|sig|cookie)\s*[:=]\s*)[^\s&,;"<>}]+/gi, "$1[redacted]")
    .replace(/(\/api\/public\/sites\/v1\/(?:media|properties|agents|developments)\/)[^/?\s]+/gi, "$1[redacted]");
}

export type PortalFailureDetail = { message: string; occurredAt: string | null; operation: string };

export function portalFailureDetail(input: {
  message?: string | null;
  occurredAt?: string | null;
  operation?: string | null;
  latest?: { success: boolean; errorMessage: string | null; createdAt: string; operation: string };
}): PortalFailureDetail | null {
  const failed = input.latest?.success === false ? input.latest : null;
  const message = input.message || failed?.errorMessage;
  if (!message) return null;
  return {
    message: safePortalFailureText(message),
    occurredAt: input.occurredAt ?? failed?.createdAt ?? null,
    operation: input.operation ?? failed?.operation ?? input.latest?.operation ?? "publish",
  };
}