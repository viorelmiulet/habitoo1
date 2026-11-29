import { describe, expect, it } from "vitest";
import { applyPropertyPortalTexts, clonePropertyPortalTexts, hydratePropertyPortalTexts } from "./property-portal-texts.server";

const property = (id = "p") => ({ id, organization_id: "org", title: "General title", description: "General description", reference: "ref" });
const text = (overrides = {}) => ({ organization_id: "org", property_id: "p", portal_key: "storia", title: null as string | null, description: null as string | null, ...overrides });
function database(rows: ReturnType<typeof text>[], error: { message: string } | null = null) {
  const reads: { filters: Record<string, unknown>; ids?: string[]; from: number; to: number }[] = [];
  const inserts: unknown[][] = [];
  return {
    reads, inserts,
    from(table: "property_portal_texts") {
      expect(table).toBe("property_portal_texts");
      const filters: Record<string, unknown> = {};
      let ids: string[] | undefined;
      const query = {
        select: (_: string) => query,
        eq: (key: string, value: unknown) => { filters[key] = value; return query; },
        in: (_: string, value: string[]) => { ids = value; return query; },
        order: (_: string) => query,
        range: async (from: number, to: number) => {
          reads.push({ filters, ids, from, to });
          const selected = rows.filter(row => Object.entries(filters).every(([key, value]) => row[key as keyof typeof row] === value) && (!ids || ids.includes(row.property_id)));
          return { data: selected.slice(from, to + 1), error };
        },
        insert: async (values: unknown[]) => { inserts.push(values); return { error }; },
      };
      return query;
    },
  };
}

describe("property portal text hydration", () => {
  it.each([null, "", "  \n "])("falls back independently for blank title %j", title => {
    const original = property();
    const [result] = applyPropertyPortalTexts([original], [text({ title, description: "Portal description" })], "org", "storia");
    expect(result).toEqual({ ...original, description: "Portal description" });
    expect(original).toEqual(property());
  });
  it.each([null, "", "  \n "])("falls back independently for blank description %j", description => {
    const [result] = applyPropertyPortalTexts([property()], [text({ title: "Portal title", description })], "org", "storia");
    expect(result).toEqual({ ...property(), title: "Portal title" });
  });
  it("keeps disabled custom text saved while publishing the general title and description", () => {
    const original = property();
    const result = applyPropertyPortalTexts([original], [text({ title: "Portal title", description: "Portal description", enabled: false })], "org", "storia");
    expect(result).toEqual([original]);
    expect(result[0]).toBe(original);
  });
  it("preserves null general text and rows without overrides", () => {
    const original = { ...property(), description: null };
    expect(applyPropertyPortalTexts([original], [text()], "org", "storia")).toEqual([original]);
    expect(applyPropertyPortalTexts([original], [], "org", "storia")[0]).toBe(original);
  });
  it("isolates portals, organizations and property IDs", async () => {
    const rows = [text({ title: "Storia" }), text({ portal_key: "olx_direct", title: "OLX" }), text({ organization_id: "other", title: "Foreign" }), text({ property_id: "q", title: "Other property" })];
    const db = database(rows);
    const [storia] = await hydratePropertyPortalTexts(db, "org", "storia", [property()]);
    const [olx] = await hydratePropertyPortalTexts(db, "org", "olx_direct", [property()]);
    expect(storia.title).toBe("Storia"); expect(olx.title).toBe("OLX");
    expect(applyPropertyPortalTexts([{ ...property(), organization_id: "other" }], rows, "org", "storia")[0].title).toBe("General title");
    expect(db.reads.map(r => r.filters)).toEqual([{ organization_id: "org", portal_key: "storia" }, { organization_id: "org", portal_key: "olx_direct" }]);
  });
  it("batches and deduplicates IDs while preserving input order and metadata", async () => {
    const properties = Array.from({ length: 451 }, (_, i) => property(String(i)));
    properties.push(properties[0]);
    const db = database(properties.slice(0, 451).map(p => text({ property_id: p.id, title: `Title ${p.id}` })));
    const result = await hydratePropertyPortalTexts(db, "org", "storia", properties);
    expect(db.reads.map(r => r.ids?.length)).toEqual([200, 200, 51]);
    expect(result).toEqual(properties.map(p => ({ ...p, title: `Title ${p.id}` })));
    expect(properties[0].title).toBe("General title");
  });
  it("does not read for empty input, no destination, or foreign-only rows", async () => {
    const db = database([]);
    expect(await hydratePropertyPortalTexts(db, "org", "storia", [])).toEqual([]);
    expect(await hydratePropertyPortalTexts(db, "org", null, [property()])).toEqual([property()]);
    await hydratePropertyPortalTexts(db, "org", "storia", [{ ...property(), organization_id: "other" }]);
    expect(db.reads).toHaveLength(0);
  });
  it("fails closed rather than emitting a partial feed on query failure", async () => {
    await expect(hydratePropertyPortalTexts(database([], { message: "unavailable" }), "org", "storia", [property()])).rejects.toThrow("unavailable");
  });
});

describe("portal text cloning", () => {
  it("copies all destinations and nullable fields with fresh ownership, not publish state", async () => {
    const db = database([text({ title: "Custom" }), text({ portal_key: "olx_direct", description: "OLX" }), text({ portal_key: "homezz", title: "Inactiv", enabled: false }), text({ organization_id: "other", title: "Foreign" })]);
    await clonePropertyPortalTexts(db, "org", "p", "copy", "actor");
    expect(db.inserts.flat()).toEqual([
      { organization_id: "org", property_id: "copy", portal_key: "storia", title: "Custom", description: null, enabled: true, created_by: "actor", updated_by: "actor" },
      { organization_id: "org", property_id: "copy", portal_key: "olx_direct", title: null, description: "OLX", enabled: true, created_by: "actor", updated_by: "actor" },
      { organization_id: "org", property_id: "copy", portal_key: "homezz", title: "Inactiv", description: null, enabled: false, created_by: "actor", updated_by: "actor" },
    ]);
  });
  it("does not insert for an empty source and propagates read errors", async () => {
    const db = database([]);
    await clonePropertyPortalTexts(db, "org", "p", "copy", "actor");
    expect(db.inserts).toEqual([]);
    await expect(clonePropertyPortalTexts(database([], { message: "denied" }), "org", "p", "copy", "actor")).rejects.toThrow("denied");
  });
});
