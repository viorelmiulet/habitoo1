/**
 * Contactul de portal al agentului: citirea valorilor din `portal_agent_contacts`
 * și aplicarea lor peste profilul agentului, pentru push și feeduri. O citire
 * eșuată oprește operațiunea: nu se trimite niciodată, din greșeală, alt contact.
 */
import { applyPortalAgentContact, type PortalAgentContactOverride } from "./agent-contact";

// Clientul admin (sau un fals de test); tipul generat nu e necesar aici.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = { from: (table: any) => any };
const READ_ERROR = "Contactul agenților pe portal nu a putut fi citit.";

export async function loadPortalAgentContacts(db: Db, portal: string | null | undefined, userIds: (string | null | undefined)[]): Promise<Map<string, PortalAgentContactOverride>> {
  const out = new Map<string, PortalAgentContactOverride>();
  const ids = [...new Set(userIds.filter((id): id is string => Boolean(id)))];
  if (!portal || !ids.length) return out;
  for (let i = 0; i < ids.length; i += 300) {
    const { data, error } = await db.from("portal_agent_contacts").select("user_id, email, phone").eq("portal", portal).in("user_id", ids.slice(i, i + 300));
    if (error) throw new Error(READ_ERROR);
    for (const row of (data ?? []) as { user_id: string; email: string | null; phone: string | null }[]) {
      out.set(row.user_id, { email: row.email, phone: row.phone });
    }
  }
  return out;
}

/** Profilul agentului responsabil, cu emailul și telefonul de portal acolo unde sunt setate. */
export async function withPortalAgentContact<T extends object>(db: Db, portal: string | null | undefined, userId: string | null | undefined, profile: T | null | undefined): Promise<T | null> {
  if (!profile) return null;
  if (!userId) return profile;
  const map = await loadPortalAgentContacts(db, portal, [userId]);
  return applyPortalAgentContact(portal, profile, map.get(userId));
}

/** Lista de agenți (rânduri cu `id`), cu valorile de portal aplicate. */
export async function withPortalAgentContacts<T extends { id: string }>(db: Db, portal: string | null | undefined, agents: T[]): Promise<T[]> {
  if (!portal || !agents.length) return agents;
  const map = await loadPortalAgentContacts(db, portal, agents.map((a) => a.id));
  return map.size ? agents.map((a) => applyPortalAgentContact(portal, a, map.get(a.id))) : agents;
}

/** Învelește interogarea profilului (`maybeSingle`): același rezultat, cu `data` ajustat. */
export async function portalAgentQuery<Q extends PromiseLike<{ data: unknown }>>(db: Db, portal: string | null | undefined, userId: string, query: Q): Promise<Awaited<Q>> {
  const result = (await query) as Awaited<Q> & { data: unknown };
  if (!result.data || typeof result.data !== "object") return result;
  return { ...result, data: await withPortalAgentContact(db, portal, userId, result.data as object) };
}

/** Învelește interogarea listei de profiluri (rânduri cu `id`). */
export async function portalAgentsQuery<Q extends PromiseLike<{ data: unknown }>>(db: Db, portal: string | null | undefined, query: Q): Promise<Awaited<Q>> {
  const result = (await query) as Awaited<Q> & { data: unknown };
  if (!Array.isArray(result.data) || !result.data.length) return result;
  return { ...result, data: await withPortalAgentContacts(db, portal, result.data as { id: string }[]) };
}
