import { AlertTriangle, Phone } from "lucide-react";
import { formatDate } from "@/lib/format";
import { expiryWarning, graceBannerText, graceHeadline, subscriptionState } from "@/lib/subscription";
import { CONTACT_PHONE_DISPLAY, EXPIRED_CALL_HREF } from "@/lib/subscription-expiry";
import type { CurrentUser } from "@/hooks/use-session";
import { SubscriptionRequestAction } from "@/components/app/SubscriptionRequestAction";

export type SubscriptionBannerState =
  | { kind: "warning"; text: string }
  | { kind: "grace"; text: string; detail: string }
  | null;

/**
 * Ce bandă vede administratorul agenției (agenții simpli nu au ce face cu reînnoirea):
 * - cu 7 zile înainte de expirare: „Abonamentul expiră pe <data>. După această dată accesul se oprește.”;
 * - numai la agențiile care au păstrat cele 5 zile anunțate înainte de regula nouă: banda roșie de până acum.
 * După expirare nu mai există bandă: accesul este oprit și apare ecranul de blocare.
 */
export function subscriptionBannerState(user: CurrentUser, now: number = Date.now()): SubscriptionBannerState {
  if (user.isSuperadmin || !user.isAdmin) return null;
  const warning = expiryWarning(user.organization, now);
  if (warning) return { kind: "warning", text: warning.text };
  const state = subscriptionState(user.organization, now);
  if (state.kind !== "grace") return null;
  return {
    kind: "grace",
    text: graceBannerText(state.daysLeft),
    detail: `${graceHeadline(user.organization?.is_trial ?? false)} pe ${formatDate(state.expiresAt)}.`,
  };
}

export function SubscriptionBanner({ user }: { user: CurrentUser }) {
  const state = subscriptionBannerState(user);
  if (!state) return null;
  const grace = state.kind === "grace";

  return (
    <div
      role="alert"
      className={
        grace
          ? "flex flex-wrap items-center justify-center gap-x-3 gap-y-1 border-b border-destructive/50 bg-destructive px-4 py-2 text-center text-sm font-semibold text-destructive-foreground"
          : "flex flex-wrap items-center justify-center gap-x-3 gap-y-1 border-b border-warning/40 bg-warning/15 px-4 py-2 text-center text-sm font-semibold text-warning-foreground"
      }
    >
      <AlertTriangle className="size-4 shrink-0" />
      <span>{state.text}</span>
      {grace ? <span className="font-normal opacity-90">{state.detail}</span> : null}
      <SubscriptionRequestAction user={user} />
      <a href={EXPIRED_CALL_HREF} className="inline-flex min-h-8 items-center gap-1.5 font-semibold underline underline-offset-4">
        <Phone className="size-4 shrink-0" aria-hidden />
        {CONTACT_PHONE_DISPLAY}
      </a>
    </div>
  );
}
