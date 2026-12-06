import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useWhatsappDoorbell, WHATSAPP_QUERY_ROOT } from "@/hooks/use-whatsapp-doorbell";
import { getWhatsappUnread } from "@/lib/whatsapp/inbox.functions";

/** Câte conversații WhatsApp ale utilizatorului au mesaje primite necitite (insigna din meniu). */
export function useWhatsappUnread(userId: string | null | undefined, enabled = true): number {
  const load = useServerFn(getWhatsappUnread);
  const q = useQuery({
    queryKey: [WHATSAPP_QUERY_ROOT, "unread", userId],
    enabled: enabled && Boolean(userId),
    queryFn: () => load(),
    refetchInterval: (query) => (query.state.data?.active ? 60_000 : false),
  });
  // Semnalul live se ascultă doar pentru cine are o conexiune WhatsApp.
  useWhatsappDoorbell(q.data?.active ? userId : null);
  return q.data?.count ?? 0;
}
