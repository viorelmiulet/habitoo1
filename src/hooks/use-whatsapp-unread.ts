import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useWhatsappDoorbell, WHATSAPP_QUERY_ROOT } from "@/hooks/use-whatsapp-doorbell";
import { getWhatsappUnread } from "@/lib/whatsapp/inbox.functions";

/** Câte conversații WhatsApp ale utilizatorului au mesaje primite necitite (insigna din meniu). */
export function useWhatsappUnread(userId: string | null | undefined, enabled = true): number {
  return useWhatsappUnreadState(userId, enabled).count;
}

/** Numărul de necitite plus `loaded`: adevărat după prima încărcare, ca insigna să pulseze doar la mesaje noi. */
export function useWhatsappUnreadState(userId: string | null | undefined, enabled = true): { count: number; loaded: boolean } {
  const load = useServerFn(getWhatsappUnread);
  const q = useQuery({
    queryKey: [WHATSAPP_QUERY_ROOT, "unread", userId],
    enabled: enabled && Boolean(userId),
    queryFn: () => load(),
    refetchInterval: (query) => (query.state.data?.active ? 60_000 : false),
  });
  // Semnalul live se ascultă doar pentru cine are o conexiune WhatsApp.
  useWhatsappDoorbell(q.data?.active ? userId : null);
  return { count: q.data?.count ?? 0, loaded: q.data !== undefined };
}
