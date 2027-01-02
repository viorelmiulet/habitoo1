/**
 * DU1 — spațiul sesiunii pentru codul de server care citește rolurile cu cheia de serviciu (unde regulile RLS nu se aplică).
 * Codul care lucrează cu clientul celui conectat nu are nevoie de nimic de aici: `is_superadmin()` și citirea
 * rolurilor proprii urmează deja spațiul sesiunii.
 */
import { createServerOnlyFn } from "@tanstack/react-start";

import { rolesInSpace, sessionIdFromBearer, SPACE_HEADER } from "@/lib/workspace";

// Cererea în curs se citește numai pe server: marcajul ține importul în afara codului trimis browserului, chiar dacă
// un fișier de funcții de server ajunge aici dintr-un ajutor al lui.
const currentRequest = createServerOnlyFn(async (): Promise<Request> => (await import("@tanstack/react-start/server")).getRequest());

/** Sesiunea cererii în curs; `null` în afara unei cereri (lucrători, cron) sau când cererea nu poartă tokenul unui cont. */
async function requestSessionId(request?: Request): Promise<string | null> {
  try {
    const current = request ?? (await currentRequest());
    return sessionIdFromBearer(current.headers.get("authorization"));
  } catch {
    return null;
  }
}

/**
 * Rolul de platformă al contului contează în cererea de acum? Contul cu un singur rol: ca până acum. Contul dual: numai
 * dacă sesiunea cererii a ales spațiul platformei. Fără sesiune sau la eroare, răspunsul este „nu”.
 */
export async function platformRoleActive(userId: string, request?: Request): Promise<boolean> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const session = await requestSessionId(request);
  const { data, error } = await supabaseAdmin.rpc("platform_role_active", { _user: userId, ...(session ? { _session: session } : {}) } as never);
  return !error && data === true;
}

/** Rolurile citite cu cheia de serviciu, așa cum contează în cererea de acum. Fără rolul de platformă în listă nu se face nicio citire în plus. */
export async function activeRoles<T extends string>(userId: string, roles: readonly T[], request?: Request): Promise<T[]> {
  if (!roles.some((role) => role === "superadmin")) return [...roles];
  return rolesInSpace(roles, await platformRoleActive(userId, request));
}

/** Pentru funcțiile bazei de date care primesc actorul ca parametru: serverul spune spațiul platformei numai după ce l-a verificat. */
export function inPlatformSpace<B extends { setHeader(name: string, value: string): B }>(call: B, platform: boolean): B {
  return platform ? call.setHeader(SPACE_HEADER, "platform") : call;
}
