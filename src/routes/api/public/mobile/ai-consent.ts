import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { aiConsentRequired, aiConsentVersion, aiConsentView } from "@/lib/ai-consent";
import { apiError, apiGet, apiHandlers, apiPost } from "@/lib/api-route";

const Consent = z.object({
  required: z.boolean(),
  accepted: z.boolean(),
  version: z.string(),
  status: z.string(),
  title: z.string(),
  intro: z.string(),
  sections: z.array(z.object({ title: z.string(), lines: z.array(z.string()) })),
  providersTitle: z.string(),
  providers: z.array(z.object({ name: z.string(), receives: z.string() })),
  accept: z.string(),
  decline: z.string(),
  withdraw: z.string(),
  privacyLabel: z.string(),
  privacyUrl: z.string(),
});

async function view(request: Request, supabase: Parameters<typeof import("@/lib/ai-consent.server").readAiConsentRow>[0], userId: string) {
  const { consentHeaders, museTextProviderOn, readAiConsentRow } = await import("@/lib/ai-consent.server");
  const { phoneLinkBase, phonePageUrl } = await import("@/lib/mobile-links");
  const [museOn, row] = await Promise.all([museTextProviderOn(), readAiConsentRow(supabase, userId)]);
  const headers = consentHeaders(request);
  return aiConsentView({ row, museOn, required: aiConsentRequired(headers.platform, headers.appVersion), privacyUrl: phonePageUrl(phoneLinkBase(request), "/politica-de-confidentialitate") });
}

export const Route = createFileRoute("/api/public/mobile/ai-consent")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "getMobileAiConsent",
        summary: "Acordul pentru AI al celui conectat și textul de arătat: ce date pleacă, cine le primește și pentru ce.",
        output: Consent,
        handler: async ({ request, supabase, userId }) => view(request, supabase, userId),
      }),
      apiPost({
        name: "setMobileAiConsent",
        summary: "Dă sau retrage acordul pentru AI al celui conectat. Acceptul este valabil numai pentru versiunea de azi a textului.",
        input: z.object({ accept: z.boolean(), version: z.string().min(1).max(60) }),
        output: Consent,
        handler: async ({ input, request, supabase, userId }) => {
          const { museTextProviderOn } = await import("@/lib/ai-consent.server");
          const current = aiConsentVersion(await museTextProviderOn());
          // Un accept dat pe un text mai vechi nu se salvează: ecranul primește textul de azi și întreabă din nou.
          if (input.accept && input.version !== current) throw apiError(409, "Textul acordului s-a schimbat între timp. Citește-l din nou și alege.");
          const { error } = await supabase.rpc("ai_consent_set", { _version: input.accept ? current : input.version, _accept: input.accept });
          if (error) throw apiError(500, "Alegerea nu a putut fi salvată. Încearcă din nou.");
          return view(request, supabase, userId);
        },
      }),
    ),
  },
});
