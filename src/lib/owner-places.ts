// Selectorul ierarhic „Localități și zone” din Anunțuri particulari:
// Județ → Sector (București) sau Localitate → Cartier. Browser-safe, fără citiri.
import { z } from "zod";
import { geographyKey } from "./private-listing-geography";
import { titleCaseRo } from "./ro-normalize";
import { placeCityKey } from "./search-places";

/** Alegerile vechi (county/city/zone) rămân valabile; „neighborhood” este cartierul exact. */
export const ownerPlaceChoiceSchema = z.object({
  kind: z.enum(["county", "city", "zone", "neighborhood"]),
  county: z.string().max(100),
  city: z.string().max(100),
  zone: z.string().max(100),
  neighborhood: z.string().max(100).optional(),
});
export type OwnerPlaceChoice = z.infer<typeof ownerPlaceChoiceSchema>;

/** [county_key, level2_key, neighborhood_key, county, city, neighborhood, count] din `owner_listings_place_tree`. */
export type OwnerPlaceTreeRow = [string, string, string, string | null, string | null, string | null, number];

export type OwnerPlaceNode = {
  token: string;
  choice: OwnerPlaceChoice;
  level: 1 | 2 | 3;
  key: string;
  label: string;
  /** Calea de la cel mai precis nivel: „Titan — Sector 3 — București”. */
  path: string;
  count: number;
  children: OwnerPlaceNode[];
};

const SECTOR = /^sector [1-6]$/;
const CAPITAL = "bucuresti";

function normalizeChoice(c: OwnerPlaceChoice): OwnerPlaceChoice {
  if (c.kind === "neighborhood") {
    return {
      kind: "neighborhood",
      county: geographyKey(c.county),
      city: geographyKey(c.city),
      zone: geographyKey(c.zone),
      neighborhood: geographyKey(c.neighborhood),
    };
  }
  return { kind: c.kind, county: geographyKey(c.county), city: placeCityKey(c.city), zone: geographyKey(c.zone) };
}

export const ownerPlaceToken = (c: OwnerPlaceChoice) => JSON.stringify(normalizeChoice(c));

const unique = (choices: OwnerPlaceChoice[]) => [
  ...new Map(choices.map((c) => { const n = normalizeChoice(c); return [JSON.stringify(n), n] as const; })).values(),
];

/** Citește `locuri` din URL; text invalid = fără selecție. */
export function parseOwnerPlaces(value?: string): OwnerPlaceChoice[] {
  if (!value) return [];
  try {
    return unique(z.array(ownerPlaceChoiceSchema).parse(JSON.parse(value)));
  } catch {
    return [];
  }
}

export const serializeOwnerPlaces = (choices: OwnerPlaceChoice[]) => (choices.length ? JSON.stringify(unique(choices)) : "");

/**
 * Construiește arborele. Un anunț se numără doar până la nivelul identificat:
 * rândurile fără nivel 2 intră numai în județ, cele fără cartier numai până la sector/localitate.
 */
export function buildOwnerPlaceTree(rows: OwnerPlaceTreeRow[]): OwnerPlaceNode[] {
  const counties = new Map<string, OwnerPlaceNode>();
  const level2 = new Map<string, OwnerPlaceNode>();
  const level3 = new Map<string, OwnerPlaceNode>();
  const make = (level: 1 | 2 | 3, key: string, label: string, path: string, choice: OwnerPlaceChoice): OwnerPlaceNode => ({
    token: ownerPlaceToken(choice), choice: normalizeChoice(choice), level, key, label, path, count: 0, children: [],
  });
  for (const [countyKey, l2Key, nbKey, countyRaw, cityRaw, nbRaw, rawCount] of rows) {
    if (!countyKey) continue;
    const count = Number(rawCount) || 0;
    let county = counties.get(countyKey);
    if (!county) {
      const label = countyKey === CAPITAL ? "București" : titleCaseRo(countyRaw?.trim() || countyKey);
      county = make(1, countyKey, label, label, { kind: "county", county: countyKey, city: "", zone: "" });
      counties.set(countyKey, county);
    }
    county.count += count;
    if (!l2Key) continue;
    const sector = countyKey === CAPITAL && SECTOR.test(l2Key);
    const l2Id = `${countyKey}|${l2Key}`;
    let second = level2.get(l2Id);
    if (!second) {
      const label = sector ? `Sector ${l2Key.slice(-1)}` : titleCaseRo(cityRaw?.trim() || l2Key);
      second = make(2, l2Key, label, `${label} — ${county.label}`, sector
        ? { kind: "zone", county: CAPITAL, city: CAPITAL, zone: l2Key }
        : { kind: "city", county: countyKey, city: l2Key, zone: "" });
      level2.set(l2Id, second);
      county.children.push(second);
    }
    second.count += count;
    if (!nbKey) continue;
    const l3Id = `${l2Id}|${nbKey}`;
    let third = level3.get(l3Id);
    if (!third) {
      const label = titleCaseRo(nbRaw?.trim() || nbKey);
      third = make(3, nbKey, label, `${label} — ${second.path}`, {
        kind: "neighborhood", county: countyKey, city: sector ? CAPITAL : l2Key, zone: sector ? l2Key : "", neighborhood: nbKey,
      });
      level3.set(l3Id, third);
      second.children.push(third);
    }
    third.count += count;
  }
  const byLabel = (a: OwnerPlaceNode, b: OwnerPlaceNode) => a.label.localeCompare(b.label, "ro", { numeric: true });
  const sortAll = (nodes: OwnerPlaceNode[]) => { nodes.sort(byLabel); for (const n of nodes) sortAll(n.children); return nodes; };
  return sortAll([...counties.values()]).sort((a, b) => Number(b.key === CAPITAL) - Number(a.key === CAPITAL));
}

