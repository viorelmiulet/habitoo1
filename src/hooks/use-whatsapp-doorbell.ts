import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export const WHATSAPP_QUERY_ROOT = "whatsapp";

type Room = { channel: ReturnType<typeof supabase.channel>; listeners: Set<() => void>; subscribedOnce: boolean };
const rooms = new Map<string, Room>();

/** O singură intrare pe subiectul privat al agentului, oricâte componente ascultă. */
function join(topic: string, listener: () => void): () => void {
  let room = rooms.get(topic);
  if (!room) {
    const created: Room = { channel: supabase.channel(topic, { config: { private: true } }), listeners: new Set(), subscribedOnce: false };
    created.channel
      .on("broadcast", { event: "changed" }, () => created.listeners.forEach((l) => l()))
      .subscribe((status) => {
        if (status !== "SUBSCRIBED") return;
        // După o reconectare, semnalele pierdute nu se reiau: reîncărcăm o dată.
        if (created.subscribedOnce) created.listeners.forEach((l) => l());
        created.subscribedOnce = true;
      });
    rooms.set(topic, created);
    room = created;
  }
  room.listeners.add(listener);
  const joined = room;
  return () => {
    joined.listeners.delete(listener);
    if (joined.listeners.size === 0) {
      rooms.delete(topic);
      void supabase.removeChannel(joined.channel);
    }
  };
}

/** Reîncarcă datele WhatsApp ale agentului la fiecare mesaj, stare sau șablon schimbat. */
export function useWhatsappDoorbell(userId: string | null | undefined) {
  const queryClient = useQueryClient();
  useEffect(() => {
    if (!userId) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const leave = join(`whatsapp:${userId}`, () => {
      if (timer) return;
      timer = setTimeout(() => {
        timer = null;
        void queryClient.invalidateQueries({ queryKey: [WHATSAPP_QUERY_ROOT] });
      }, 250);
    });
    return () => {
      if (timer) clearTimeout(timer);
      leave();
    };
  }, [queryClient, userId]);
}
