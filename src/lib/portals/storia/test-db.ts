// Bază simulată în memorie și o lume fictivă pentru testele mesajelor Storia (LD1, LD2). Ca baza reală, refuză
// `onConflict` pe coloanele unui index unic parțial. Folosită numai de teste.
export type Row = Record<string, unknown>;

/** Indexurile unice parțiale ale bazei reale: `ON CONFLICT` pe coloanele lor este refuzat (42P10). */
/** Chei unice obișnuite. */
const UNIQUE: Record<string, string[]> = { platform_settings: ["key"], google_business_posts: ["property_id"] };
const PARTIAL_UNIQUE: Record<string, string[]> = {
  portal_unmatched_messages: ["portal", "external_message_id"],
  portal_messages: ["portal", "organization_id", "external_message_id"],
};
const NO_CONSTRAINT = {
  code: "42P10",
  message: "there is no unique or exclusion constraint matching the ON CONFLICT specification",
};

export function fakeDb(seed: Record<string, Row[]>, broken: Record<string, Row> = {}) {
  const tables: Record<string, Row[]> = {};
  for (const [k, v] of Object.entries(seed)) tables[k] = v.map((r) => ({ ...r }));
  let seq = 0;
  const rows = (t: string) => (tables[t] ??= []);
  const like = (v: unknown, pattern: string) => {
    const re = new RegExp(
      "^" + pattern.split("%").map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join(".*") + "$",
      "i",
    );
    return typeof v === "string" && re.test(v);
  };
  const from = (table: string) => {
    const filters: ((r: Row) => boolean)[] = [];
    let op: "select" | "insert" | "update" | "upsert" | "delete" = "select";
    let payload: Row | null = null;
    let conflict: string | null = null;
    let lim = Infinity;
    const orders: { k: string; asc: boolean }[] = [];
    const get = (r: Row, k: string): unknown => {
      if (!k.includes("->>")) return r[k];
      const [col, field] = k.split("->>");
      const obj = r[col!];
      return obj && typeof obj === "object" ? (obj as Row)[field!] : undefined;
    };
    const cmp = (a: unknown, b: unknown) =>
      typeof a === "number" && typeof b === "number" ? a - b : String(a).localeCompare(String(b));
    const run = () => {
      if (broken[table] && op !== "select") return { data: null, error: broken[table] };
      if (op === "insert" || op === "upsert") {
        const partial = PARTIAL_UNIQUE[table];
        if (op === "upsert" && conflict && partial && conflict.split(",").map((c) => c.trim()).join() === partial.join())
          return { data: null, error: NO_CONSTRAINT };
        const row: Row = table === "platform_settings" ? { ...payload! } : { id: `${table}-${++seq}`, ...payload! };
        const unique = UNIQUE[table];
        if (unique && rows(table).some((r) => unique.every((c) => r[c] === row[c])))
          return { data: null, error: { code: "23505", message: "duplicate key" } };
        if (partial && row["external_message_id"] != null && rows(table).some((r) => partial.every((c) => r[c] === row[c])))
          return { data: null, error: { code: "23505", message: `duplicate key value violates unique constraint "${table}_key"`, details: `Key = (${String(row["sender_name"])})` } };
        if (row["id"] !== undefined && rows(table).some((r) => r["id"] === row["id"]))
          return op === "upsert" ? { data: null, error: null } : { data: null, error: { code: "23505", message: "duplicate key" } };
        rows(table).push(row);
        return { data: [row], error: null };
      }
      const hit = rows(table).filter((r) => filters.every((f) => f(r)));
      if (op === "update") {
        hit.forEach((r) => Object.assign(r, payload));
        return { data: hit, error: null };
      }
      if (op === "delete") {
        tables[table] = rows(table).filter((r) => !hit.includes(r));
        return { data: hit, error: null };
      }
      const sorted = orders.length
        ? [...hit].sort((x, y) => {
            for (const o of orders) {
              const d = cmp(get(x, o.k), get(y, o.k));
              if (d) return o.asc ? d : -d;
            }
            return 0;
          })
        : hit;
      return { data: sorted.slice(0, lim).map((r) => ({ ...r })), error: null };
    };
    const api: Record<string, unknown> = {
      select: () => api,
      insert: (r: Row) => ((op = "insert"), (payload = r), api),
      upsert: (r: Row, o?: { onConflict?: string }) => ((op = "upsert"), (payload = r), (conflict = o?.onConflict ?? null), api),
      update: (r: Row) => ((op = "update"), (payload = r), api),
      delete: () => ((op = "delete"), api),
      eq: (k: string, v: unknown) => (filters.push((r) => get(r, k) === v), api),
      lt: (k: string, v: unknown) => (filters.push((r) => cmp(get(r, k), v) < 0), api),
      like: (k: string, p: string) => (filters.push((r) => like(r[k], p)), api),
      neq: (k: string, v: unknown) => (filters.push((r) => r[k] !== v), api),
      in: (k: string, v: unknown[]) => (filters.push((r) => v.includes(r[k])), api),
      is: (k: string, v: unknown) => (filters.push((r) => (r[k] ?? null) === v), api),
      gte: (k: string, v: unknown) => (filters.push((r) => cmp(get(r, k), v) >= 0), api),
      ilike: (k: string, p: string) => (filters.push((r) => like(r[k], p)), api),
      or: (expr: string) => {
        const parts = expr.split(",").map((p) => {
          const [k, , ...rest] = p.split(".");
          return { k: k!, p: rest.join(".") };
        });
        filters.push((r) => parts.some(({ k, p }) => like(r[k], p)));
        return api;
      },
      not: (k: string, o: string, v: unknown) => {
        if (o === "is") filters.push((r) => (r[k] ?? null) !== v);
        else filters.push((r) => !String(v).slice(1, -1).split(",").includes(String(r[k])));
        return api;
      },
      order: (k: string, o?: { ascending?: boolean }) => (orders.push({ k, asc: o?.ascending !== false }), api),
      limit: (n: number) => ((lim = n), api),
      maybeSingle: async () => {
        const res = run();
        return { data: res.data?.[0] ?? null, error: res.error };
      },
      single: async () => {
        const res = run();
        return { data: res.data?.[0] ?? null, error: res.error };
      },
      then: (ok: (v: unknown) => void, bad?: (e: unknown) => void) => Promise.resolve(run()).then(ok, bad),
    };
    return api;
  };
  return { admin: { from, rpc: async () => ({ data: null, error: null }) } as never, tables };
}

