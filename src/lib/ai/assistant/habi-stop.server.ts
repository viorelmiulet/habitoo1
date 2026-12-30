/**
 * „Oprește” (HR2). O legătură căzută și o oprire arată la fel pentru server: fluxul se închide. De aceea oprirea se
 * cere explicit: ecranul o anunță întâi aici, apoi închide fluxul. Cererea de oprire poate ajunge pe alt server decât
 * cel care scrie răspunsul, deci lasă și un semn în trasare, pe care fluxul îl caută când se închide. Fără semn,
 * închiderea este o legătură căzută: răspunsul se termină și se salvează.
 */
export const HABI_STOP_TRACE = "habi.stop";

const running = new Map<string, AbortController>();
const keyOf = (userId: string, turnId: string) => `${userId}:${turnId}`;

/** Ține oprirea unui răspuns în lucru. Funcția întoarsă o scoate la final. */
export function registerHabiTurn(userId: string, turnId: string, controller: AbortController): () => void {
  const key = keyOf(userId, turnId);
  running.set(key, controller);
  return () => {
    if (running.get(key) === controller) running.delete(key);
  };
}

async function loadAdmin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

/** Oprește răspunsul acestui utilizator, cu acest identificator: pe loc dacă rulează aici, și cu semn pentru alt server. */
export async function requestHabiStop(userId: string, turnId: string): Promise<void> {
  running.get(keyOf(userId, turnId))?.abort();
  try {
    const admin = await loadAdmin();
    const { data: profile } = await admin.from("profiles").select("organization_id").eq("id", userId).maybeSingle();
    if (!profile?.organization_id) return;
    const { error } = await admin
      .from("ai_trace_events")
      .insert({ organization_id: profile.organization_id, user_id: userId, trace_id: turnId, kind: "step", name: HABI_STOP_TRACE, status: "ok", details: {} } as never);
    if (error) console.error("[ai] stop mark failed", error.message);
  } catch (error) {
    console.error("[ai] stop mark failed", error instanceof Error ? error.message : "");
  }
}

/** A cerut utilizatorul oprirea acestui răspuns? O citire eșuată înseamnă „nu”: răspunsul se termină și se salvează. */
export async function habiStopRequested(userId: string, turnId: string): Promise<boolean> {
  try {
    const admin = await loadAdmin();
    const { data } = await admin.from("ai_trace_events").select("id").eq("trace_id", turnId).eq("user_id", userId).eq("name", HABI_STOP_TRACE).limit(1);
    return (data ?? []).length > 0;
  } catch {
    return false;
  }
}
