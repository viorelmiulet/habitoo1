/**
 * PS1 — feedul Properstar rămâne disponibil la agenții cu multe oferte și
 * când o singură ofertă nu poate fi generată. Doar date în memorie.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown>;
type Filter = { op: string; col: string; value: unknown };
const db: Record<string, Row[]> = {};
const inSizes: { table: string; size: number }[] = [];
/** Ca în producție: un filtru cu prea multe ID-uri face adresa cererii prea lungă. */
const MAX_IN = 300;

function builder(table: string) {
  const filters: Filter[] = [];
  const read = () => {
    if (filters.some((f) => f.op === "in" && (f.value as unknown[]).length > MAX_IN)) {
      return { data: null, error: { message: "Bad Request" } };
    }
    const data = (db[table] ?? []).filter((row) =>
      filters.every((f) => {
        const actual = row[f.col];
        if (f.op === "eq") return actual === f.value;
        if (f.op === "neq") return actual !== f.value;
        if (f.op === "is") return (actual ?? null) === f.value;
        if (f.op === "in") return (f.value as unknown[]).includes(actual);
        return true;
      }),
    );
    return { data, error: null };
  };
  const add = (op: string) => (col: string, value: unknown) => {
    if (op === "in") inSizes.push({ table, size: (value as unknown[]).length });
    filters.push({ op, col, value });
    return api;
  };
  const api: Record<string, unknown> = {
    select: () => api,
    eq: add("eq"),
    neq: add("neq"),
    is: add("is"),
    in: add("in"),
    contains: () => api,
    not: () => api,
    order: () => api,
    limit: () => api,
    range: (from: number, to: number) => {
      const res = read();
      return Promise.resolve(res.data ? { data: res.data.slice(from, to + 1), error: null } : res);
    },
    maybeSingle: async () => ({ data: read().data?.[0] ?? null, error: null }),
    then: (resolve: (v: unknown) => unknown) => Promise.resolve(read()).then(resolve),
  };
  return api;
}

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { from: (table: string) => builder(table) },
}));
vi.mock("./mapper", async (importOriginal) => {
  const original = await importOriginal<typeof import("./mapper")>();
  return {
    ...original,
    mapPropertyToProperstar: (row: { title?: string | null }, ctx: never) => {
      if (row.title === "BOOM") throw new Error("mapare imposibilă");
      return original.mapPropertyToProperstar(row as never, ctx);
    },
  };
});

const { buildProperstarFeed, PROPERSTAR_ADVERT_ERROR, PROPERSTAR_ID_BATCH } = await import("./feed.server");

const ORG = "org-1";
const URL_ = "https://crm.example.test/api/public/feed/properstar/agency/x.xml";
const id = (n: number) => `prop-${String(n).padStart(5, "0")}`;

function property(n: number, over: Row = {}): Row {
  return {
    id: id(n), organization_id: ORG, reference: `HB-${n}`, title: `Apartament ${n}`,
    description: "Apartament luminos, renovat recent.", transaction_kind: "sale", property_type: "apartment",
    status: "active", publish_status: "published", deleted_at: null, price: 85000, currency: "EUR",
    city: "Timișoara", county: "Timiș", postal_code: "300001", street: "Strada Lungă", street_number: "12",
    address: "Strada Lungă 12", location_precise: true, rooms: 2, bedrooms: 1, bathrooms: 1, usable_surface: 54,
    land_surface: null, assigned_to: "agent-1", published_at: "2026-01-10T08:00:00.000Z",
    created_at: "2026-01-01T08:00:00.000Z", updated_at: "2026-02-01T08:00:00.000Z", ...over,
  };
}

function seed(count: number, over: (n: number) => Row = () => ({})) {
  db["properties"] = Array.from({ length: count }, (_, i) => property(i + 1, over(i + 1)));
  db["portal_publications"] = db["properties"].map((p) => ({
    organization_id: ORG, property_id: p["id"], portal_key: "properstar", enabled: true,
    withdrawn_at: null, updated_at: "2026-02-01T08:00:00.000Z",
  }));
  db["organizations"] = [{ id: ORG, name: "Agenția Test", email: "office@example.test", phone: "0722000111",
    city: "Timișoara", postal_code: "300001", material_address: "Bd. Revoluției 5" }];
  db["profiles"] = [{ id: "agent-1", full_name: "Ana Pop", email: "ana@example.test", phone: "0733111222", avatar_url: null }];
  db["property_images"] = db["properties"].map((p, i) => ({
    id: `img-${i}`, organization_id: ORG, property_id: p["id"], storage_path: `${String(p["id"])}/1.jpg`,
    include_in_publish: true, is_confidential: false, sort_order: 1, updated_at: "2026-02-03T10:00:00.000Z",
  }));
  db["marketing_drafts"] = [];
  db["property_portal_texts"] = [];
  db["portal_agent_contacts"] = [];
}

beforeEach(() => {
  for (const key of Object.keys(db)) delete db[key];
  inSizes.length = 0;
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("PS1 — feedul Properstar", () => {
  it("regresie: 1.042 de oferte selectate se citesc pe loturi, fără „Bad Request”", async () => {
    seed(1042);
    const build = await buildProperstarFeed({ organizationId: ORG, requestUrl: URL_ });
    expect(build.selected).toBe(1042);
    expect(build.adverts).toHaveLength(1042);
    expect(build.excluded).toEqual([]);
    expect(inSizes.length).toBeGreaterThan(0);
    expect(Math.max(...inSizes.map((s) => s.size))).toBeLessThanOrEqual(PROPERSTAR_ID_BATCH);
    expect(inSizes.filter((s) => s.table === "properties")).toHaveLength(Math.ceil(1042 / PROPERSTAR_ID_BATCH));
  });

  it("păstrează ordinea: cele mai recent modificate oferte întâi, peste loturi", async () => {
    seed(450, (n) => ({ updated_at: n === 450 ? "2026-03-01T08:00:00.000Z" : "2026-02-01T08:00:00.000Z" }));
    const build = await buildProperstarFeed({ organizationId: ORG, requestUrl: URL_ });
    expect(build.adverts).toHaveLength(450);
    expect(build.xml.indexOf("HB-450")).toBeLessThan(build.xml.indexOf("HB-1<"));
    expect(build.lastModified).toBe("2026-03-01T08:00:00.000Z");
  });

  it("o ofertă care aruncă la mapare e exclusă, iar celelalte rămân în feed", async () => {
    seed(3, (n) => (n === 2 ? { title: "BOOM" } : {}));
    const build = await buildProperstarFeed({ organizationId: ORG, requestUrl: URL_ });
    expect(build.adverts).toHaveLength(2);
    expect(build.active).toBe(2);
    expect(build.excluded).toEqual([
      { propertyId: id(2), reference: "HB-2", title: "BOOM", missing: [PROPERSTAR_ADVERT_ERROR] },
    ]);
    expect(PROPERSTAR_ADVERT_ERROR).toBe("Eroare la generarea anunțului");
    expect(build.xml).not.toContain("BOOM");
  });
});
