import { describe, expect, it, vi } from "vitest";

vi.mock("./payload.server", () => ({ buildStoriaPayload: vi.fn() }));
vi.mock("./oauth.server", () => ({
  olxAuthorizedRequest: vi.fn(() => {
    throw new Error("No live calls allowed");
  }),
}));

import { processDevelopmentLifecycle, syncDevelopmentClone } from "./development.server";

type Row = Record<string, unknown>;
const DEV = "11111111-1111-4111-8111-111111111111";
const OTHER_DEV = "22222222-2222-4222-8222-222222222222";
const ORG = "org";

/** In-memory stand-in for the admin client: real filters, counted reads, no network. */
function makeDb(seed: Record<string, Row[]>) {
  const tables: Record<string, Row[]> = {};
  for (const [name, rows] of Object.entries(seed)) tables[name] = rows.map((row) => ({ ...row }));
  const reads: string[] = [];
  const queued: { _id: string; _operation: string; _unit: string }[] = [];
  const upserts: Row[] = [];
  let nextUnit = 0;
  const rowsOf = (table: string) => (tables[table] ??= []);
  const value = (row: Row, column: string): unknown => {
    if (column.startsWith("properties.")) {
      const property = rowsOf("properties").find((p) => p["id"] === row["property_id"]);
      return property?.[column.slice("properties.".length)] ?? null;
    }
    return row[column] ?? null;
  };
  const from = (table: string) => {
    const filters: ((row: Row) => boolean)[] = [];
    let range: [number, number] | null = null;
    let mode: "select" | "upsert" | "update" = "select";
    let payload: Row = {};
    const run = (): Row[] => {
      if (mode === "upsert") {
        const all = rowsOf(table);
        const found = all.find(
          (r) => r["property_id"] === payload["property_id"] && r["transaction_kind"] === payload["transaction_kind"],
        );
        const clean = Object.fromEntries(Object.entries(payload).filter(([, v]) => v !== undefined));
        upserts.push(clean);
        if (found) {
          Object.assign(found, clean);
          return [found];
        }
        const created = { id: `new-unit-${++nextUnit}`, ...clean };
        all.push(created);
        return [created];
      }
      const matching = rowsOf(table).filter((row) => filters.every((f) => f(row)));
      if (mode === "update") {
        for (const row of matching) Object.assign(row, payload);
        return matching;
      }
      reads.push(table);
      const sorted = [...matching].sort((a, b) => String(a["id"]).localeCompare(String(b["id"])));
      return range ? sorted.slice(range[0], range[1] + 1) : sorted;
    };
    const q: Record<string, unknown> = {
      select: () => q,
      order: () => q,
      eq: (column: string, expected: unknown) => {
        filters.push((row) => value(row, column) === expected);
        return q;
      },
      is: (column: string, expected: unknown) => {
        filters.push((row) => value(row, column) === expected);
        return q;
      },
      in: (column: string, list: unknown[]) => {
        filters.push((row) => list.includes(value(row, column)));
        return q;
      },
      range: (a: number, b: number) => {
        range = [a, b];
        return q;
      },
      upsert: (v: Row) => {
        mode = "upsert";
        payload = v;
        return q;
      },
      update: (v: Row) => {
        mode = "update";
        payload = v;
        return q;
      },
      maybeSingle: async () => ({ data: run()[0] ?? null, error: null }),
      single: async () => ({ data: run()[0] ?? null, error: null }),
      then: (resolve: (v: unknown) => unknown, reject: (e: unknown) => unknown) =>
        Promise.resolve()
          .then(() => ({ data: run(), error: null }))
          .then(resolve, reject),
    };
    return q;
  };
  const rpc = vi.fn(async (_name: string, args: { _id: string; _operation: string; _unit: string }) => {
    queued.push(args);
    return { error: null };
  });
  return { db: { from, rpc } as never, tables, reads, queued, upserts, rpc };
}

