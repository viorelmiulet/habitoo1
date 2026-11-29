type PageQuery<T> = {
  order: (column: string, options: { ascending: boolean }) => PageQuery<T>;
  range: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>;
};

/** Complete portal inventories; append a unique tie-breaker to existing ordering. */
export async function readPortalRows<T = any>(
  query: () => PageQuery<T>,
  maxRows = Infinity,
  stableColumns: string[] = ["id"],
): Promise<{ data: T[]; error: null }> {
  const data: T[] = [];
  for (let from = 0; from < maxRows; from += 1000) {
    const to = Math.min(from + 999, maxRows - 1);
    let ordered = query();
    for (const column of stableColumns) ordered = ordered.order(column, { ascending: true });
    const page = await ordered.range(from, to);
    if (page.error) throw new Error(page.error.message);
    if (!page.data) throw new Error("Datele portalurilor nu au putut fi încărcate complet.");
    data.push(...page.data);
    if (page.data.length < to - from + 1) break;
  }
  return { data, error: null };
}