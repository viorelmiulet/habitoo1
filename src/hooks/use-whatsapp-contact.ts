import { useCallback } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { WHATSAPP_QUERY_ROOT } from "@/hooks/use-whatsapp-doorbell";
import { getWhatsappContactState } from "@/lib/whatsapp/whatsapp.functions";
import { openWhatsappPanel, whatsappTargetFor, type WhatsappContactInput } from "@/lib/whatsapp/contact";

export const WHATSAPP_CONTACT_STATE_KEY = [WHATSAPP_QUERY_ROOT, "contact-state"] as const;

/**
 * Singurul loc care știe dacă agentul curent are WhatsApp conectat în Habitoo.
 * `open` întoarce `false` când conversația nu se poate deschide aici (neconectat sau fără client
 * identificabil); apelantul folosește atunci linkul wa.me.
 */
export function useWhatsappContact() {
  const load = useServerFn(getWhatsappContactState);
  const q = useQuery({ queryKey: WHATSAPP_CONTACT_STATE_KEY, queryFn: () => load(), staleTime: 30_000 });
  const connected = q.data?.connected === true;
  const open = useCallback(
    (input: WhatsappContactInput): boolean => {
      if (!connected) return false;
      const target = whatsappTargetFor(input);
      if (!target) return false;
      openWhatsappPanel({ target, text: input.text, title: input.title });
      return true;
    },
    [connected],
  );
  return { connected, open };
}
