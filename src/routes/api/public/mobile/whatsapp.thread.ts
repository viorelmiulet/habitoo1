import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { WhatsappSend, WhatsappTarget, WhatsappThread } from "@/lib/api-schemas/mobile";
import { apiError, apiGet, apiHandlers, apiPost, apiPut } from "@/lib/api-route";
import { assertMobileOrgActive } from "@/lib/mobile-api.server";
import { toMobileThread, whatsappTarget } from "@/lib/mobile-inbox";

export const Route = createFileRoute("/api/public/mobile/whatsapp/thread")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "getMobileWhatsappThread",
        summary: "Conversația WhatsApp a agentului cu un client: după contact, lead sau număr.",
        input: WhatsappTarget,
        output: WhatsappThread,
        handler: async ({ input, supabase, userId }) => {
          await assertMobileOrgActive(userId);
          const { loadWhatsappConversation } = await import("@/lib/whatsapp/messaging.server");
          return toMobileThread(await loadWhatsappConversation(supabase, userId, whatsappTarget(input)));
        },
      }),
      apiPost({
        name: "sendMobileWhatsappText",
        summary: "Trimite un mesaj text de pe numărul agentului, cu aceleași limite ca pe site; întoarce conversația la zi.",
        input: WhatsappSend,
        output: WhatsappThread,
        handler: async ({ input, supabase, userId }) => {
          await assertMobileOrgActive(userId);
          const m = await import("@/lib/whatsapp/messaging.server");
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          const target = whatsappTarget(input);
          // Numărul vine din fișa pe care agentul o poate citi, nu din telefon; conexiunea e mereu a apelantului.
          const conv = await m.loadWhatsappConversation(supabase, userId, target);
          try {
            await m.assertWhatsappSendAllowed(userId);
            await m.sendWhatsappText(supabaseAdmin, { userId, phone: conv.phone, text: input.text });
          } catch (problem) {
            if (problem instanceof m.WhatsappSendError) throw apiError(400, problem.message);
            console.error("[mobile whatsapp] send failed", { name: problem instanceof Error ? problem.name : "unknown" });
            throw apiError(400, "Mesajul nu a putut fi trimis. Încearcă din nou.");
          }
          return toMobileThread(await m.loadWhatsappConversation(supabase, userId, target));
        },
      }),
      apiPut({
        name: "markMobileWhatsappRead",
        summary: "Marchează citite mesajele primite din conversația deschisă.",
        input: WhatsappTarget,
        output: z.object({ ok: z.boolean() }),
        handler: async ({ input, supabase, userId }) => {
          await assertMobileOrgActive(userId);
          const { resolveTargetPhones } = await import("@/lib/whatsapp/messaging.server");
          const resolved = await resolveTargetPhones(supabase, whatsappTarget(input));
          if (!resolved || (!resolved.phones.length && !resolved.contactId)) return { ok: false };
          const { error } = await supabase.rpc("whatsapp_mark_read", resolved.contactId ? { _phones: resolved.phones, _contact: resolved.contactId } : { _phones: resolved.phones });
          return { ok: !error };
        },
      }),
    ),
  },
});
