import { formatDate } from "@/lib/format";
import { countPhrase } from "@/lib/ro-numbers";

/**
 * Abonamentul agenției: termen fix (30 de zile / 12 luni). Accesul se oprește la expirare (AB4); nu mai există
 * zile de folosire după expirare. Excepție: agențiile care erau deja în cele 5 zile anunțate la trecerea pe
 * regula nouă le păstrează până la `subscription_grace_until`.
 */
import { expiryDate } from "@/lib/subscription-expiry";

export const SUBSCRIPTION_TERMS = ["trial_14d", "trial_30d", "trial_90d", "30d", "12m"] as const;
export type SubscriptionTerm = (typeof SUBSCRIPTION_TERMS)[number];

/** Zilele unei perioade de probă, citite din termenul ei: `trial_30d` → 30; `null` la celelalte termene. */
export function trialTermDays(term?: string | null): number | null {
  const match = /^trial_(\d+)d$/.exec(term ?? "");
  return match ? Number(match[1]) : null;
}

/** „1 zi de probă”, „14 zile de probă”, „30 de zile de probă”. */
export function trialDaysLabel(days: number): string {
  return `${countPhrase(days, "zi", "zile")} de probă`;
}

/** Cuvintele folosite în platformă pentru perioada gratuită; nicăieri nu se scrie „trial”. */
export const TRIAL_LABEL = "Perioadă de probă";
export const IN_TRIAL_LABEL = "În probă";

export const SUBSCRIPTION_TERM_LABELS: Record<SubscriptionTerm, string> = {
  trial_14d: trialDaysLabel(trialTermDays("trial_14d") ?? 14),
  trial_30d: trialDaysLabel(trialTermDays("trial_30d") ?? 30),
  trial_90d: "Perioadă de probă (90 de zile)",
  "30d": "30 de zile",
  "12m": "12 luni",
};

/** Termenele care reprezintă o perioadă gratuită, nu un abonament plătit. */
export function isTrialTerm(term?: string | null): boolean {
  return term === "trial_14d" || term === "trial_30d" || term === "trial_90d";
}


/** Cu câte zile înainte de expirare vede administratorul banda de avertizare. */
export const EXPIRY_WARNING_DAYS = 7;

type OrgTerm = { subscription_expires_at?: string | null; subscription_grace_until?: string | null };

export type SubscriptionState =
  | { kind: "none" }
  | { kind: "active"; expiresAt: string; daysLeft: number }
  | { kind: "grace"; expiresAt: string; daysLeft: number }
  | { kind: "expired"; expiresAt: string };

export function subscriptionTermLabel(term?: string | null): string {
  return SUBSCRIPTION_TERMS.includes(term as SubscriptionTerm)
    ? SUBSCRIPTION_TERM_LABELS[term as SubscriptionTerm]
    : "Fără termen";
}


const DAY = 24 * 60 * 60 * 1000;

/**
 * Starea abonamentului, din data de expirare. `grace` există numai pentru agențiile care au păstrat cele 5 zile
 * anunțate (`subscription_grace_until`); pentru toate celelalte, după expirare starea este `expired`.
 */
export function subscriptionState(
  org: OrgTerm | null | undefined,
  now: number = Date.now(),
): SubscriptionState {
  const raw = org?.subscription_expires_at ?? null;
  if (!raw) return { kind: "none" };
  const expires = new Date(raw).getTime();
  if (Number.isNaN(expires)) return { kind: "none" };

  if (now < expires) {
    return { kind: "active", expiresAt: raw, daysLeft: Math.max(1, Math.ceil((expires - now) / DAY)) };
  }
  const graceEnd = org?.subscription_grace_until ? new Date(org.subscription_grace_until).getTime() : Number.NaN;
  if (!Number.isNaN(graceEnd) && graceEnd > expires && now < graceEnd) {
    return {
      kind: "grace",
      expiresAt: raw,
      daysLeft: Math.max(1, Math.ceil((graceEnd - now) / DAY)),
    };
  }
  return { kind: "expired", expiresAt: raw };
}

