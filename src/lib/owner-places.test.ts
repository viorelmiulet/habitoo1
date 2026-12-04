import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  buildOwnerPlaceTree,
  convertLegacyOwnerPlaces,
  indexOwnerPlaces,
  ownerPlaceLabel,
  parseOwnerPlaces,
  searchOwnerPlaces,
  serializeOwnerPlaces,
  toggleOwnerPlace,
  type OwnerPlaceChoice,
  type OwnerPlaceNode,
  type OwnerPlaceTreeRow,
} from "./owner-places";
import { legacyPlaceChoices } from "./search-places";

const FIXTURE = `
CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
CREATE FUNCTION public.ro_normalize_name(_v text) RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT btrim(regexp_replace(lower(translate(coalesce(_v, ''),
    'ĂÂÎȘŞȚŢăâîșşțţ', 'AAISSTTaaisstt')), '[^a-z0-9]+', ' ', 'g'), ' ') $$;
CREATE FUNCTION public.listing_sector_label(v text) RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN public.ro_normalize_name(v) ~ '^sector(ul)? [1-6]$' THEN 'Sector ' || right(public.ro_normalize_name(v),1) ELSE nullif(btrim(v),'') END $$;
CREATE TABLE public.listings(id serial PRIMARY KEY, source text DEFAULT 'olx', is_owner boolean DEFAULT true,
  first_seen_at timestamptz DEFAULT '2026-12-01', county text, city text, zone text, neighborhood text,
  county_key text GENERATED ALWAYS AS (public.ro_normalize_name(county)) STORED,
  city_key text GENERATED ALWAYS AS (public.ro_normalize_name(city)) STORED,
  zone_key text GENERATED ALWAYS AS (public.ro_normalize_name(public.listing_sector_label(zone))) STORED,
  neighborhood_key text GENERATED ALWAYS AS (public.ro_normalize_name(neighborhood)) STORED);
INSERT INTO public.listings(county, city, zone, neighborhood) VALUES
  ('București','București','Sector 3','Titan'), ('București','București','Sector 3','Titan'),
  ('București','București','Sector 3',NULL),
  ('București','București','Sector 6','Militari'), ('București','București','Sector 6',NULL), ('București','București','Sector 6',NULL),
  ('București','București',NULL,NULL),
  ('Cluj','Cluj-Napoca',NULL,'Mărăști'), ('Cluj','Cluj-Napoca',NULL,NULL), ('Cluj','Turda',NULL,NULL), ('Cluj',NULL,NULL,NULL),
  ('Timiș','Timișoara',NULL,'Titan'),
  (NULL,'Dumbrăvița',NULL,NULL);
INSERT INTO public.listings(is_owner, county, city, zone, neighborhood) VALUES (false,'București','București','Sector 3','Titan');
`;

/** Funcția reală a listei, din migrarea ei curentă. */
const pageFunction = () => {
  const sql = readFileSync("drizzle/migrations/0375_remove_facebook_owner_listings.sql", "utf8");
  const start = sql.indexOf("CREATE OR REPLACE FUNCTION public.owner_listings_page");
  return sql.slice(start, sql.indexOf("END $function$;", start) + "END $function$;".length);
};

let db: PGlite;
let tree: OwnerPlaceNode[];

const total = async (places: OwnerPlaceChoice[]) => {
  const { rows } = await db.query<{ total: number }>(
    "SELECT (public.owner_listings_page($1::jsonb, 0, 50, 'newest', now())->>'total')::integer AS total",
    [JSON.stringify({ places })],
  );
  return rows[0]!.total;
};
const find = (path: string) => {
  const node = [...indexOwnerPlaces(tree).values()].map((v) => v.node).find((n) => n.path === path);
  if (!node) throw new Error(`Nod lipsă: ${path}`);
  return node;
};

