/**
 * SY1 — test-only, in-memory stand-in for the database client used by the Partner API sync.
 * Invented rows only; it counts reads and rows and can add a fixed delay per read, so tests can
 * measure volume and interrupt a run. Never imported by application code.
 */
type Row = Record<string, unknown>;
type Filter = (row: Row) => boolean;
export type SyncTestDbOptions = {
  /** Simulated network delay per read, in milliseconds. */
  latencyMs?: number;
  /** Return an error for a read instead of rows. */
  fail?: (table: string, filters: Record<string, unknown>) => boolean;
  rpc?: Record<string, (args: Record<string, unknown>) => unknown | Promise<unknown>>;
};
export function syncTestDb(tables: Record<string, Row[]>, options: SyncTestDbOptions = {}) {
  const stats = { reads: 0, rows: 0, bytes: 0, rpcs: 0, peakHeap: 0, byTable: {} as Record<string, number> };
  const sample = () => { const used = process.memoryUsage().heapUsed; if (used > stats.peakHeap) stats.peakHeap = used; };
  const indexes = new Map<string, Map<unknown, Row[]>>();
  const wait = () => options.latencyMs ? new Promise<void>(resolve => setTimeout(resolve, options.latencyMs)) : Promise.resolve();
  const indexOf = (table: string, column: string) => {
    const key = `${table}.${column}`; let index = indexes.get(key);
    if (!index) {
      index = new Map();
      for (const row of tables[table] ?? []) { const list = index.get(row[column]); if (list) list.push(row); else index.set(row[column], [row]); }
      indexes.set(key, index);
    }
    return index;
  };
  const project = (columns: string) => {
    if (columns.trim() === "*") return (row: Row) => ({ ...row });
    const parts = columns.split(",").map(c => c.trim()).filter(c => c && !c.includes("("));
    const picks = parts.map(part => {
      const [alias, expr] = part.includes(":") ? [part.slice(0, part.indexOf(":")), part.slice(part.indexOf(":") + 1)] : [null, part];
      const [column, ...path] = expr.split("->");
      return { name: alias ?? column!, column: column!, path };
    });
    return (row: Row) => Object.fromEntries(picks.map(p => {
      let value: unknown = row[p.column];
      for (const key of p.path) value = value && typeof value === "object" ? (value as Row)[key] : null;
      return [p.name, value ?? null];
    }));
  };
  return {
    stats,
    tables,
    /** Rows were changed directly in `tables`: drop the lookup indexes. */
    touch() { indexes.clear(); },
    async rpc(name: string, args: Record<string, unknown> = {}) {
      stats.rpcs++; sample(); await wait();
      const handler = options.rpc?.[name];
      if (!handler) return { data: null, error: { message: `rpc ${name} missing`, code: "TEST" } };
      try { return { data: await handler(args), error: null }; }
      catch (error) { return { data: null, error: { message: String((error as Error).message), code: "TEST" } }; }
    },
    from(table: string) {
      const filters: Filter[] = []; const seen: Record<string, unknown> = {};
      let columns = "*"; let order: string | null = null; let from = 0; let to = Infinity; let lookup: { column: string; values: unknown[] } | null = null;
      const run = async () => {
        stats.reads++; stats.byTable[table] = (stats.byTable[table] ?? 0) + 1; await wait();
        if (options.fail?.(table, seen)) return { data: null, error: { message: "read failed", code: "TEST" } };
        let rows = lookup ? lookup.values.flatMap(v => indexOf(table, lookup!.column).get(v) ?? []) : tables[table] ?? [];
        rows = rows.filter(row => filters.every(f => f(row)));
        if (order) { const key = order; rows = [...rows].sort((a, b) => String(a[key]) < String(b[key]) ? -1 : String(a[key]) > String(b[key]) ? 1 : 0); }
        const data = rows.slice(from, to === Infinity ? undefined : to + 1).map(project(columns));
        stats.rows += data.length; stats.bytes += JSON.stringify(data).length; sample();
        return { data, error: null };
      };
      const q = {
        select(value = "*") { columns = value; return q; },
        eq(column: string, value: unknown) { seen[column] = value; if (!column.includes(".")) filters.push(row => row[column] === value); return q; },
        in(column: string, values: unknown[]) {
          seen[column] = values;
          if (!lookup) lookup = { column, values }; else { const set = new Set(values); filters.push(row => set.has(row[column])); }
          return q;
        },
        is(column: string, value: unknown) { if (!column.includes(".")) filters.push(row => (row[column] ?? null) === value); return q; },
        order(column: string) { order = column; return q; },
        range(a: number, b: number) { from = a; to = b; return q; },
        limit(n: number) { to = from + n - 1; return q; },
        /** TVA FINAL — numai pentru `platform_settings`: o cheie existentă întoarce 23505, ca în baza reală. */
        async insert(row: Row) {
          const rows = (tables[table] ??= []);
          if (row["key"] !== undefined && rows.some(r => r["key"] === row["key"])) return { data: null, error: { message: "duplicate key", code: "23505" } };
          rows.push({ ...row }); indexes.clear();
          return { data: null, error: null };
        },
        async maybeSingle() { const r = await run(); return r.error ? r : { data: r.data?.[0] ?? null, error: null }; },
        then<T>(resolve: (value: Awaited<ReturnType<typeof run>>) => T, reject?: (reason: unknown) => T) { return run().then(resolve, reject); },
      };
      return q;
    },
  };
}
export type SyncTestDb = ReturnType<typeof syncTestDb>;