const pid = (n: number) => `p${String(n).padStart(5, "0")}`;
const parentRow = (over: Row = {}): Row => ({
  id: "parent",
  development_id: DEV,
  organization_id: ORG,
  connection_id: "conn",
  portal: "storia",
  status: "published",
  external_uuid: "parent-uuid",
  desired_active: true,
  last_event_at: null,
  ...over,
});
const property = (n: number, over: Row = {}): Row => ({
  id: pid(n),
  organization_id: ORG,
  development_id: DEV,
  for_sale: true,
  for_rent: false,
  status: "active",
  deleted_at: null,
  development_withdrawn_at: null,
  ...over,
});
const tick = (n: number, enabled = true): Row => ({
  id: `sel-${pid(n)}`,
  property_id: pid(n),
  portal_key: "storia",
  enabled,
});

function development(count: number, parent: Row = parentRow()) {
  return {
    development_portal_publications: [parent],
    development_portal_selections: [{ development_id: DEV, portal_key: "storia", enabled: true }],
    properties: Array.from({ length: count }, (_, i) => property(i + 1)),
    portal_publications: Array.from({ length: count }, (_, i) => tick(i + 1)),
    storia_development_units: [] as Row[],
  };
}

const confirmed = {
  advertUuid: "parent-uuid",
  customId: `HBT-DEV-${DEV}`,
  data: { code: "active" },
  eventType: "advert_posted_success",
  eventTimestampMs: 1_000_000_000_000,
  publicUrl: null,
} as never;

describe("ST1 — bifarea Storia pe o unitate de ansamblu", () => {
  it("într-un ansamblu cu 200 de unități pune la coadă doar unitatea ei", async () => {
    const t = makeDb(development(200));
    expect(await syncDevelopmentClone(t.db, ORG, pid(57), false)).toBe("queued_publish");
    expect(t.queued).toHaveLength(1);
    expect(t.queued[0]).toMatchObject({ _id: DEV, _operation: "unit" });
    expect(t.upserts).toHaveLength(1);
    expect(t.upserts[0]).toMatchObject({ property_id: pid(57), transaction_kind: "sale", development_id: DEV });
    expect(t.tables["storia_development_units"]).toHaveLength(1);
    expect(t.reads.length).toBeLessThanOrEqual(7);
  });

  it("o unitate cu vânzare și închiriere pune exact două operații", async () => {
    const seed = development(200);
    seed.properties[9] = property(10, { for_rent: true });
    const t = makeDb(seed);
    await syncDevelopmentClone(t.db, ORG, pid(10), false);
    expect(t.queued.map((q) => q._operation)).toEqual(["unit", "unit"]);
    expect(t.upserts.map((u) => u["transaction_kind"])).toEqual(["sale", "rent"]);
    expect(new Set(t.upserts.map((u) => u["property_id"]))).toEqual(new Set([pid(10)]));
  });

  it.each([
    ["nebifată", { portal_publications: [tick(1, false)] }],
    ["fără bifă salvată", { portal_publications: [] }],
    ["retrasă din ansamblu", { properties: [property(1, { development_withdrawn_at: "2026-12-01T00:00:00Z" })] }],
    ["ștearsă", { properties: [property(1, { deleted_at: "2026-12-01T00:00:00Z" })] }],
    ["vândută", { properties: [property(1, { status: "sold" })] }],
  ])("unitatea %s nu este pusă la coadă", async (_label, over) => {
    const t = makeDb({ ...development(1), ...over });
    await syncDevelopmentClone(t.db, ORG, pid(1), false);
    expect(t.queued).toEqual([]);
    expect(t.upserts).toEqual([]);
  });

  it.each([
    ["investiția neconfirmată", { development_portal_publications: [parentRow({ status: "pending" })] }],
    ["investiția retrasă", { development_portal_publications: [parentRow({ desired_active: false })] }],
    ["Storia nebifat la ansamblu", { development_portal_selections: [{ development_id: DEV, portal_key: "storia", enabled: false }] }],
  ])("%s: nimic la coadă", async (_label, over) => {
    const t = makeDb({ ...development(3), ...over });
    await syncDevelopmentClone(t.db, ORG, pid(2), false);
    expect(t.queued).toEqual([]);
    expect(t.upserts).toEqual([]);
  });

  it("așteaptă retragerea din ansamblul anterior", async () => {
    const seed = development(2);
    seed.storia_development_units = [
      { id: "old", property_id: pid(1), transaction_kind: "sale", development_id: OTHER_DEV, organization_id: ORG, status: "published", external_uuid: "x" },
    ];
    const t = makeDb(seed);
    await expect(syncDevelopmentClone(t.db, ORG, pid(1), false)).rejects.toThrow(
      "Așteaptă confirmarea retragerii din ansamblul anterior.",
    );
    expect(t.queued).toEqual([]);
  });

  it("unitatea deja înscrisă își păstrează identificatorul extern și starea", async () => {
    const seed = development(2);
    seed.storia_development_units = [
      { id: "u1", property_id: pid(1), transaction_kind: "sale", development_id: DEV, organization_id: ORG, status: "published", external_uuid: "child" },
    ];
    const t = makeDb(seed);
    await syncDevelopmentClone(t.db, ORG, pid(1), false);
    expect(t.queued).toEqual([{ _id: DEV, _operation: "unit", _unit: "u1" }]);
    expect(t.tables["storia_development_units"]?.[0]).toMatchObject({ status: "published", external_uuid: "child" });
  });

  it("retragerea funcționează ca înainte: doar unitățile neretrase ale proprietății", async () => {
    const seed = development(200);
    seed.storia_development_units = [
      { id: "u1", property_id: pid(5), transaction_kind: "sale", development_id: DEV, organization_id: ORG, status: "published" },
      { id: "u2", property_id: pid(5), transaction_kind: "rent", development_id: DEV, organization_id: ORG, status: "withdrawn" },
      { id: "u3", property_id: pid(6), transaction_kind: "sale", development_id: DEV, organization_id: ORG, status: "published" },
    ];
    const t = makeDb(seed);
    expect(await syncDevelopmentClone(t.db, ORG, pid(5), true)).toBe("queued_withdraw");
    expect(t.queued).toEqual([{ _id: DEV, _operation: "unit_withdraw", _unit: "u1" }]);
    expect(t.upserts).toEqual([]);
    expect(t.reads).toEqual(["storia_development_units"]);
    expect(await syncDevelopmentClone(t.db, ORG, pid(7), true)).toBe("none");
  });
});