export type OwnerPlaceIndex = Map<string, { node: OwnerPlaceNode; ancestors: string[] }>;

export function indexOwnerPlaces(tree: OwnerPlaceNode[]): OwnerPlaceIndex {
  const index: OwnerPlaceIndex = new Map();
  const walk = (nodes: OwnerPlaceNode[], ancestors: string[]) => {
    for (const node of nodes) {
      index.set(node.token, { node, ancestors });
      walk(node.children, [...ancestors, node.token]);
    }
  };
  walk(tree, []);
  return index;
}

/** Căutare fără diacritice și majuscule („tit” găsește Titan); potrivirile de la început vin primele. */
export function searchOwnerPlaces(tree: OwnerPlaceNode[], query: string, limit = 200): OwnerPlaceNode[] {
  const key = geographyKey(query);
  if (!key) return [];
  const found: { node: OwnerPlaceNode; starts: boolean }[] = [];
  const walk = (nodes: OwnerPlaceNode[]) => {
    for (const node of nodes) {
      const name = geographyKey(node.label);
      if (name.includes(key) || node.key.includes(key)) found.push({ node, starts: name.startsWith(key) || node.key.startsWith(key) });
      walk(node.children);
    }
  };
  walk(tree);
  return found
    .sort((a, b) => Number(b.starts) - Number(a.starts) || a.node.level - b.node.level || b.node.count - a.node.count)
    .slice(0, limit)
    .map((f) => f.node);
}

/**
 * Convertește alegerile din linkurile vechi (`judet`, `oras`, `zona`, `locuri` plat) la nodurile arborelui.
 * O alegere fără corespondent rămâne neschimbată: serverul o filtrează în continuare ca până acum.
 */
export function convertLegacyOwnerPlaces(choices: OwnerPlaceChoice[], tree: OwnerPlaceNode[]): OwnerPlaceChoice[] {
  const index = indexOwnerPlaces(tree);
  const nodes = [...index.values()].map((v) => v.node);
  const out: OwnerPlaceChoice[] = [];
  for (const raw of choices) {
    const c = normalizeChoice(raw);
    if (index.has(JSON.stringify(c)) || c.kind === "county" || c.kind === "neighborhood") { out.push(c); continue; }
    let matches: OwnerPlaceNode[] = [];
    if (c.kind === "city") {
      matches = c.city === CAPITAL && (!c.county || c.county === CAPITAL)
        ? nodes.filter((n) => n.level === 1 && n.key === CAPITAL)
        : nodes.filter((n) => n.level === 2 && n.choice.kind === "city" && n.key === c.city && (!c.county || n.choice.county === c.county));
    } else if (SECTOR.test(c.zone)) {
      matches = nodes.filter((n) => n.level === 2 && n.choice.kind === "zone" && n.key === c.zone);
    } else {
      matches = nodes.filter((n) => n.level === 3 && n.key === c.zone
        && (!c.county || n.choice.county === c.county) && (!c.city || n.choice.city === c.city));
    }
    if (matches.length) out.push(...matches.map((n) => n.choice)); else out.push(c);
  }
  return unique(out);
}

/** Bifarea unui nivel îl include pe tot: alegerile de sub el devin inutile și se scot. */
export function toggleOwnerPlace(picked: string[], node: OwnerPlaceNode): string[] {
  if (picked.includes(node.token)) return picked.filter((t) => t !== node.token);
  const below = new Set<string>();
  const walk = (nodes: OwnerPlaceNode[]) => { for (const n of nodes) { below.add(n.token); walk(n.children); } };
  walk(node.children);
  return [...picked.filter((t) => !below.has(t)), node.token];
}

export function ownerPlaceLabel(choice: OwnerPlaceChoice, index: OwnerPlaceIndex): string {
  const known = index.get(ownerPlaceToken(choice));
  if (known) return known.node.path;
  const c = normalizeChoice(choice);
  return titleCaseRo(c.neighborhood || c.zone || c.city || c.county);
}
