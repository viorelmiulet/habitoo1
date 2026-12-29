/**
 * Cifrele insignelor din meniul platformei web, citite printr-o singură cerere.
 * O cifră lipsă înseamnă că citirea ei a eșuat: meniul nu arată insignă, nici zero.
 */
export type MenuCounts = {
  leads?: number;
  contracts?: number;
  registrations?: number;
  subscriptions?: number;
  tickets?: number;
};

export type MenuScope = "agency" | "platform";

type CountRead = () => PromiseLike<{ count: number | null; error: unknown }>;

/** O numărătoare: numărul întreg citit, sau nimic la eroare ori la o valoare stricată. */
export async function countOrNothing(read: CountRead): Promise<number | undefined> {
  try {
    const { count, error } = await read();
    return error || typeof count !== "number" || !Number.isFinite(count) || count < 0 ? undefined : Math.floor(count);
  } catch {
    return undefined;
  }
}

/** Adună numărătorile cerute; cele eșuate lipsesc din rezultat. */
export async function collectCounts(reads: Partial<Record<keyof MenuCounts, CountRead>>): Promise<MenuCounts> {
  const entries = await Promise.all(
    (Object.entries(reads) as [keyof MenuCounts, CountRead][]).map(async ([key, read]) => [key, await countOrNothing(read)] as const),
  );
  const out: MenuCounts = {};
  for (const [key, value] of entries) if (value !== undefined) out[key] = value;
  return out;
}

/** Cheile din meniu (adresa intrării) pentru fiecare cifră. */
export const MENU_COUNT_TARGET: Record<keyof MenuCounts, string> = {
  leads: "/app/leads",
  contracts: "/app/contracts",
  registrations: "/superadmin/agencies#cereri-inscriere",
  subscriptions: "/superadmin/cereri-abonament",
  tickets: "/superadmin/support",
};