export const ORG = "org-fictiv";
export const OTHER = "org-alta";
export const P_UNIT = "11111111-1111-4111-8111-111111111111";
export const P_GONE = "22222222-2222-4222-8222-222222222222";
export const P_MOVED = "33333333-3333-4333-8333-333333333333";
export const P_FREE = "55555555-5555-4555-8555-555555555555";
export const P_LEFT = "66666666-6666-4666-8666-666666666666";
export const U_FREE = "aaaaaaa1-0000-4000-8000-000000000006";
export const U_LEFT = "aaaaaaa1-0000-4000-8000-000000000007";
export const P_PLAIN = "44444444-4444-4444-8444-444444444444";
export const U_SALE = "aaaaaaa1-0000-4000-8000-000000000001";
export const U_RENT = "aaaaaaa1-0000-4000-8000-000000000002";
export const U_GONE = "aaaaaaa1-0000-4000-8000-000000000003";
export const U_MOVED = "aaaaaaa1-0000-4000-8000-000000000004";
export const U_PLAIN = "aaaaaaa1-0000-4000-8000-000000000005";
export const U_DEV = "bbbbbbb1-0000-4000-8000-000000000001";
export const U_DEV_FREE = "bbbbbbb1-0000-4000-8000-000000000002";
export const U_DEV_OFF = "bbbbbbb1-0000-4000-8000-000000000003";
export const UNKNOWN = "cccccccc-0000-4000-8000-000000000009";
export const CLIENT = "Persoana Fictiva";
export const CLIENT_MAIL = "persoana@example.test";
export const TEXT = "Text fictiv de la client";

