import { forwardRef, type AnchorHTMLAttributes, type MouseEvent, type ReactNode } from "react";
import { useWhatsappContact } from "@/hooks/use-whatsapp-contact";
import { WHATSAPP_CONNECT_HINT, whatsappTargetFor, type WhatsappContactInput } from "@/lib/whatsapp/contact";

type Props = Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href" | "onClick"> &
  Omit<WhatsappContactInput, "title"> & {
    /** Numele clientului, pentru titlul panoului. */
    clientName?: string | null;
    /** Linkul wa.me folosit când agentul nu e conectat. */
    href: string;
    /** În fișa lead-ului / contactului: comută pe fila WhatsApp în loc să deschidă panoul. */
    onOpenInPlace?: () => void;
    children: ReactNode;
  };

/**
 * Buton „WhatsApp” către un client. Conectat: deschide conversația din Habitoo (nu trimite nimic).
 * Neconectat: linkul wa.me de până acum, cu îndemnul de conectare.
 */
export const WhatsappLink = forwardRef<HTMLElement, Props>(function WhatsappLink(
  { href, contactId, leadId, phone, text, clientName, onOpenInPlace, children, target: _t, rel: _r, ...rest },
  ref,
) {
  const { connected, open } = useWhatsappContact();
  const input = { contactId, leadId, phone, text, title: clientName };
  if (connected && (onOpenInPlace || whatsappTargetFor(input))) {
    const onClick = (e: MouseEvent) => {
      e.preventDefault();
      if (onOpenInPlace) onOpenInPlace();
      else open(input);
    };
    return (
      <button {...(rest as object)} ref={ref as never} type="button" data-whatsapp-in-app onClick={onClick}>
        {children}
      </button>
    );
  }
  return (
    <a {...rest} ref={ref as never} href={href} target="_blank" rel="noreferrer" title={connected ? rest.title : WHATSAPP_CONNECT_HINT}>
      {children}
    </a>
  );
});
