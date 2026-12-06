// Butoanele „WhatsApp” către clienți: conversația din Habitoo când agentul e conectat, altfel linkul wa.me.
// Fără importuri de server: e folosit de componente.
import { useSyncExternalStore } from "react";
import { normalizeWhatsappPhone, type WhatsappTarget } from "./templates";

export const WHATSAPP_CONNECT_HINT = "Conectează WhatsApp în Setări → Integrări ca să scrii direct din Habitoo";

export type WhatsappContactInput = {
  contactId?: string | null;
  leadId?: string | null;
  phone?: string | null;
  /** Text pregătit: se pune în câmpul de mesaj, nu se trimite. */
  text?: string | null;
  /** Numele clientului, pentru titlul panoului. */
  title?: string | null;
};

/** Fișa are prioritate; fără fișă, conversația se deschide după număr. `null` = nu se poate deschide în Habitoo. */
export function whatsappTargetFor(input: WhatsappContactInput): WhatsappTarget | null {
  if (input.contactId) return { contactId: input.contactId };
  if (input.leadId) return { leadId: input.leadId };
  const phone = normalizeWhatsappPhone(input.phone);
  return phone ? { phone } : null;
}

export type WhatsappPanelRequest = { target: WhatsappTarget; text: string; title: string | null; nonce: number };

let current: WhatsappPanelRequest | null = null;
let nonce = 0;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function openWhatsappPanel(req: { target: WhatsappTarget; text?: string | null; title?: string | null }) {
  current = { target: req.target, text: req.text ?? "", title: req.title ?? null, nonce: ++nonce };
  emit();
}
export function closeWhatsappPanel() {
  if (!current) return;
  current = null;
  emit();
}
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
export function useWhatsappPanelRequest(): WhatsappPanelRequest | null {
  return useSyncExternalStore(subscribe, () => current, () => null);
}
