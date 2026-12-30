import { createFileRoute } from "@tanstack/react-router";

/**
 * Răspunsul lui Habi pe măsură ce este scris, pentru site și pentru aplicația de telefon. Nu este o operație din
 * contractul telefonului: întoarce un flux, nu un obiect. Aplicațiile instalate folosesc mai departe operația
 * `sendMobileHabiMessage`, iar cele noi trec la ea singure când fluxul lipsește.
 */
export const Route = createFileRoute("/api/public/habi/stream")({
  server: {
    handlers: {
      OPTIONS: async () => {
        const { HABI_STREAM_CORS } = await import("@/lib/ai/assistant/habi-stream.server");
        return new Response(null, { status: 204, headers: HABI_STREAM_CORS });
      },
      POST: async ({ request }) => {
        const { HABI_STREAM_CORS, HabiStreamInput, habiStreamCaller, habiStreamResponse } = await import("@/lib/ai/assistant/habi-stream.server");
        const refuse = (status: number, message: string) => Response.json({ message }, { status, headers: HABI_STREAM_CORS });
        const caller = await habiStreamCaller(request).catch(() => null);
        if (!caller) return refuse(401, "Conectează-te din nou.");
        const input = HabiStreamInput.safeParse(await request.json().catch(() => null));
        if (!input.success) return refuse(400, "Cererea nu este validă.");
        return habiStreamResponse(caller.db, caller.userId, input.data);
      },
    },
  },
});
