import { beforeEach, expect, it, vi } from "vitest";
import type { HouseraSchema } from "./schema";
import { loadHouseraMapping } from "./listing.server";

const state = vi.hoisted(() => ({ choice: null as string | null, selected: [] as string[] }));
const vocabulary: HouseraSchema = {
  currencies: ["EUR"],
  types: [{ code: "apartment", transactions: ["sale", "rent"], subtypes: [{ code: "standard" }] }],
  fields: {
    commission_percent: { type: "decimal" }, commission_note: { type: "text" },
    no_commission: { type: "boolean" }, commission_vat: { type: "boolean" },
    partitioning: { type: "code", values: [{ code: "detached" }] },
  },
  features: [],
};
vi.mock("./taxonomy.server", () => ({
  loadHouseraSchema: async () => ({ schema: vocabulary }),
  refreshHouseraSchema: vi.fn(() => { throw new Error("Niciun apel către portal nu este permis în test"); }),
}));
vi.mock("@/lib/property-portal-texts.server", () => ({ hydratePropertyPortalTexts: async (_db: unknown, _org: string, _portal: string, properties: unknown[]) => properties }));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: (table: string) => {
      const chain = {
        select: (columns: string) => { if (table === "organizations") state.selected.push(columns); return chain; },
        eq: () => chain,
        is: () => chain,
        maybeSingle: async () => ({ data: table === "organizations"
          ? { default_commission_sale: "2%", default_commission_rent: "o chirie", commission_vat: state.choice }
          : { id: "11111111-2222-3333-4444-555555555555", property_type: "apartment", category: null, for_sale: true, for_rent: true,
              commission: null, title: "Apartament luminos", description: "Apartament luminos aproape de parc.", assigned_to: null,
              lat: 47.1752, lng: 27.5701, city: "Iași", street: "Strada Vasile Lupu",
              sale_price: 120000, sale_currency: "EUR", rent_price: 600, rent_currency: "EUR",
              usable_surface: 70, rooms: 3, bedrooms: 2, bathrooms: 1, floor: 2, building_floors: 4, layout: "Decomandat" } }),
      };
      return chain;
    },
  },
}));

beforeEach(() => { state.choice = null; state.selected = []; });

it.each([
  { choice: "plus_vat", expected: true },
  { choice: "no_vat", expected: false },
  { choice: null, expected: undefined },
])("HS2f: încărcătorul comun previzualizării și trimiterii citește alegerea $choice pentru ambele tranzacții", async ({ choice, expected }) => {
  state.choice = choice;
  const result = await loadHouseraMapping("agency-test", "property-test", null);
  expect(state.selected).toEqual(["default_commission_sale, default_commission_rent, commission_vat"]);
  expect(result.errors).toEqual([]);
  expect(result.listings).toHaveLength(2);
  expect(result.listings.map((listing) => [listing.transaction, listing.payload["commission_percent"], listing.payload["commission_note"]]))
    .toEqual([["sale", 2, undefined], ["rent", undefined, "o chirie"]]);
  for (const listing of result.listings) {
    if (expected === undefined) expect(listing.payload).not.toHaveProperty("commission_vat");
    else expect(listing.payload["commission_vat"]).toBe(expected);
  }
});