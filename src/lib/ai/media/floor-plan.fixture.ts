/** Doar pentru teste: client fals (tabele în memorie + storage) și răspunsuri false pentru linkurile semnate. */
import { vi } from "vitest";

export const ORG = "org-1";
export const USER = "user-1";
export const PNG = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82]);
export const JPEG = new Uint8Array([255, 216, 255, 224, 0, 16, 74, 70, 73, 70, 0, 1]);
export const WEBP = new Uint8Array([82, 73, 70, 70, 36, 0, 0, 0, 87, 69, 66, 80, 86, 80, 56, 32]);
export const PDF = new TextEncoder().encode("%PDF-1.7 fake document");

export type StoredFile = { head: Uint8Array; total?: number };

/** `fetch` fals pentru stocare: răspunde la interval cu 206 și mărimea totală, fără să aloce fișierul întreg. */
export function storageFetch(files: Record<string, StoredFile>) {
  return vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input));
    if (url.hostname !== "storage.test") throw new Error(`Apel nesimulat: ${url.hostname}`);
    const file = files[decodeURIComponent(url.pathname.slice(1))];
    if (!file) return new Response("missing", { status: 404 });
    const total = file.total ?? file.head.length;
    const range = new Headers(init?.headers).get("range");
    if (range) return new Response(file.head.slice(0, 32) as unknown as BodyInit, { status: 206, headers: { "Content-Range": `bytes 0-31/${total}` } });
    return new Response(file.head as unknown as BodyInit, { status: 200 });
  });
}

export function fakeSupabase(seed: { profiles?: any[]; ai_media_generations?: any[]; ai_usage_events?: any[] } = {}) {
  const tables: Record<string, any[]> = {
    profiles: seed.profiles ?? [{ id: USER, organization_id: ORG }],
    ai_media_generations: seed.ai_media_generations ?? [],
    ai_usage_events: seed.ai_usage_events ?? [],
  };
  const signedCalls: { path: string; options: unknown }[] = [];
  const upload = vi.fn(async () => ({ error: null }));
  const remove = vi.fn(async () => ({ error: null }));
  const storage = { from: () => ({
    upload, remove,
    createSignedUrl: async (path: string, _ttl: number, options?: unknown) => {
      signedCalls.push({ path, options });
      return { data: { signedUrl: `https://storage.test/${encodeURIComponent(path)}${options ? "?transform=1" : ""}` }, error: null };
    },
  }) };
  const inserts: Record<string, number> = {};
  const from = (table: string) => {
    const rows = (tables[table] ??= []);
    let operation = "select", values: any, limit = Infinity, order: { key: string; ascending: boolean } | null = null;
    const filters: ((row: any) => boolean)[] = [];
    const read = (row: any, key: string) => key.startsWith("extra_info->>") ? row.extra_info?.[key.slice("extra_info->>".length)] : row[key];
    const run = () => {
      if (operation === "insert") {
        inserts[table] = (inserts[table] ?? 0) + 1;
        const row = { id: `row-${rows.length}`, created_at: new Date().toISOString(), deleted_at: null, ...values };
        rows.push(row);
        return { data: [{ ...row }], error: null };
      }
      let matched = rows.filter((row) => filters.every((f) => f(row)));
      if (operation === "update") { matched.forEach((row) => Object.assign(row, values)); return { data: matched.map((r) => ({ ...r })), error: null }; }
      if (order) { const { key, ascending } = order; matched = [...matched].sort((a, b) => (a[key] < b[key] ? -1 : a[key] > b[key] ? 1 : 0) * (ascending ? 1 : -1)); }
      return { data: matched.slice(0, limit).map((r) => ({ ...r })), error: null };
    };
    const one = () => { const { data, error } = run(); return { data: data[0] ?? null, error }; };
    const q: any = {
      insert: (v: any) => { operation = "insert"; values = v; return q; },
      update: (v: any) => { operation = "update"; values = v; return q; },
      select: () => q,
      eq: (k: string, v: unknown) => { filters.push((r) => read(r, k) === v); return q; },
      neq: (k: string, v: unknown) => { filters.push((r) => read(r, k) !== v); return q; },
      is: (k: string, v: unknown) => { filters.push((r) => (read(r, k) ?? null) === v); return q; },
      not: (k: string, _op: string, v: unknown) => { filters.push((r) => (read(r, k) ?? null) !== v); return q; },
      gte: (k: string, v: string) => { filters.push((r) => read(r, k) >= v); return q; },
      order: (key: string, options?: { ascending?: boolean }) => { order = { key, ascending: options?.ascending ?? true }; return q; },
      limit: (n: number) => { limit = n; return q; },
      single: async () => one(),
      maybeSingle: async () => one(),
      then: (resolve: any, reject: any) => Promise.resolve(run()).then(resolve, reject),
    };
    return q;
  };
  return { client: { from, storage }, tables, inserts, signedCalls, upload, remove };
}