export function world(unitStatus = "published", broken: Record<string, Row> = {}) {
  return fakeDb(
    {
      properties: [
        { id: P_UNIT, organization_id: ORG, assigned_to: "agent-unitate", title: "Unitate A12", deleted_at: null },
        { id: P_GONE, organization_id: ORG, assigned_to: "agent-unitate", title: "Unitate ștearsă", deleted_at: "2026-11-01T00:00:00Z" },
        { id: P_MOVED, organization_id: OTHER, assigned_to: "agent-alt", title: "Unitate mutată", deleted_at: null },
        { id: P_FREE, organization_id: ORG, assigned_to: null, title: "Unitate fără agent", deleted_at: null },
        { id: P_LEFT, organization_id: ORG, assigned_to: "agent-plecat", title: "Unitate cu agent plecat", deleted_at: null },
        { id: P_PLAIN, organization_id: ORG, assigned_to: "agent-obisnuit", title: "Apartament obișnuit", deleted_at: null },
      ],
      portal_listings: [
        { organization_id: ORG, property_id: P_PLAIN, portal: "storia", external_id: `SALE:${U_PLAIN}`, public_url: null },
      ],
      storia_development_units: [
        { id: "u1", property_id: P_UNIT, organization_id: ORG, transaction_kind: "sale", external_uuid: U_SALE, status: unitStatus, public_url: "https://www.storia.ro/ro/oferta/unitate-a12-IDINUx.html" },
        { id: "u2", property_id: P_UNIT, organization_id: ORG, transaction_kind: "rent", external_uuid: U_RENT, status: unitStatus, public_url: null },
        { id: "u5", property_id: P_FREE, organization_id: ORG, transaction_kind: "sale", external_uuid: U_FREE, status: "published", public_url: null },
        { id: "u6", property_id: P_LEFT, organization_id: ORG, transaction_kind: "rent", external_uuid: U_LEFT, status: "published", public_url: null },
        { id: "u3", property_id: P_GONE, organization_id: ORG, transaction_kind: "sale", external_uuid: U_GONE, status: "published", public_url: null },
        { id: "u4", property_id: P_MOVED, organization_id: ORG, transaction_kind: "sale", external_uuid: U_MOVED, status: "published", public_url: null },
      ],
      development_portal_publications: [
        { id: "d1", development_id: "dev-1", organization_id: ORG, portal: "storia", external_uuid: U_DEV, status: "published" },
        { id: "d2", development_id: "dev-2", organization_id: ORG, portal: "storia", external_uuid: U_DEV_FREE, status: "published" },
        { id: "d3", development_id: "dev-3", organization_id: ORG, portal: "storia", external_uuid: U_DEV_OFF, status: "expired" },
        { id: "d4", development_id: "dev-1", organization_id: ORG, portal: "housera", external_uuid: UNKNOWN, status: "published" },
      ],
      developments: [
        { id: "dev-1", organization_id: ORG, name: "Ansamblul Fictiv Nord", assigned_to: "agent-ansamblu", deleted_at: null },
        { id: "dev-2", organization_id: ORG, name: "Ansamblul Fictiv Sud", assigned_to: null, deleted_at: null },
        { id: "dev-3", organization_id: ORG, name: "Ansamblul Fictiv Est", assigned_to: "agent-plecat", deleted_at: null },
      ],
      profiles: [
        { id: "agent-ansamblu", organization_id: ORG, is_active: true, email: "agent@example.test" },
        { id: "agent-unitate", organization_id: ORG, is_active: true, email: "unitate@example.test" },
        { id: "agent-obisnuit", organization_id: ORG, is_active: true, email: "obisnuit@example.test" },
        { id: "agent-plecat", organization_id: ORG, is_active: false, email: null },
        { id: "admin-inactiv", organization_id: ORG, is_active: false, email: null },
        { id: "admin-zeta", organization_id: ORG, is_active: true, email: "admin@example.test" },
      ],
      user_roles: [
        { user_id: "super-1", role: "superadmin", organization_id: null },
        { user_id: "admin-inactiv", role: "agency_admin", organization_id: ORG },
        { user_id: "admin-zeta", role: "agency_admin", organization_id: ORG },
        { user_id: "admin-alt", role: "agency_admin", organization_id: OTHER },
      ],
    },
    broken,
  );
}

let msg = 1000;
export function payload(uuid: string, over: Record<string, unknown> = {}) {
  const id = (over["id"] as number | undefined) ?? ++msg;
  return {
    flow: "incoming_message",
    event_type: "incoming_message_success",
    object_id: uuid,
    transaction_id: `tx-${id}`,
    data: {
      conversation_id: `conv-${uuid}`,
      id,
      uuid,
      message: TEXT,
      sender_name: CLIENT,
      sender_email: CLIENT_MAIL,
      created_at: "2026-12-20T10:00:00+0200",
      ...over,
    },
  };
}