/** Avertizarea dinaintea expirării: apare cu `EXPIRY_WARNING_DAYS` zile înainte și rămâne până la expirare. */
export function expiryWarning(
  org: (OrgTerm & { subscription_term?: string | null; is_trial?: boolean | null }) | null | undefined,
  now: number = Date.now(),
): { expiresAt: string; trial: boolean; text: string } | null {
  const state = subscriptionState(org, now);
  if (state.kind !== "active") return null;
  if (new Date(state.expiresAt).getTime() - now > EXPIRY_WARNING_DAYS * DAY) return null;
  const trial = (org?.is_trial ?? false) || isTrialTerm(org?.subscription_term);
  return { expiresAt: state.expiresAt, trial, text: expiryWarningText(trial, state.expiresAt) };
}

/** „Abonamentul expiră pe 28.12.2026. După această dată accesul se oprește.” */
export function expiryWarningText(trial: boolean, expiresAt: string): string {
  return `${trial ? "Perioada gratuită" : "Abonamentul"} expiră pe ${expiryDate(expiresAt)}. După această dată accesul se oprește.`;
}

/** Text pentru banda agențiilor care au păstrat cele 5 zile anunțate. */
export function graceBannerText(daysLeft: number): string {
  return daysLeft === 1
    ? "Contul va fi suspendat mâine"
    : `Contul va fi suspendat în ${daysLeft} zile`;
}

/** Titlul contextual: perioadă gratuită încheiată vs. abonament plătit expirat. */
export function graceHeadline(isTrial?: boolean | null): string {
  return isTrial ? "Perioada ta gratuită s-a încheiat" : "Abonamentul a expirat";
}


/** Starea de facturare, derivată din câmpul unic de expirare și din `is_trial`. */
export type BillingStatus = "unlimited" | "trial" | "active" | "expired";

export type SubscriptionSummary = {
  status: BillingStatus;
  /** Textul principal afișat în Superadmin. */
  label: string;
  /** Detaliu secundar (zile rămase; grația numai la agențiile care au păstrat cele 5 zile anunțate). */
  detail: string | null;
  tone: "neutral" | "info" | "success" | "warning" | "danger";
};

/**
 * Textele afișate în Superadmin pentru perioada de acces a agenției: perioadă de probă,
 * abonament, fără termen sau expirat. O singură sursă pentru ambele pagini.
 */
export function subscriptionSummary(
  org:
    | (OrgTerm & { subscription_term?: string | null; is_trial?: boolean | null })
    | null
    | undefined,
  now: number = Date.now(),
): SubscriptionSummary {
  const state = subscriptionState(org, now);
  if (state.kind === "none") {
    return { status: "unlimited", label: "Fără termen", detail: null, tone: "neutral" };
  }
  const trial = (org?.is_trial ?? false) || isTrialTerm(org?.subscription_term);
  const until = formatDate(state.expiresAt);

  if (state.kind === "expired") {
    return {
      status: "expired",
      label: `${trial ? `${TRIAL_LABEL} expirată` : "Expirat"} la ${until}`,
      detail: null,
      tone: "danger",
    };
  }
  if (state.kind === "grace") {
    return {
      status: "expired",
      label: `${trial ? `${TRIAL_LABEL} expirată` : "Expirat"} la ${until}`,
      detail: `în perioada de grație, ${state.daysLeft} ${state.daysLeft === 1 ? "zi" : "zile"} rămase`,
      tone: "warning",
    };
  }
  return {
    status: trial ? "trial" : "active",
    label: `${trial ? TRIAL_LABEL : "Abonament"} până la ${until}`,
    detail: `${state.daysLeft} ${state.daysLeft === 1 ? "zi" : "zile"} rămase`,
    tone: trial ? "info" : "success",
  };
}
