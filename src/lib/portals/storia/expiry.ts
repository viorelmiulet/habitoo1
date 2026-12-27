/** Motivul salvat la debifarea automată (EX1). */
export const STORIA_EXPIRED_REASON = "Expirat pe Storia";
/** Motivul salvat înainte de EX1; rămâne recunoscut la filtrare și afișare. */
export const STORIA_EXPIRED_REASON_LEGACY = "Expirat pe Storia (fără autoprelungire)";
export const STORIA_EXPIRED_REASONS = [STORIA_EXPIRED_REASON, STORIA_EXPIRED_REASON_LEGACY] as const;

export function isStoriaExpiredReason(reason: string | null | undefined): boolean {
  return reason != null && (STORIA_EXPIRED_REASONS as readonly string[]).includes(reason);
}

/**
 * Filtrul server pentru anunțurile debifate automat la expirarea Storia:
 * doar retragerile cu motivul de expirare, nu și cele manuale.
 */
export function storiaExpiredListingFilter() {
  return { portal: "storia", status: "withdrawn", reasons: [...STORIA_EXPIRED_REASONS] };
}

export function storiaValidTo(raw: unknown): string | null {
  const rec = raw && typeof raw === "object" ? raw as Record<string, unknown> : {};
  const state = rec.state && typeof rec.state === "object" ? rec.state as Record<string, unknown> : {};
  const value = rec.valid_to ?? state.valid_to;
  const time = typeof value === "number" ? (value < 1e12 ? value * 1000 : value)
    : typeof value === "string" && value.trim() ? Date.parse(value) : NaN;
  return Number.isFinite(time) ? new Date(time).toISOString() : null;
}

export function storiaExpirySummary(externalId: string | null, rawStates: unknown) {
  const refs = (externalId ?? "").split("|").flatMap(part => {
    const [transaction, uuid] = part.split(":");
    return (transaction === "SALE" || transaction === "RENT") && uuid ? [uuid.toLowerCase()] : [];
  });
  const states = rawStates && typeof rawStates === "object" ? rawStates as Record<string, { code?: string }> : {};
  const outdated = refs.filter(uuid => states[uuid]?.code === "outdated").length;
  return { allOutdated: refs.length > 0 && outdated === refs.length, partial: outdated > 0 && outdated < refs.length };
}

/** EX1: prelungirea automată nu mai contează; decide doar starea „outdated” a tuturor anunțurilor curente. */
export function shouldDeselectStoria(input: { enabled: boolean; externalId: string | null; states: unknown }) {
  return input.enabled && storiaExpirySummary(input.externalId, input.states).allOutdated;
}