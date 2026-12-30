import { createFileRoute } from "@tanstack/react-router";

// NW1 — fontul Onest pentru e-mailurile newsletterului. Fișier public, fără date; antetul de partajare
// între site-uri este obligatoriu, altfel programele de e-mail nu încarcă fontul și rămân pe Arial.
export const Route = createFileRoute("/api/public/announcements/font")({
  server: {
    handlers: {
      GET: async () => {
        const { ONEST_WOFF2_BASE64 } = await import("@/lib/announcements/onest-font.server");
        const bytes = Uint8Array.from(atob(ONEST_WOFF2_BASE64), (c) => c.charCodeAt(0));
        return new Response(bytes, {
          headers: {
            "Content-Type": "font/woff2",
            "Content-Length": String(bytes.byteLength),
            "Access-Control-Allow-Origin": "*",
            "Cache-Control": "public, max-age=31536000, immutable",
            "X-Content-Type-Options": "nosniff",
          },
        });
      },
    },
  },
});