describe("selectorul ierarhic de localități din Anunțuri particulari", () => {
  beforeAll(async () => {
    db = new PGlite();
    await db.exec(FIXTURE);
    await db.exec(pageFunction());
    await db.exec(readFileSync("drizzle/migrations/0378_owner_listings_place_tree.sql", "utf8"));
    const { rows } = await db.query<{ t: OwnerPlaceTreeRow[] }>("SELECT public.owner_listings_place_tree() AS t");
    tree = buildOwnerPlaceTree(rows[0]!.t);
  });
  afterAll(async () => { await db.close(); });

  it("are trei niveluri: județ → sector (București) sau localitate → cartier, cu București primul", () => {
    expect(tree.map((n) => [n.label, n.count])).toEqual([["București", 7], ["Cluj", 4], ["Timiș", 1]]);
    expect(tree[0]!.children.map((n) => [n.label, n.count])).toEqual([["Sector 3", 3], ["Sector 6", 3]]);
    expect(find("Cluj").children.map((n) => [n.label, n.count])).toEqual([["Cluj-Napoca", 2], ["Turda", 1]]);
    expect(find("Cluj-Napoca — Cluj").children.map((n) => [n.label, n.count])).toEqual([["Mărăști", 1]]);
  });

  it("un anunț cu sector, dar fără cartier, intră la sector, nu la cartiere, și nu apare un grup „fără cartier”", () => {
    const sector6 = find("Sector 6 — București");
    expect(sector6.count).toBe(3);
    expect(sector6.children.map((n) => [n.label, n.count])).toEqual([["Militari", 1]]);
    // Anunțul fără sector se numără doar la București.
    expect(find("București").count - find("București").children.reduce((s, n) => s + n.count, 0)).toBe(1);
  });

  it("bifarea sectorului include anunțurile fără cartier; bifarea cartierului doar pe ale lui", async () => {
    expect(await total([find("Sector 6 — București").choice])).toBe(3);
    expect(await total([find("Militari — Sector 6 — București").choice])).toBe(1);
    // Titan din Timișoara nu intră la Titan din Sector 3.
    expect(await total([find("Titan — Sector 3 — București").choice])).toBe(2);
  });

  it("numărul din selector este egal cu totalul listei, pentru fiecare nod", async () => {
    const nodes = [...indexOwnerPlaces(tree).values()].map((v) => v.node);
    expect(nodes.length).toBe(12);
    for (const node of nodes) expect([node.path, await total([node.choice])]).toEqual([node.path, node.count]);
  });

  it("alegeri de pe niveluri diferite se combină: tot Sector 6 + Titan + tot județul Cluj", async () => {
    const choices = [find("Sector 6 — București"), find("Titan — Sector 3 — București"), find("Cluj")].map((n) => n.choice);
    expect(await total(choices)).toBe(3 + 2 + 4);
    expect(parseOwnerPlaces(serializeOwnerPlaces(choices))).toEqual(choices);
  });

  it("un link vechi cu zona=titan funcționează și se convertește la cartierele din arbore", async () => {
    const legacy = legacyPlaceChoices(undefined, undefined, "titan");
    expect(await total(legacy)).toBe(3);
    const converted = convertLegacyOwnerPlaces(legacy, tree);
    const index = indexOwnerPlaces(tree);
    expect(converted.map((c) => ownerPlaceLabel(c, index)).sort()).toEqual(["Titan — Sector 3 — București", "Titan — Timișoara — Timiș"]);
    expect(await total(converted)).toBe(3);
  });

  it("linkurile vechi cu județ, oraș și sector se convertesc la nodurile lor", () => {
    const index = indexOwnerPlaces(tree);
    const labels = (c: OwnerPlaceChoice[]) => convertLegacyOwnerPlaces(c, tree).map((x) => ownerPlaceLabel(x, index));
    expect(labels(legacyPlaceChoices("Cluj"))).toEqual(["Cluj"]);
    expect(labels(legacyPlaceChoices(undefined, "București"))).toEqual(["București"]);
    expect(labels(legacyPlaceChoices(undefined, "Cluj-Napoca"))).toEqual(["Cluj-Napoca — Cluj"]);
    expect(labels(legacyPlaceChoices(undefined, "București", ["Sectorul 6"]))).toEqual(["Sector 6 — București"]);
    expect(labels(parseOwnerPlaces('[{"kind":"zone","county":"bucuresti","city":"bucuresti","zone":"militari"}]'))).toEqual(["Militari — Sector 6 — București"]);
    // Fără corespondent în arbore: alegerea rămâne cum era.
    expect(convertLegacyOwnerPlaces(legacyPlaceChoices(undefined, "Dumbrăvița"), tree)).toEqual(legacyPlaceChoices(undefined, "Dumbrăvița"));
  });

  it("căutarea ignoră diacriticele și majusculele și păstrează calea", () => {
    expect(searchOwnerPlaces(tree, "tit").map((n) => n.path)).toEqual(["Titan — Sector 3 — București", "Titan — Timișoara — Timiș"]);
    expect(searchOwnerPlaces(tree, "MARASTI").map((n) => n.path)).toEqual(["Mărăști — Cluj-Napoca — Cluj"]);
    expect(searchOwnerPlaces(tree, "timis").map((n) => n.path)).toEqual(["Timiș", "Timișoara — Timiș"]);
    expect(searchOwnerPlaces(tree, "  ")).toEqual([]);
  });

  it("bifarea unui nivel scoate alegerile de sub el", () => {
    const sector3 = find("Sector 3 — București");
    const titan = find("Titan — Sector 3 — București");
    const cluj = find("Cluj");
    const picked = toggleOwnerPlace(toggleOwnerPlace([], titan), cluj);
    expect(toggleOwnerPlace(picked, sector3)).toEqual([cluj.token, sector3.token]);
    expect(toggleOwnerPlace([sector3.token], sector3)).toEqual([]);
  });
});