describe("ST1 — confirmarea investiției", () => {
  async function confirm(count: number, over: Record<string, Row[]> = {}) {
    const t = makeDb({ ...development(count, parentRow({ status: "pending" })), ...over });
    const out = await processDevelopmentLifecycle(t.db, confirmed);
    expect(out?.processed).toBe(true);
    return t;
  }

  it("pregătește toate unitățile bifate, cu același număr de citiri la 5 și la 200", async () => {
    const small = await confirm(5);
    const large = await confirm(200);
    expect(small.queued).toHaveLength(5);
    expect(large.queued).toHaveLength(200);
    expect(new Set(large.upserts.map((u) => u["property_id"])).size).toBe(200);
    expect(large.reads.length).toBe(small.reads.length);
    expect(large.reads.length).toBeLessThanOrEqual(5);
    expect(large.tables["development_portal_publications"]?.[0]).toMatchObject({ status: "published" });
  });

  it("nu pierde unități peste 1.000", async () => {
    const t = await confirm(1100);
    expect(t.queued).toHaveLength(1100);
  });

  it("ignoră unitățile nebifate, retrase, șterse sau inactive", async () => {
    const seed = development(6, parentRow({ status: "pending" }));
    seed.portal_publications[0] = tick(1, false);
    seed.portal_publications.splice(1, 1);
    seed.properties[2] = property(3, { development_withdrawn_at: "2026-12-01T00:00:00Z" });
    seed.properties[3] = property(4, { deleted_at: "2026-12-01T00:00:00Z" });
    seed.properties[4] = property(5, { status: "sold" });
    seed.properties[5] = property(6, { for_rent: true });
    const t = makeDb(seed);
    await processDevelopmentLifecycle(t.db, confirmed);
    expect(t.upserts.map((u) => [u["property_id"], u["transaction_kind"]])).toEqual([
      [pid(6), "sale"],
      [pid(6), "rent"],
    ]);
    expect(t.queued).toHaveLength(2);
  });

  it("nu ia bifele sau unitățile altui ansamblu", async () => {
    const seed = development(2, parentRow({ status: "pending" }));
    seed.properties.push(property(900, { development_id: OTHER_DEV }));
    seed.portal_publications.push(tick(900));
    const t = makeDb(seed);
    await processDevelopmentLifecycle(t.db, confirmed);
    expect(t.upserts.map((u) => u["property_id"])).toEqual([pid(1), pid(2)]);
  });

  it("o investiție respinsă nu înscrie nimic", async () => {
    const t = makeDb(development(5, parentRow({ status: "pending" })));
    await processDevelopmentLifecycle(t.db, { ...(confirmed as object), data: { code: "x" }, eventType: "advert_posted_error" } as never);
    expect(t.queued).toEqual([]);
  });
});


