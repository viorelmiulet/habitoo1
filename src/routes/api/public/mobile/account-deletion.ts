import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { apiGet, apiHandlers, apiPost } from "@/lib/api-route";

const View = z.object({
  state: z.enum(["agent", "sole_admin", "platform_admin", "no_admin", "unavailable"]),
  title: z.string(),
  refusal: z.string().nullable(),
  intro: z.string(),
  points: z.array(z.string()),
  kept: z.string().nullable(),
  deadline: z.string(),
  passwordLabel: z.string(),
  passwordHint: z.string(),
  agency: z.object({ name: z.string(), label: z.string(), hint: z.string() }).nullable(),
  confirm: z.string(),
  button: z.string(),
  cancel: z.string(),
  // DA6: câmpuri adăugate; versiunile instalate nu le citesc și confirmă cu parola.
  confirmWith: z.enum(["password", "google"]).optional(),
  google: z.object({ label: z.string(), hint: z.string(), button: z.string(), done: z.string() }).nullable().optional(),
});

export const Route = createFileRoute("/api/public/mobile/account-deletion")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "getMobileAccountDeletion",
        summary: "Ce înseamnă „Șterge contul” pentru cel conectat: urmările, termenul și ce are de confirmat. Nu schimbă nimic.",
        output: View,
        handler: async ({ userId, request }) => {
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          const { realSelfDeletionPorts, selfDeletionInfo } = await import("@/lib/account-self-deletion.server");
          return selfDeletionInfo(realSelfDeletionPorts(supabaseAdmin), userId, { platform: request.headers.get("App-Platform") });
        },
      }),
      apiPost({
        name: "requestMobileAccountDeletion",
        summary: "Cere ștergerea contului celui conectat, cu parola scrisă din nou sau, la contul fără parolă, cu o intrare cu Google făcută din nou. Accesul se închide pe loc; datele se șterg la termen.",
        input: z.object({
          requestId: z.uuid(),
          // DA6: parola a devenit opțională, iar `reauthToken` s-a adăugat; serverul cere mereu una dintre ele.
          password: z.string().min(1).max(200).optional(),
          reauthToken: z.string().min(1).max(8000).optional(),
          agencyName: z.string().max(200).optional(),
          confirmed: z.literal(true),
        }),
        output: z.object({ done: z.boolean(), title: z.string().nullable(), message: z.string() }),
        handler: async ({ input, userId, request }) => {
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          const { realSelfDeletionPorts, requestSelfDeletion } = await import("@/lib/account-self-deletion.server");
          // Contul este mereu al celui conectat: cererea nu poate numi alt utilizator.
          const accessToken = /^Bearer\s+(.+)$/i.exec(request.headers.get("Authorization") ?? "")?.[1] ?? null;
          const answer = await requestSelfDeletion(realSelfDeletionPorts(supabaseAdmin), userId, { requestId: input.requestId, password: input.password, reauthToken: input.reauthToken, agencyName: input.agencyName, accessToken });
          return answer.done ? { done: true, title: answer.title, message: answer.message } : { done: false, title: null, message: answer.message };
        },
      }),
    ),
  },
});
