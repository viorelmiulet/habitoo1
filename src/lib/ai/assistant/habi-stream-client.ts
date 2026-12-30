/** Partea de browser a fluxului lui Habi: deschide fluxul cu sesiunea utilizatorului și cere oprirea. */
import { supabase } from "@/integrations/supabase/client";
import { HABI_STOP_PATH, HABI_STREAM_PATH, type HabiStreamOpen } from "./habi-stream";

async function headers(): Promise<Record<string, string>> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error("Fără sesiune.");
  return { "Content-Type": "application/json", Authorization: `Bearer ${token}` };
}

async function* chunksOf(body: ReadableStream<Uint8Array>): AsyncGenerator<Uint8Array> {
  const reader = body.getReader();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return;
      if (value) yield value;
    }
  } finally {
    reader.releaseLock();
  }
}

export async function openHabiStream(body: Record<string, unknown>, signal: AbortSignal): Promise<HabiStreamOpen> {
  const response = await fetch(HABI_STREAM_PATH, { method: "POST", headers: await headers(), body: JSON.stringify(body), signal });
  return { status: response.status, chunks: response.ok && response.body ? chunksOf(response.body) : null };
}

/** Anunță serverul că utilizatorul a oprit răspunsul. Un eșec nu oprește ecranul: fluxul se închide oricum. */
export async function stopHabiStream(turnId: string): Promise<void> {
  try {
    await fetch(HABI_STOP_PATH, { method: "POST", headers: await headers(), body: JSON.stringify({ turnId }), keepalive: true });
  } catch {
    /* Fără legătură, serverul află de oprire doar dacă îi ajunge cererea. */
  }
}
