/** Data API mock: at most 1,000 rows, real filters, ordering and inclusive ranges. */
export type Row = Record<string, unknown>;
type Order = { column: string; ascending: boolean };
export type Read = { table: string; from: number; to: number; orders: Order[] };

export function paginatedAdmin(tables: Record<string, Row[]>, failure?: { table: string; from: number }) {
  const reads: Read[] = [];
  const updates: { table: string; values: Row }[] = [];
  return {
    reads, updates,
    from(table: string) {
      const filters: ((row: Row) => boolean)[] = [];
      const orders: Order[] = [];
      let values: Row | undefined;
      const rows = () => (tables[table] ?? []).filter(row => filters.every(filter => filter(row))).sort((a, b) => {
        for (const order of orders) {
          const av = a[order.column];
          const bv = b[order.column];
          const result = String(av ?? "").localeCompare(String(bv ?? ""));
          if (result) return order.ascending ? result : -result;
        }
        return 0;
      });
      const q = {
        select: (_columns: string) => q,
        eq: (key: string, value: unknown) => { filters.push(row => row[key] === value); return q; },
        is: (key: string, value: unknown) => { filters.push(row => row[key] === value); return q; },
        in: (key: string, list: unknown[]) => { filters.push(row => list.includes(row[key])); return q; },
        not: (key: string, op: string, value: unknown) => {
          filters.push(row => op === "like" ? !String(row[key] ?? "").startsWith(String(value).replace(/%$/, "")) : row[key] !== value);
          return q;
        },
        order: (column: string, options: { ascending?: boolean } = {}) => { orders.push({ column, ascending: options.ascending ?? true }); return q; },
        range: async (from: number, to: number) => {
          reads.push({ table, from, to, orders: [...orders] });
          if (failure?.table === table && failure.from === from) return { data: null, error: { message: "Citirea paginii a eșuat." } };
          return { data: rows().slice(from, Math.min(to + 1, from + 1000)), error: null };
        },
        maybeSingle: async () => ({ data: rows()[0] ?? null, error: null }),
        update: (input: Row) => { values = input; return q; },
        then: (resolve: (result: { data: Row[]; error: null }) => unknown) => {
          if (values) updates.push({ table, values });
          return Promise.resolve(resolve({ data: rows().slice(0, 1000), error: null }));
        },
      };
      return q;
    },
  };
}

export const rowId = (i: number) => String(i).padStart(5, "0");