describe("EX2 — unitate sau investiție expirată pe Storia", () => {
  const T0 = 1_800_000_000_000;
  const unitRow = (id: string, n: number, over: Row = {}): Row => ({
    id,
    property_id: pid(n),
    transaction_kind: "sale",
    development_id: DEV,
    organization_id: ORG,
    status: "published",
    external_uuid: `uuid-${id}`,
    last_event_at: new Date(T0).toISOString(),
    last_error: null,
    ...over,
  });
  const outdated = (uuid: string, at = T0 + 60_000, code = "outdated") =>
    ({ advertUuid: uuid, customId: null, data: { code }, eventType: "advert_state_changed", eventTimestampMs: at, publicUrl: null }) as never;
  const deselects = (t: ReturnType<typeof makeDb>) =>
    t.rpc.mock.calls.filter(([name]) => name === "storia_unit_expired_deselect").map(([, args]) => args);

  it("`outdated` este o stare proprie, nu o așteptare; celelalte stări rămân la fel", async () => {
    const { investmentEventStatus } = await import("./investment");
    expect(investmentEventStatus("outdated", "advert_state_changed")).toBe("expired");
    expect(investmentEventStatus("active", "advert_state_changed")).toBe("published");
    expect(investmentEventStatus("removed_by_user", null)).toBe("withdrawn");
    expect(investmentEventStatus(null, "advert_posted_error")).toBe("error");
    expect(investmentEventStatus("moderated", "advert_state_changed")).toBe("pending");
  });

  it("unitate expirată: stare „expired”, cere debifarea o singură dată și nu trimite nimic la Storia", async () => {
    const seed = development(3);
    seed.storia_development_units = [unitRow("u1", 1), unitRow("u2", 2)];
    const t = makeDb(seed);
    const out = await processDevelopmentLifecycle(t.db, outdated("uuid-u1"));
    expect(out).toMatchObject({ processed: true });
    expect(out?.note).toContain("Unitate expirată pe Storia");
    expect(t.tables["storia_development_units"]?.[0]).toMatchObject({ status: "expired", last_error: null, external_uuid: "uuid-u1" });
    expect(t.tables["storia_development_units"]?.[1]).toMatchObject({ status: "published" });
    expect(deselects(t)).toEqual([{ p_unit: "u1" }]);
    // Fără operații Storia: nicio retragere, reactivare sau republicare (clientul Storia simulat ar arunca la orice apel).
    expect(t.rpc.mock.calls.map(([name]) => name)).toEqual(["storia_unit_expired_deselect"]);
    expect(t.upserts).toEqual([]);
    // Bifa o scrie numai regula din bază, nu codul.
    expect(t.tables["portal_publications"]?.every((row) => row["enabled"] === true)).toBe(true);
  });

  it("vânzare și închiriere: fiecare expirare cere verificarea, iar regula din bază decide (testată pe SQL)", async () => {
    const seed = development(1);
    seed.properties[0] = property(1, { for_rent: true });
    seed.storia_development_units = [unitRow("s", 1), unitRow("r", 1, { transaction_kind: "rent" })];
    const t = makeDb(seed);
    await processDevelopmentLifecycle(t.db, outdated("uuid-s"));
    expect(t.tables["storia_development_units"]?.map((u) => u["status"])).toEqual(["expired", "published"]);
    await processDevelopmentLifecycle(t.db, outdated("uuid-r", T0 + 120_000));
    expect(deselects(t)).toEqual([{ p_unit: "s" }, { p_unit: "r" }]);
  });

  it("notificare mai veche decât ultima stare: ignorată", async () => {
    const seed = development(1);
    seed.storia_development_units = [unitRow("u1", 1)];
    const t = makeDb(seed);
    const out = await processDevelopmentLifecycle(t.db, outdated("uuid-u1", T0 - 60_000));
    expect(out).toEqual({ processed: true, note: "Eveniment vechi ignorat." });
    expect(t.tables["storia_development_units"]?.[0]).toMatchObject({ status: "published" });
    expect(t.rpc).not.toHaveBeenCalled();
  });

  it("aceeași expirare livrată din nou nu debifează a doua oară o unitate rebifată", async () => {
    const seed = development(1);
    seed.storia_development_units = [unitRow("u1", 1)];
    const t = makeDb(seed);
    await processDevelopmentLifecycle(t.db, outdated("uuid-u1"));
    // Încă expirată: o notificare mai nouă cu aceeași stare nu mai cere debifarea.
    await processDevelopmentLifecycle(t.db, outdated("uuid-u1", T0 + 90_000));
    expect(deselects(t)).toHaveLength(1);
    // Rebifată și retrimisă (în așteptare): aceeași notificare, cu aceeași oră, este ignorată.
    Object.assign(t.tables["storia_development_units"]?.[0] ?? {}, { status: "pending" });
    const out = await processDevelopmentLifecycle(t.db, outdated("uuid-u1", T0 + 90_000));
    expect(out?.note).toBe("Eveniment vechi ignorat.");
    expect(t.tables["storia_development_units"]?.[0]).toMatchObject({ status: "pending" });
    expect(deselects(t)).toHaveLength(1);
    // După reactivare, `active` o face din nou publicată.
    await processDevelopmentLifecycle(t.db, outdated("uuid-u1", T0 + 200_000, "active"));
    expect(t.tables["storia_development_units"]?.[0]).toMatchObject({ status: "published" });
  });

  it("debifarea eșuată nu marchează unitatea, ca notificarea să poată fi reluată", async () => {
    const seed = development(1);
    seed.storia_development_units = [unitRow("u1", 1)];
    const t = makeDb(seed);
    t.rpc.mockResolvedValueOnce({ error: { message: "bază indisponibilă" } } as never);
    await expect(processDevelopmentLifecycle(t.db, outdated("uuid-u1"))).rejects.toThrow("Debifarea unității expirate a eșuat");
    expect(t.tables["storia_development_units"]?.[0]).toMatchObject({ status: "published" });
  });

  it("investiție expirată: stare „expired”, agentul anunțat o dată, bifa și unitățile neschimbate", async () => {
    const seed = development(3);
    seed.storia_development_units = [unitRow("u1", 1), unitRow("u2", 2)];
    const t = makeDb(seed);
    const before = JSON.stringify([t.tables["storia_development_units"], t.tables["portal_publications"], t.tables["development_portal_selections"]]);
    const event = (at: number) =>
      ({ advertUuid: "parent-uuid", customId: `HBT-DEV-${DEV}`, data: { code: "outdated" }, eventType: "advert_state_changed", eventTimestampMs: at, publicUrl: null }) as never;
    expect(await processDevelopmentLifecycle(t.db, event(T0))).toMatchObject({ processed: true });
    await processDevelopmentLifecycle(t.db, event(T0 + 60_000));
    expect(t.tables["development_portal_publications"]?.[0]).toMatchObject({ status: "expired", last_error: null, desired_active: true });
    expect(t.rpc.mock.calls).toEqual([["storia_investment_expired_notify", { p_development: DEV }]]);
    expect(JSON.stringify([t.tables["storia_development_units"], t.tables["portal_publications"], t.tables["development_portal_selections"]])).toBe(before);
    expect(t.upserts).toEqual([]);
  });
});
