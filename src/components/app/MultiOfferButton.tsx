import { WhatsappIcon } from "@/components/icons/WhatsappIcon";
import { Button } from "@/components/ui/button";
import { WhatsappLink } from "@/components/app/whatsapp/WhatsappLink";
import { planMultiOffer, type OfferChoice } from "@/lib/client-messages";

/**
 * Mai multe oferte potrivite într-un singur mesaj pregătit. Deschide conversația din Habitoo
 * (sau linkul wa.me fără WhatsApp conectat); nu trimite nimic.
 */
export function MultiOfferButton({
  choices,
  selected,
  firstName,
  signature,
  phone,
  contactId,
  leadId,
  clientName,
}: {
  choices: OfferChoice[];
  /** `true` când agentul a bifat ofertele; altfel butonul ia toate potrivirile. */
  selected: boolean;
  firstName?: string | null;
  signature?: string | null;
  phone: string | null | undefined;
  contactId?: string | null;
  leadId?: string | null;
  clientName?: string | null;
}) {
  const digits = (phone ?? "").replace(/[^0-9]/g, "");
  if (!digits) return null;
  const plan = planMultiOffer({ firstName, choices, signature });
  const label = selected ? `Trimite selectate (${plan.offers.length})` : "Trimite toate";
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2" data-multi-offer>
      {plan.text ? (
        <Button size="sm" asChild>
          <WhatsappLink
            href={`https://wa.me/${digits}?text=${encodeURIComponent(plan.text)}`}
            contactId={contactId ?? null}
            leadId={leadId ?? null}
            phone={phone ?? null}
            text={plan.text}
            clientName={clientName ?? null}
          >
            <WhatsappIcon className="mr-1 size-3.5" aria-hidden /> {label}
          </WhatsappLink>
        </Button>
      ) : (
        <Button size="sm" disabled>
          <WhatsappIcon className="mr-1 size-3.5" aria-hidden /> {label}
        </Button>
      )}
      {plan.note ? <p className="min-w-0 text-xs text-muted-foreground">{plan.note}</p> : null}
    </div>
  );
}
