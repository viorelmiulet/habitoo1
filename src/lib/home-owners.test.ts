// AC3 — „Proprietari noi în zona ta”: etichete, zona implicită și cea aleasă, drepturi, eroare, linkuri și
// lipsa telefonului sau a numelui din răspuns. Numai date inventate; nicio citire reală.
import { describe, expect, it, vi } from "vitest";
import {
  agencyCityKeys, homeOwnersZoneKey, ownerDropLabel, ownerHeadline, ownerIsFresh, ownerPriceLabel, ownerSurfaceLabel, ownerTypeLabel,
  ownersCountLabel, ownersListSearch, parseHomeOwnersZone, toHomeOwnerItem, zoneLabel, type HomeOwnerRow,
} from "./home-owners";
import { loadHomeOwners, loadHomeOwnersForUser } from "./home-owners.server";
import { ORG_BLOCKED_CODE } from "./org-access";
import { parseOwnerPlaces } from "./owner-places";

const row = (over: Partial<HomeOwnerRow> & Record<string, unknown> = {}): HomeOwnerRow => ({
  id: "11111111-1111-4111-8111-111111111111", property_type: "apartament", transaction_type: "Vânzare", rooms: 2,
  city: "București", zone: "Sector 3", neighborhood: "Titan", county: "București", price: "85000", currency: "EUR", surface: "54",
  image: "https://exemplu.test/poza.jpg", first_seen_at: "2027-01-01T08:30:00Z", drop_amount: null, drop_currency: null, ...over,
} as HomeOwnerRow);

type Eq = Record<string, unknown>;
function fakeDb(opts: { org?: { city: string | null; county: string | null } | null; listings?: { city: string; city_key: string; county_key: string }[]; rpc?: { data?: unknown; error?: unknown }; orgless?: boolean; failOn?: string }) {
  const rpcCalls: { name: string; args: Record<string, unknown> }[] = [];
  const reads: string[] = [];
  const db = {
    from(table: string) {
      reads.push(table);
      const eqs: Eq = {};
      const answer = () => {
        if (opts.failOn === table) return { data: null, error: { message: "boom" } };
        if (table === "profiles") return { data: { organization_id: opts.orgless ? null : "o1" }, error: null };
        if (table === "organizations") return { data: opts.org ?? null, error: null };
        return { data: (opts.listings ?? []).filter((l) => Object.entries(eqs).every(([k, v]) => k === "is_owner" || (l as Eq)[k] === v)).slice(0, 1), error: null };
      };
      const q = { select: () => q, eq: (k: string, v: unknown) => { eqs[k] = v; return q; }, maybeSingle: async () => answer(), limit: async () => answer() };
      return q;
    },
    rpc(name: string, args: Record<string, unknown>) {
      rpcCalls.push({ name, args });
      return { abortSignal: async () => ({ data: opts.rpc?.data ?? { count24: 0, items: [] }, error: opts.rpc?.error ?? null }) };
    },
  };
  return { db: db as never, rpcCalls, reads };
}
const BUC = [{ city: "București", city_key: "bucuresti", county_key: "bucuresti" }];
const titan = parseOwnerPlaces(JSON.stringify([{ kind: "neighborhood", county: "bucuresti", city: "bucuresti", zone: "sector 3", neighborhood: "titan" }]));

