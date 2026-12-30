/**
 * Fluxul unui răspuns al lui Habi (HR2): aceleași verificări și același drum ca trimiterea obișnuită, cu starea și
 * textul trimise ecranului pe măsură ce apar. Ultima linie este răspunsul întreg, în forma căii obișnuite: de acolo vin
 * avertismentele, propunerea de aprobat și sursele. Nimic tehnic nu ajunge pe flux: numai texte scrise de noi.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

import type { Database } from "@/integrations/supabase/types";
import { keepAliveUntilSettled } from "@/lib/after-response";
import { HABI_PRESET_KEYS } from "@/lib/ai/assistant/habi";
import { encodeHabiEvent, HABI_STATUS_START, HABI_STREAM_TYPE, type HabiStreamEvent } from "@/lib/ai/assistant/habi-stream";
import { habiStopRequested, registerHabiTurn } from "@/lib/ai/assistant/habi-stop.server";
import { CHAT_ERROR } from "@/lib/ai/assistant/turn-text";
import { AI_MAX_MESSAGE_CHARS } from "@/lib/ai/usage/limits";

const id = z.string().uuid().nullable().optional();
export const HabiStreamInput = z.object({
  /** Cine cere: panoul de pe site sau aplicația de telefon. Fiecare primește la final forma căii lui obișnuite. */
  surface: z.enum(["web", "mobile"]),
  /** Identificatorul acestui răspuns, ales de ecran: cu el se cere oprirea. */
  turnId: z.string().uuid(),
  message: z.string().trim().min(1).max(AI_MAX_MESSAGE_CHARS + 1),
  conversationId: id,
  newConversationId: id,
  propertyId: id,
  leadId: id,
  contactId: id,
  home: z.boolean().optional(),
  shortcut: z.enum(["daily", ...HABI_PRESET_KEYS]).nullable().optional(),
});
export type HabiStreamInput = z.infer<typeof HabiStreamInput>;

export const HABI_STREAM_CORS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Authorization, Content-Type, API-Version, App-Version, App-Platform, App-Env",
};

/** Mesajul în română al unei opriri de acces, fără prefixul de cod. */
function refusal(problem: unknown): string {
  const raw = problem instanceof Error ? problem.message : "";
  return raw.replace(/^[A-Z_]+(?::[a-z_]+)?:\s*/, "").trim() || "Contul agenției nu are acces.";
}

type Deps = {
  assertActive: (userId: string) => Promise<void>;
  /** Un răspuns pentru site sau pentru telefon, cu ecranul care ascultă și oprirea. */
  turn: (input: HabiStreamInput, live: { onEvent: (event: Extract<HabiStreamEvent, { t: "status" | "text" | "reset" }>) => void; signal: AbortSignal }) => Promise<unknown>;
  stopRequested: (userId: string, turnId: string) => Promise<boolean>;
};

function defaultDeps(db: SupabaseClient<Database>, userId: string): Deps {
  return {
    assertActive: async (user) => {
      const { assertOrgActive } = await import("@/lib/org-access.server");
      await assertOrgActive(user);
    },
    turn: async (input, live) => {
      if (input.surface === "mobile") {
        const { runMobileHabiTurn } = await import("@/lib/mobile-habi.server");
        return runMobileHabiTurn(db, userId, input, live);
      }
      const { chatTurnForUser } = await import("@/lib/ai/assistant/cores.server");
      return chatTurnForUser(db, userId, input, live);
    },
    stopRequested: habiStopRequested,
  };
}

/** Răspunsul HTTP al fluxului, pentru un utilizator deja autentificat. */
export function habiStreamResponse(db: SupabaseClient<Database>, userId: string, input: HabiStreamInput, deps: Deps = defaultDeps(db, userId)): Response {
  const encoder = new TextEncoder();
  const stop = new AbortController();
  const unregister = registerHabiTurn(userId, input.turnId, stop);
  let open = true;
  let controller: ReadableStreamDefaultController<Uint8Array> | null = null;
  const send = (event: HabiStreamEvent) => {
    if (!open || !controller) return;
    try {
      controller.enqueue(encoder.encode(encodeHabiEvent(event)));
    } catch {
      open = false;
    }
  };
  // Ecranul nu mai ascultă. Cu semnul de oprire, răspunsul se întrerupe; fără el, este o legătură căzută și răspunsul
  // se termină și se salvează, ca ecranul să-l poată cere.
  const closed = async () => {
    if (!open) return;
    open = false;
    if (await deps.stopRequested(userId, input.turnId)) stop.abort();
  };

  const work = async () => {
    try {
      send({ t: "status", text: HABI_STATUS_START });
      try {
        await deps.assertActive(userId);
      } catch (problem) {
        send({ t: "error", message: refusal(problem) });
        return;
      }
      const result = await deps.turn(input, { onEvent: send, signal: stop.signal });
      send({ t: "done", result });
    } catch (error) {
      console.error("[ai] stream failed", error instanceof Error ? error.message : "");
      send({ t: "error", message: CHAT_ERROR });
    } finally {
      unregister();
      if (open && controller) {
        open = false;
        try {
          controller.close();
        } catch {
          /* deja închis */
        }
      }
    }
  };

  const body = new ReadableStream<Uint8Array>({
    start(streamController) {
      controller = streamController;
      // Răspunsul își continuă drumul și după ce ecranul închide legătura.
      keepAliveUntilSettled(work());
    },
    cancel() {
      void closed();
    },
  });
  return new Response(body, {
    status: 200,
    headers: { ...HABI_STREAM_CORS, "Content-Type": `${HABI_STREAM_TYPE}; charset=utf-8`, "Cache-Control": "no-store, no-transform", "X-Accel-Buffering": "no" },
  });
}

/** Utilizatorul cererii și clientul care citește cu drepturile lui; `null` = neautentificat. */
export async function habiStreamCaller(request: Request): Promise<{ userId: string; db: SupabaseClient<Database> } | null> {
  const { authenticateApiRequest } = await import("@/lib/supabase-auth-api.server");
  const identity = await authenticateApiRequest(request, false);
  if (!identity?.userId) return null;
  const token = await identity.getDataAccessToken();
  const url = process.env["SUPABASE_URL"];
  const key = process.env["SUPABASE_PUBLISHABLE_KEY"];
  if (!token || !url || !key) return null;
  const { createClient } = await import("@supabase/supabase-js");
  const db = createClient<Database>(url, key, {
    global: {
      fetch: (target, init) => {
        const headers = new Headers(typeof Request !== "undefined" && target instanceof Request ? target.headers : undefined);
        if (init?.headers) new Headers(init.headers).forEach((value, name) => headers.set(name, value));
        headers.set("Authorization", `Bearer ${token}`);
        headers.set("apikey", key);
        return fetch(target, { ...init, headers });
      },
    },
    auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
  });
  return { userId: identity.userId, db };
}
