import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { ActionNotice, OwnerReports } from "@/lib/api-schemas/mobile-property-actions";
import { apiGet, apiHandlers, apiPost, apiPut } from "@/lib/api-route";

const actions = () => import("@/lib/mobile-property-actions.server");
const ID = z.object({ id: z.uuid() });

export const Route = createFileRoute("/api/public/mobile/properties/$id/owner-report")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "getMobileOwnerReports",
        summary: "Raportul pentru proprietar: setarea și istoricul.",
        input: ID,
        output: OwnerReports,
        handler: async ({ input, supabase, userId }) => (await actions()).mobileOwnerReports({ supabase, userId }, input.id),
      }),
      apiPut({
        name: "saveMobileOwnerReportSetting",
        summary: "Pornește sau oprește raportul lunar pentru proprietar.",
        input: z.object({ id: z.uuid(), enabled: z.boolean() }),
        output: ActionNotice,
        handler: async ({ input, supabase, userId }) => (await actions()).mobileSaveOwnerReportSetting({ supabase, userId }, input.id, input.enabled),
      }),
      apiPost({
        name: "generateMobileOwnerReport",
        summary: "Generează raportul lunii încheiate ca ciornă; nu trimite nimic.",
        input: ID,
        output: ActionNotice,
        handler: async ({ input, supabase, userId }) => (await actions()).mobileGenerateOwnerReport({ supabase, userId }, input.id),
      }),
    ),
  },
});
