import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { HabiConversation } from "@/lib/api-schemas/mobile";
import { apiGet, apiHandlers } from "@/lib/api-route";
import { plainAnswer } from "@/lib/mobile-habi";

export const Route = createFileRoute("/api/public/mobile/habi/conversation")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "getMobileHabiConversation",
        summary: "Mesajele unei conversații proprii cu Habi. O conversație a altcuiva nu întoarce nimic.",
        input: z.object({ id: z.uuid() }),
        output: HabiConversation,
        handler: async ({ input, userId }) => {
          const { chatConversationForUser } = await import("@/lib/ai/assistant/cores.server");
          const rows = await chatConversationForUser(userId, input.id);
          return { messages: rows.map((row) => ({ id: row.id, mine: row.role === "user", content: row.role === "user" ? row.content : plainAnswer(row.content), ...(row.failed ? { failed: true } : {}), ...(row.stopped ? { stopped: true } : {}) })) };
        },
      }),
    ),
  },
});