const hex = (n: number) => n.toString(16).padStart(12, "0");
export const testId = (kind: number, n: number) => `${kind.toString(16).padStart(8, "0")}-0000-4000-8000-${hex(n)}`;

const FILLER = Object.fromEntries(Array.from({ length: 105 }, (_, i) => [`camp_nefolosit_${i}`, null]));
/** Invented agency: `listings` published properties with `photos` photos each, all ticked for every portal given. */
export function inventedAgency(org: string, listings: number, photos: number, portals: string[], seed = 1) {
  const agent = testId(0xa0 + seed, 1);
  const properties: Row[] = []; const property_images: Row[] = []; const portal_publications: Row[] = [];
  for (let i = 0; i < listings; i++) {
    const id = testId(0x10 + seed, i + 1);
    properties.push({
      id, organization_id: org, assigned_to: agent, publish_status: "published", deleted_at: null, status: "active", reference: `T${seed}-${i}`,
      title: `Apartament inventat ${i}`, description: "Text inventat pentru test. ".repeat(60), property_type: "apartment", category: null,
      transaction_kind: "sale", for_sale: true, for_rent: false, price: 50000 + i, currency: "EUR", sale_price: 50000 + i, sale_currency: "EUR",
      rooms: 2, county: "Cluj", city: "Cluj-Napoca", district: "Centru", address: "Strada Exemplului", street: "Strada Exemplului", street_number: "1",
      latitude: 46.77, longitude: 23.59, location_precise: false, development_id: null, features: [], tags: [],
      created_at: "2026-01-01T00:00:00Z", updated_at: "2026-01-02T00:00:00Z",
      internal_notes: "Notă inventată. ".repeat(70), ...FILLER,
    });
    for (let p = 0; p < Math.floor(photos) + (i % 2 === 0 && photos % 1 ? 1 : 0); p++) {
      property_images.push({
        id: testId(0x20 + seed, i * 100 + p + 1), organization_id: org, property_id: id, url: `https://example.test/storage/v1/object/public/property-images/${org}/${id}/fotografie-inventata-${p}.jpg?token=${"x".repeat(220)}`,
        position: p, is_primary: p === 0, is_confidential: false, created_at: "2026-01-01T00:00:00.000000+00:00", updated_at: "2026-01-02T00:00:00.000000+00:00",
        created_by: agent, updated_by: agent, include_in_publish: true, alt: null, width: 1600, height: 1200,
        storage_path: `${org}/${id}/fotografie-inventata-${p}-${"y".repeat(120)}.jpg`, source_url: null, is_floor_plan: false,
      });
    }
    for (const portal of portals) portal_publications.push({ id: testId(0x30 + seed, properties.length * 10 + portals.indexOf(portal)), organization_id: org, property_id: id, portal_key: portal, enabled: true });
  }
  return {
    properties, property_images, portal_publications,
    profiles: [{ id: agent, organization_id: org, full_name: "Agent Inventat", email: "agent@example.test", phone: "0700000000", avatar_url: null, job_title: null, is_active: true, public_profile_hidden: false }],
    organizations: [{ id: org, review_demo: false, archived_at: null }],
    portal_connections: portals.map(portal => ({ portal, organization_id: org, activated: true })),
  };
}
export function mergeTables(...sets: Record<string, Row[]>[]) {
  const out: Record<string, Row[]> = {};
  for (const set of sets) for (const [table, rows] of Object.entries(set)) out[table] = [...(out[table] ?? []), ...rows];
  return out;
}
