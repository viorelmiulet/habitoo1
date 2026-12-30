import { createFileRoute } from "@tanstack/react-router";

const done = () => new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });

// Pagina de intrare anunță aici pașii ei, pentru jurnal. Trec numai un identificator scurt, un pas dintr-o
// listă fixă și, la eroare, un cod dintr-o listă fixă; limita de cereri este ținută în bază. Răspunsul este
// mereu același, ca să nu spună nimic celui care întreabă.
export const Route = createFileRoute("/api/mobile-google-handoff-step")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        try {
          const length = Number(request.headers.get("Content-Length") ?? "0");
          if (length > 200) return done();
          const text = await request.text();
          const { handoffStepAllowed, logHandoffStep, recordHandoffStep } = await import("@/lib/mobile-google-handoff.server");
          await recordHandoffStep(text, { allowed: handoffStepAllowed, log: logHandoffStep });
        } catch {
          // Jurnalul nu oprește niciodată intrarea.
        }
        return done();
      },
    },
  },
});
