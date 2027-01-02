import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { AGENCY_BANK_SETTINGS_LINK } from "@/lib/agency-bank";
import { RESERVATION_IBAN_ADMIN_ACTION, RESERVATION_IBAN_AGENT_HINT, RESERVATION_IBAN_NOTICE } from "@/lib/contracts/reservation";

/**
 * RZ2A-final: atenționările de pe fișa unei ciorne de rezervare — fragmentele schimbate de mână (calculate pe
 * server) și lipsa IBAN-ului la plata prin transfer, care din RZ7 doar atenționează. Numai afișare; regulile rămân pe server.
 */
export function ReservationNotices({ warnings, ibanMissing, admin }: { warnings: readonly string[]; ibanMissing: boolean; admin: boolean }) {
  if (warnings.length === 0 && !ibanMissing) return null;
  return (
    <div className="space-y-3" data-reservation-notices>
      {ibanMissing ? (
        <div role="alert" className="flex flex-col gap-3 rounded-[14px] border border-gold/40 bg-gold-tint px-4 py-3 text-sm text-foreground sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0 space-y-1">
            <p className="font-medium">{RESERVATION_IBAN_NOTICE}</p>
            {admin ? null : <p className="text-muted-foreground">{RESERVATION_IBAN_AGENT_HINT}</p>}
          </div>
          {admin ? (
            <Button asChild size="sm" className="shrink-0">
              <Link {...AGENCY_BANK_SETTINGS_LINK}>{RESERVATION_IBAN_ADMIN_ACTION}</Link>
            </Button>
          ) : null}
        </div>
      ) : null}
      {warnings.map((message) => (
        <p key={message} role="alert" className="rounded-[14px] border border-gold/40 bg-gold-tint px-4 py-3 text-sm text-foreground">{message}</p>
      ))}
    </div>
  );
}
