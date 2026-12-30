import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

/** „Oprește”: întrerupe răspunsul în lucru al utilizatorului conectat. Un identificator al altcuiva nu oprește nimic. */
export const Route = createFileRoute("/api/public/habi/stop")({
  server: {
    handlers: {
      OPTIONS: async () => {
        const { HABI_STREAM_CORS } = await import("@/lib/ai/assistant/habi-stream.server");
        return new Response(null, { status: 204, headers: HABI_STREAM_CORS });
      },
      POST: async ({ request }) => {
        const { HABI_STREAM_CORS, habiStreamCaller } = await import("@/lib/ai/assistant/habi-stream.server");
        const caller = await habiStreamCaller(request).catch(() => null);
        if (!caller) return Response.json({ message: "Conectează-te din nou." }, { status: 401, headers: HABI_STREAM_CORS });
        const input = z.object({ turnId: z.string().uuid() }).safeParse(await request.json().catch(() => null));
        if (!input.success) return Response.json({ message: "Cererea nu este validă." }, { status: 400, headers: HABI_STREAM_CORS });
        const { requestHabiStop } = await import("@/lib/ai/assistant/habi-stop.server");
        await requestHabiStop(caller.userId, input.data.turnId);
        return new Response(null, { status: 204, headers: HABI_STREAM_CORS });
      },
    },
  },
});