describe("AC3 — etichetele cardului", () => {
  it("numărul din antet: „12 de ieri”, iar la zero „niciunul de ieri”", () => {
    expect(ownersCountLabel(12)).toBe("12 de ieri");
    expect(ownersCountLabel(1)).toBe("1 de ieri");
    expect(ownersCountLabel(1250)).toBe("1.250 de ieri");
    expect(ownersCountLabel(0)).toBe("niciunul de ieri");
  });
  it("tipul și zona, prețul, suprafața și scăderea de preț", () => {
    const item = toHomeOwnerItem(row());
    expect(ownerHeadline(item)).toBe("Apartament 2 camere · Titan, Sector 3");
    expect(ownerPriceLabel(item).replace(/\s/g, " ")).toBe("85.000 EUR");
    expect(ownerSurfaceLabel(item.surface)).toBe("54 m²");
    expect(ownerTypeLabel({ type: "apartament", rooms: 1 })).toBe("Garsonieră");
    expect(ownerTypeLabel({ type: "garsonieră", rooms: 1 })).toBe("Garsonieră");
    expect(ownerTypeLabel({ type: "casă", rooms: 4 })).toBe("Casă 4 camere");
    expect(ownerTypeLabel({ type: null, rooms: null })).toBe("Anunț");
    expect(ownerPriceLabel({ price: 450, currency: "EUR", transaction: "Închiriere" }).replace(/\s/g, " ")).toBe("450 EUR / lună");
    expect(ownerPriceLabel({ price: null, currency: null, transaction: null })).toBe("Preț nespecificat");
    expect(ownerSurfaceLabel(null)).toBeNull();
    expect(ownerDropLabel({ amount: 6000, currency: "EUR" })).toBe("−6.000 €");
    expect(ownerDropLabel({ amount: 2500, currency: "RON" })).toBe("−2.500 lei");
  });
  it("scăderea de preț apare numai când prețul chiar a scăzut", () => {
    expect(toHomeOwnerItem(row({ drop_amount: "6000", drop_currency: "EUR" })).drop).toEqual({ amount: 6000, currency: "EUR" });
    expect(toHomeOwnerItem(row({ drop_amount: "0" })).drop).toBeNull();
    expect(toHomeOwnerItem(row({ drop_amount: null })).drop).toBeNull();
  });
  it("„Nou” pulsează numai la un anunț apărut în ultima oră", () => {
    const now = new Date("2027-01-01T09:00:00Z");
    expect(ownerIsFresh("2027-01-01T08:30:00Z", now)).toBe(true);
    expect(ownerIsFresh("2027-01-01T07:59:00Z", now)).toBe(false);
    expect(ownerIsFresh(null, now)).toBe(false);
  });
});

describe("AC3 — răspunsul nu conține telefon sau nume", () => {
  it("un rând care ar aduce telefon, nume, titlu sau descriere nu le trece mai departe", async () => {
    const leaky = row({ phone: "0722000111", owner_name: "Ion Popescu", title: "Proprietar Ion Popescu vinde", description: "Sunați la 0722000111", url: "https://exemplu.test/a" });
    const item = toHomeOwnerItem(leaky);
    expect(Object.keys(item).sort()).toEqual(["currency", "drop", "firstSeenAt", "id", "image", "place", "price", "rooms", "surface", "transaction", "type"]);
    const { db } = fakeDb({ rpc: { data: { count24: 1, items: [leaky] } } });
    const text = JSON.stringify(await loadHomeOwners(db, "u1", titan));
    for (const secret of ["0722000111", "Ion Popescu", "phone", "owner_name", "description", "title"]) expect(text).not.toContain(secret);
  });
});

