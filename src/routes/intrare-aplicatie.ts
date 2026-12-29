import { createFileRoute } from "@tanstack/react-router";

import { handoffPageHeaders, handoffPageHtml } from "@/lib/mobile-google-handoff-page";

// Pagina deschisă de aplicația de telefon pentru „Continuă cu Google”: HTML de sine stătător, fără aplicația
// site-ului, ca sesiunea site-ului din acest browser să nu fie nici citită, nici înlocuită.
export const Route = createFileRoute("/intrare-aplicatie")({
  server: {
    handlers: {
      GET: async () => {
        const nonce = crypto.randomUUID().replace(/-/g, "");
        return new Response(handoffPageHtml(nonce), { headers: handoffPageHeaders(nonce) });
      },
    },
  },
});
