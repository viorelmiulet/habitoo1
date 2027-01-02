import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { ActionNotice, OwnerReportLinks } from "@/lib/api-schemas/mobile-property-actions";
import { apiGet, apiHandlers, apiPost } from "@/lib/api-route";

const actions = () => import("@/lib/mobile-property-actions.server");
const ID = z.object({ id: z.uuid() });

export const Route = createFileRoute("/api/public/mobile/owner-reports/$id")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "getMobileOwnerReportLinks",
        summary: "Adresa PDF-ului unui raport și textul scurt pentru WhatsApp.",
        input: ID,
        output: OwnerReportLinks,
        handler: async ({ input, supabase, userId }) => (await actions()).mobileOwnerReportLinks({ supabase, userId }, input.id),
      }),
      apiPost({
        name: "actMobileOwnerReport",
        summary: "Trimite raportul pe e-mail, îl marchează trimis pe WhatsApp sau îl omite.",
        input: z.object({ id: z.uuid(), action: z.enum(["email", "skip", "whatsapp"]) }),
        output: ActionNotice,
        handler: async ({ input, supabase, userId }) => (await actions()).mobileOwnerReportAction({ supabase, userId }, input.id, input.action),
      }),
    ),
  },
});
