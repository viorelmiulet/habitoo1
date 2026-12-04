/**
 * POST /api/public/requests/upsert — retras. Habitoo nu mai colectează cereri din Facebook,
 * așa că importul este refuzat fără nicio scriere; ruta rămâne doar ca hbsync să primească
 * un răspuns clar în loc de 404.
 */
import { createFileRoute } from "@tanstack/react-router";

export const REQUESTS_IMPORT_RETIRED = "Importul cererilor din Facebook a fost oprit. Nu mai trimite cereri către Habitoo.";

export const Route = createFileRoute("/api/public/requests/upsert")({
  server: {
    handlers: {
      POST: async () =>
        new Response(JSON.stringify({ success: false, error: "import_retired", message: REQUESTS_IMPORT_RETIRED }), {
          status: 410,
          headers: { "Content-Type": "application/json" },
        }),
    },
  },
});