describe("AC3 — zona aleasă și cea implicită", () => {
  it("zona aleasă de utilizator merge la citire întocmai, fără să se citească agenția", async () => {
    const { db, rpcCalls, reads } = fakeDb({ rpc: { data: { count24: 4, items: [row()] } } });
    const result = await loadHomeOwners(db, "u1", titan);
    expect(rpcCalls).toEqual([{ name: "home_new_owner_listings", args: { _places: titan, _limit: 3 } }]);
    expect(reads).toEqual([]);
    expect(result).toMatchObject({ allowed: true, needsZone: false, zone: null, count24: 4 });
  });
  it("până la prima alegere se folosește localitatea agenției", async () => {
    const { db, rpcCalls } = fakeDb({ org: { city: "București", county: "București" }, listings: BUC });
    const result = await loadHomeOwners(db, "u1", undefined);
    expect(result).toMatchObject({ needsZone: false, zone: { label: "București", places: [{ kind: "city", county: "bucuresti", city: "bucuresti", zone: "" }] } });
    expect(rpcCalls[0]?.args._places).toEqual([{ kind: "city", county: "bucuresti", city: "bucuresti", zone: "" }]);
  });
  it("localitatea scrisă cu adresă sau cu județ greșit este recunoscută după nume", async () => {
    expect(agencyCityKeys("Bucuresti, drumul exemplu 1")).toEqual(["bucuresti drumul exemplu 1", "bucuresti"]);
    expect(agencyCityKeys("Floreşti Com. Floreşti")).toContain("floresti");
    expect(agencyCityKeys("  ")).toEqual([]);
    const { db, rpcCalls } = fakeDb({ org: { city: "Bucuresti, drumul exemplu 1", county: "Olt" }, listings: BUC });
    const result = await loadHomeOwners(db, "u1", []);
    expect(result).toMatchObject({ needsZone: false, zone: { label: "București" } });
    expect(rpcCalls[0]?.args._places).toEqual([{ kind: "city", county: "", city: "bucuresti", zone: "" }]);
  });
  it("fără localitate cunoscută cardul cere alegerea zonei și nu citește anunțuri", async () => {
    for (const opts of [{ org: { city: null, county: null } }, { org: { city: "Localitate Inventată", county: "Cluj" }, listings: BUC }, { orgless: true }]) {
      const { db, rpcCalls } = fakeDb(opts);
      expect(await loadHomeOwners(db, "u1", undefined)).toEqual({ allowed: true, needsZone: true });
      expect(rpcCalls).toEqual([]);
    }
  });
  it("alegerea se ține minte separat pentru fiecare utilizator", () => {
    expect(homeOwnersZoneKey("u1")).not.toBe(homeOwnersZoneKey("u2"));
    const saved = JSON.stringify({ label: "Titan — Sector 3", places: titan });
    expect(parseHomeOwnersZone(saved)).toEqual({ label: "Titan — Sector 3", places: titan });
    for (const bad of [null, "", "{", JSON.stringify({ label: "x", places: [] }), JSON.stringify({ places: titan })]) expect(parseHomeOwnersZone(bad)).toBeNull();
    expect(zoneLabel(["Titan — Sector 3", "Cluj-Napoca"])).toBe("Titan — Sector 3 +1");
    expect(zoneLabel([])).toBe("Zona aleasă");
  });
  it("„Vezi toți” duce la listă cu aceeași zonă și cele mai noi întâi", () => {
    const search = ownersListSearch(titan);
    expect(search.sortare).toBe("newest");
    expect(parseOwnerPlaces(search.locuri)).toEqual(titan);
  });
});

describe("AC3 — drepturi și eroare", () => {
  it("cine nu are acces la „Anunțuri particulari” nu primește nimic și nu se citește nimic", async () => {
    const { db, rpcCalls, reads } = fakeDb({ org: { city: "București", county: "București" }, listings: BUC, rpc: { data: { count24: 9, items: [row()] } } });
    const blocked = vi.fn(async () => { throw Object.assign(new Error("oprit"), { code: ORG_BLOCKED_CODE }); });
    expect(await loadHomeOwnersForUser(db, "u1", titan, blocked)).toEqual({ allowed: false });
    expect(blocked).toHaveBeenCalledWith("u1");
    expect(rpcCalls).toEqual([]);
    expect(reads).toEqual([]);
  });
  it("cu acces, citirea merge mai departe", async () => {
    const { db } = fakeDb({ rpc: { data: { count24: 2, items: [row()] } } });
    const result = await loadHomeOwnersForUser(db, "u1", titan, async () => {});
    expect(result).toMatchObject({ allowed: true, count24: 2 });
  });
  it("o citire eșuată este eroare cu „Reîncearcă”, nu zero", async () => {
    const failing = fakeDb({ rpc: { error: { message: "timeout" } } });
    await expect(loadHomeOwners(failing.db, "u1", titan)).rejects.toThrow(/Reîncearcă/);
    await expect(loadHomeOwners(fakeDb({ failOn: "organizations" }).db, "u1", undefined)).rejects.toThrow(/Reîncearcă/);
    await expect(loadHomeOwners(fakeDb({ org: { city: "București", county: null }, failOn: "listings" }).db, "u1", undefined)).rejects.toThrow(/Reîncearcă/);
    await expect(loadHomeOwnersForUser(failing.db, "u1", titan, async () => { throw new Error("rețea"); })).rejects.toThrow(/Reîncearcă/);
  });
});
