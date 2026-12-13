import { describe, expect, it, vi } from "vitest";
import { HouseraError, type HouseraRequest } from "./client.server";
import {
  HOUSERA_COMPLEX_DRY_RUN, applyHouseraDevelopmentEvent, applyHouseraDevelopmentSelection, houseraDevelopmentConnectionActive,
  publishHouseraDevelopment, sweepHouseraDevelopments, withdrawHouseraDevelopment, type HouseraComplexDeps,
} from "./complex.server";
import type { HouseraSchema } from "./schema";
import { houseraEventEffect } from "./events";
import { eligibleDevelopmentPortalIds } from "@/lib/developments/portal-selections";
import { unitDevelopmentPortalIds } from "@/lib/developments/clone";
import { applyDevelopmentPortalChanges, runDevelopmentPortalJob, type DevelopmentPortalJob } from "@/lib/developments/portal-jobs";
import { summarizeHouseraDevelopment } from "@/lib/developments/portal-status";
import { allPortals } from "@/lib/portals/registry";

type Row = Record<string, unknown>;
/** Bază de date simulată, în memorie: doar operațiile folosite de publicarea ansamblului. */
function fakeAdmin(tables: Record<string, Row[]>) {
  const from = (table: string) => {
    const rows = () => (tables[table] ??= []);
    const filters: Array<(r: Row) => boolean> = [];
    let op: "select" | "update" | "insert" | "upsert" = "select";
    let payload: Row = {};
    let conflict: string[] = [];
    let sort: { col: string; asc: boolean } | null = null;
    let max = Infinity;
    const run = (): Row[] => {
      if (op === "insert") { rows().push({ ...payload }); return [payload]; }
      if (op === "upsert") {
        const hit = rows().find((r) => conflict.every((c) => r[c] === payload[c]));
        if (hit) Object.assign(hit, payload); else rows().push({ id: `pub-${rows().length + 1}`, ...payload });
        return [payload];
      }
      const hits = rows().filter((r) => filters.every((f) => f(r)));
      if (op === "update") { for (const r of hits) Object.assign(r, payload); return hits; }
      const sorted = sort ? [...hits].sort((a, b) => String(a[sort!.col]).localeCompare(String(b[sort!.col])) * (sort!.asc ? 1 : -1)) : hits;
      return sorted.slice(0, max);
    };
    const api: Record<string, unknown> = {
      select: () => api,
      update: (p: Row) => { op = "update"; payload = p; return api; },
      insert: (p: Row) => { op = "insert"; payload = p; return api; },
      upsert: (p: Row, o: { onConflict: string }) => { op = "upsert"; payload = p; conflict = o.onConflict.split(","); return api; },
      eq: (c: string, v: unknown) => { filters.push((r) => r[c] === v); return api; },
      neq: (c: string, v: unknown) => { filters.push((r) => r[c] !== v); return api; },
      lt: (c: string, v: string) => { filters.push((r) => String(r[c]) < v); return api; },
      is: (c: string, v: null) => { filters.push((r) => (r[c] ?? null) === v); return api; },
      in: (c: string, v: unknown[]) => { filters.push((r) => v.includes(r[c])); return api; },
      order: (col: string, o?: { ascending?: boolean }) => { sort = { col, asc: o?.ascending !== false }; return api; },
      limit: (n: number) => { max = n; return api; },
      range: () => api,
      maybeSingle: async () => ({ data: run()[0] ?? null, error: null }),
      then: (ok: (v: { data: Row[]; error: null }) => unknown, fail?: (e: unknown) => unknown) => Promise.resolve({ data: run(), error: null }).then(ok, fail),
    };
    return api;
  };
  return { from };
}

const all = ["apartment", "complex"];
const f = (type: string, types = all, values?: string[]) => ({ type, types, ...(values ? { values: values.map((code) => ({ code })) } : {}) });
const schema: HouseraSchema = {
  types: [{ code: "complex", transactions: ["sale"] }], currencies: ["EUR"], features: [],
  fields: {
    county: f("text"), area: f("text"), country: f("country"), price_currency: f("currency"), year_built: f("integer"),
    complex_mode: f("code", ["complex"], ["blocks", "houses", "offices"]), project_stage: f("code", ["complex"], ["launch", "under_construction", "finished"]),
    top_level: f("code", ["complex"], ["none"]), reg_p: f("integer"), reg_e: f("integer"), reg_s: f("integer"), reg_d: f("integer"),
    delivery_quarter: f("integer"), delivery_year: f("integer"), unit_types: f("objects"),
  },
};
const DEV = "11111111-2222-4333-8444-555555555555";
const ORG = "org-1";
const REF = `listings/ref/dev-${DEV}`;
const NOW = new Date("2026-12-13T07:00:00Z");

type Call = { path: string; method: string; body: unknown; headers?: Record<string, string> };
function setup(reply: (c: Call) => { status?: number; data?: unknown; headers?: Record<string, string> } | Error = () => ({})) {
  const tables: Record<string, Row[]> = {
    developments: [{
      id: DEV, organization_id: ORG, status: "active", deleted_at: null, name: "Ansamblul Nord Residence",
      description: "Două blocuri cu parter și opt etaje, la zece minute de parc, cu parcare subterană.", city: "Iași", county: "Iași", district: "Copou",
      street: "Strada Sărărie", street_number: "40", address: null, lat: 47.1712, lng: 27.5749, location_precise: true,
      construction_stage: "Finalizată", delivery_date: "2024-05-01", floors_count: 8, total_units: null, area_from: null, area_to: null, price_from: null, currency: "EUR",
    }],
    properties: [{ id: "unit-1", organization_id: ORG, development_id: DEV, deleted_at: null, status: "active", property_type: "apartment", category: null, for_sale: true, rooms: 2, usable_surface: 54, surface: null, built_surface: null, price: null, sale_price: 72000, currency: "EUR", sale_currency: "EUR", building_floors: 8 }],
    development_portal_selections: [{ development_id: DEV, portal_key: "housera", enabled: true }],
    development_portal_publications: [],
    portal_operation_logs: [],
    portal_publications: [],
  };
  const calls: Call[] = [];
  const client = {
    requestMeta: vi.fn(async (path: string, req: HouseraRequest = {}) => {
      const call: Call = { path, method: req.method ?? "GET", body: req.body, headers: req.headers };
      calls.push(call);
      const r = reply(call);
      if (r instanceof Error) throw r;
      return { status: r.status ?? 200, headers: new Headers(r.headers ?? {}), data: (r.data ?? null) as never };
    }),
  };
  let allowLive = true;
  let photoHash: string | null = "photos-1";
  const deps: HouseraComplexDeps = {
    admin: fakeAdmin(tables), env: { HOUSERA_CLIENT_ID: "id", HOUSERA_CLIENT_SECRET: "secret", HOUSERA_ENV: "production" }, now: () => NOW,
    schema: async () => schema,
    connection: async () => ({ key: "1|hsr_live_abcdefgh", allowLive, connectionId: "conn-1" }),
    client: () => client,
    photos: async () => ({ hash: photoHash, urls: async () => ["https://media.example.test/a.jpg", "https://media.example.test/b.jpg"], warnings: [] }),
  };
  const pub = () => tables["development_portal_publications"]![0];
  return { tables, calls, deps, pub, setLive: (v: boolean) => { allowLive = v; }, setPhotos: (h: string | null) => { photoHash = h; } };
}
const created = (c: Call) => (c.method === "PUT" && c.path === REF
  ? { status: 201, data: { data: { code: "HEWPUTA8", status: "draft", etag: 'W/"1"', url: "https://housera.ro/ansamblu/HEWPUTA8" }, warnings: [] } }
  : { status: 202, data: { data: { etag: 'W/"2"' } } });
const refusal = (code: string, pointer: string) => new HouseraError("validation", `Housera a refuzat anunțul.\n${pointer}: ${code}`, 422, "validation", [code], [pointer]);

describe("HC2 — unitățile se leagă când ansamblul primește cod", () => {
  const withOwner = (t: ReturnType<typeof setup>) => { Object.assign(t.tables["developments"]![0]!, { assigned_to: "agent-1", created_by: "author-1" }); return t; };

  it("primul cod pune unitățile în coadă o singură dată; același cod nu le mai pune", async () => {
    const t = withOwner(setup(created));
    const enqueueUnits = vi.fn(async () => 2);
    await publishHouseraDevelopment(DEV, { force: true }, { ...t.deps, enqueueUnits });
    expect(enqueueUnits).toHaveBeenCalledTimes(1);
    expect(enqueueUnits).toHaveBeenCalledWith({ organizationId: ORG, developmentId: DEV, actorId: "agent-1" });
    expect(t.tables["portal_operation_logs"]!.some((l) => l["operation"] === "development_units_link" && l["success"] === true)).toBe(true);
    await publishHouseraDevelopment(DEV, { force: true }, { ...t.deps, enqueueUnits });
    expect(enqueueUnits).toHaveBeenCalledTimes(1);
  });

  it("codul schimbat le pune din nou în coadă", async () => {
    let code = "HEWPUTA8";
    const t = withOwner(setup((c) => (c.method === "PUT" && c.path === REF ? { status: 200, data: { data: { code, status: "pending", etag: 'W/"1"', url: "" }, warnings: [] } } : { status: 202, data: { data: { etag: 'W/"2"' } } })));
    const enqueueUnits = vi.fn(async () => 1);
    await publishHouseraDevelopment(DEV, { force: true }, { ...t.deps, enqueueUnits });
    code = "NOUCOD99";
    await publishHouseraDevelopment(DEV, { force: true }, { ...t.deps, enqueueUnits });
    expect(enqueueUnits).toHaveBeenCalledTimes(2);
    expect(t.pub()!["external_uuid"]).toBe("NOUCOD99");
  });

  it("un refuz al ansamblului nu pune nimic în coadă, iar o coadă căzută nu strică publicarea", async () => {
    const refused = withOwner(setup(() => refusal("complex_duplicate", "listing")));
    const never = vi.fn(async () => 1);
    await publishHouseraDevelopment(DEV, { force: true }, { ...refused.deps, enqueueUnits: never });
    expect(never).not.toHaveBeenCalled();
    const t = withOwner(setup(created));
    const r = await publishHouseraDevelopment(DEV, { force: true }, { ...t.deps, enqueueUnits: async () => { throw new Error("coadă indisponibilă"); } });
    expect(r).toMatchObject({ ok: true, action: "sent" });
    expect(t.pub()!["external_uuid"]).toBe("HEWPUTA8");
    expect(t.tables["portal_operation_logs"]!.some((l) => l["operation"] === "development_units_link" && l["success"] === false)).toBe(true);
  });
});

describe("publicarea ansamblului pe Housera", () => {
  it("PUT pe dev-<id>, apoi pozele, cu starea salvată în development_portal_publications", async () => {
    const t = setup(created);
    const r = await publishHouseraDevelopment(DEV, { force: true }, t.deps);
    expect(r).toMatchObject({ ok: true, action: "sent" });
    expect(t.calls.map((c) => `${c.method} ${c.path}`)).toEqual([`PUT ${REF}`, "PUT listings/HEWPUTA8/photos"]);
    const body = t.calls[0]!.body as Record<string, unknown>;
    expect(body).toMatchObject({ type: "complex", transaction: "sale", complex_mode: "blocks", project_stage: "finished", year_built: 2024 });
    expect(body).not.toHaveProperty("price");
    expect(body).not.toHaveProperty("complex");
    expect(t.calls[1]!.body).toEqual({ photos: [{ url: "https://media.example.test/a.jpg" }, { url: "https://media.example.test/b.jpg" }] });
    expect(t.pub()).toMatchObject({
      development_id: DEV, organization_id: ORG, portal: "housera", external_uuid: "HEWPUTA8", status: "pending", last_error: null,
      portal_env: "production", public_url: "https://housera.ro/ansamblu/HEWPUTA8", photos_hash: "photos-1", etag: 'W/"2"', desired_active: false,
    });
    expect(typeof t.pub()!["payload_hash"]).toBe("string");
    // Bifa ansamblului nu atinge unitățile: nicio selecție de portal scrisă pentru ele.
    expect(t.tables["portal_publications"]).toEqual([]);
    expect(t.tables["development_portal_publications"]).toHaveLength(1);
  });

  it("fără schimbări nu se trimite nimic; o poză nouă retrimite", async () => {
    const t = setup(created);
    await publishHouseraDevelopment(DEV, { force: true }, t.deps);
    t.calls.length = 0;
    expect(await publishHouseraDevelopment(DEV, {}, t.deps)).toMatchObject({ ok: true, action: "unchanged" });
    expect(t.calls).toEqual([]);
    t.setPhotos("photos-2");
    expect(await publishHouseraDevelopment(DEV, {}, t.deps)).toMatchObject({ action: "sent" });
    expect(t.calls.map((c) => `${c.method} ${c.path}`)).toEqual([`PUT ${REF}`, "PUT listings/HEWPUTA8/photos"]);
    expect(t.calls[0]!.headers).toEqual({ "If-Match": 'W/"2"' });
    expect(t.pub()).toMatchObject({ photos_hash: "photos-2" });
  });

  it("duplicate_listing: păstrează existing.code și îl editează cu PATCH, fără tip și tranzacție", async () => {
    const t = setup((c) => {
      if (c.method === "PUT" && c.path === REF) return new HouseraError("refused", "Ai deja un anunț Housera", 409, "duplicate_listing", [], [], { code: "EXIST123", external_ref: null });
      if (c.method === "PATCH") return { status: 200, data: { data: { status: "pending", etag: 'W/"9"' } } };
      return { status: 202 };
    });
    expect(await publishHouseraDevelopment(DEV, { force: true }, t.deps)).toMatchObject({ ok: true, action: "sent" });
    expect(t.calls.map((c) => `${c.method} ${c.path}`)).toEqual([`PUT ${REF}`, "PATCH listings/EXIST123", "PUT listings/EXIST123/photos"]);
    const patch = t.calls[1]!.body as Record<string, unknown>;
    expect(patch).not.toHaveProperty("type");
    expect(patch).not.toHaveProperty("transaction");
    expect(patch).toMatchObject({ complex_mode: "blocks", title: "Ansamblul Nord Residence" });
    expect(t.pub()).toMatchObject({ external_uuid: "EXIST123", status: "pending", last_error: null });
  });

  it.each([
    ["complex_duplicate", "title", "Ansamblul este deja publicat pe Housera de altă firmă."],
    ["firm_not_approved", "contact_as", "Firma nu este încă aprobată de Housera pentru ansambluri."],
    ["complex_developers_only", "type", "Contul Housera conectat nu poate publica ansambluri."],
  ])("%s: mesaj pe înțeles pe cardul ansamblului, fără retrimiterea aceluiași conținut", async (code, pointer, message) => {
    const t = setup(() => refusal(code, pointer));
    expect(await publishHouseraDevelopment(DEV, { force: true }, t.deps)).toEqual({ ok: false, action: "failed", message });
    expect(t.pub()).toMatchObject({ status: "error", last_error: message, external_uuid: null });
    t.calls.length = 0;
    expect(await publishHouseraDevelopment(DEV, {}, t.deps)).toMatchObject({ action: "unchanged" });
    expect(t.calls).toEqual([]);
    expect(t.pub()).toMatchObject({ status: "error", last_error: message });
  });

  it("alt refuz 422 păstrează mesajul Housera; o eroare trecătoare se reia", async () => {
    const t = setup(() => refusal("required", "street"));
    const r = await publishHouseraDevelopment(DEV, { force: true }, t.deps);
    expect(r.message).toContain("Housera a refuzat anunțul.");
    const temp = setup(() => new HouseraError("temporary", "Housera este temporar indisponibil. Încearcă din nou mai târziu.", 503));
    await publishHouseraDevelopment(DEV, { force: true }, temp.deps);
    expect(temp.pub()).toMatchObject({ status: "error" });
    expect(temp.pub()!["payload_hash"]).toBeUndefined();
    temp.calls.length = 0;
    await publishHouseraDevelopment(DEV, {}, temp.deps);
    expect(temp.calls).toHaveLength(1);
  });

  it("erorile de mapare blochează local, fără nicio cerere", async () => {
    const t = setup(created);
    t.tables["developments"]![0]!["construction_stage"] = null;
    const r = await publishHouseraDevelopment(DEV, { force: true }, t.deps);
    expect(r.action).toBe("blocked");
    expect(r.message).toBe("Ansamblul nu poate fi trimis la Housera: Stadiul ansamblului lipsește: completează «Stadiu construcție» în fișa ansamblului.");
    expect(t.calls).toEqual([]);
    expect(t.pub()).toMatchObject({ status: "error", last_error: r.message });
  });

  it("cu trimiterile reale oprite nu pleacă nimic", async () => {
    const t = setup(created);
    t.setLive(false);
    expect(await publishHouseraDevelopment(DEV, { force: true }, t.deps)).toEqual({ ok: false, action: "dry_run", message: HOUSERA_COMPLEX_DRY_RUN });
    expect(t.calls).toEqual([]);
  });

  it("debifarea retrage: pauză pentru ansamblul activ, ștergere din moderare; rebifarea republică", async () => {
    let status = "active";
    const t = setup((c) => {
      if (c.method === "GET") return { data: { data: { status, etag: 'W/"3"' } } };
      if (c.path.endsWith("/pause")) { status = "paused"; return { data: { data: { status, etag: 'W/"4"' } } }; }
      if (c.path.endsWith("/resume")) { status = "active"; return { data: { data: { status, etag: 'W/"5"' } } }; }
      if (c.method === "DELETE") return { status: 204 };
      if (c.method === "PUT" && c.path === REF) return { data: { data: { code: "HEWPUTA8", status, etag: 'W/"6"', url: "https://housera.ro/ansamblu/HEWPUTA8" } } };
      return { status: 202 };
    });
    await applyHouseraDevelopmentSelection(DEV, true, t.deps);
    expect(t.pub()).toMatchObject({ status: "published", published_at: NOW.toISOString() });
    t.calls.length = 0;
    expect(await applyHouseraDevelopmentSelection(DEV, false, t.deps)).toMatchObject({ ok: true, action: "withdrawn" });
    expect(t.calls.map((c) => `${c.method} ${c.path}`)).toEqual(["GET account/listings/HEWPUTA8", "POST listings/HEWPUTA8/pause"]);
    expect(t.pub()).toMatchObject({ status: "withdrawn", external_uuid: "HEWPUTA8", payload_hash: null });
    t.calls.length = 0;
    await applyHouseraDevelopmentSelection(DEV, true, t.deps);
    expect(t.calls.map((c) => `${c.method} ${c.path}`)).toEqual([`PUT ${REF}`, "POST listings/HEWPUTA8/resume"]);
    expect(t.pub()).toMatchObject({ status: "published" });
    status = "pending";
    t.pub()!["status"] = "pending";
    t.calls.length = 0;
    await withdrawHouseraDevelopment(DEV, t.deps);
    expect(t.calls.map((c) => `${c.method} ${c.path}`)).toEqual(["GET account/listings/HEWPUTA8", "DELETE listings/HEWPUTA8"]);
    expect(t.pub()).toMatchObject({ status: "withdrawn", external_uuid: null, public_url: null });
  });

  it("verificarea periodică trimite doar la schimbare și retrage ansamblul inactiv", async () => {
    const t = setup((c) => (c.method === "GET" ? { data: { data: { status: "active", etag: 'W/"7"', url: "https://housera.ro/ansamblu/HEWPUTA8" } } } : c.path.endsWith("/pause") ? { data: { data: { status: "paused" } } } : created(c)));
    await publishHouseraDevelopment(DEV, { force: true }, t.deps);
    t.pub()!["updated_at"] = "2026-12-13T06:00:00.000Z";
    t.calls.length = 0;
    // Neschimbat și în moderare: doar o citire a stării.
    expect(await sweepHouseraDevelopments(t.deps)).toEqual({ checked: 1, sent: 0, withdrawn: 0 });
    expect(t.calls.map((c) => `${c.method} ${c.path}`)).toEqual(["GET account/listings/HEWPUTA8"]);
    expect(t.pub()).toMatchObject({ status: "published" });
    // Verificat acum: nu mai intră în rularea următoare.
    expect(await sweepHouseraDevelopments(t.deps)).toEqual({ checked: 0, sent: 0, withdrawn: 0 });
    t.pub()!["updated_at"] = "2026-12-13T06:00:00.000Z";
    t.tables["developments"]![0]!["name"] = "Ansamblul Nord Residence Copou";
    t.calls.length = 0;
    expect(await sweepHouseraDevelopments(t.deps)).toMatchObject({ checked: 1, sent: 1 });
    expect(t.calls.map((c) => `${c.method} ${c.path}`)).toEqual([`PUT ${REF}`]);
    t.pub()!["updated_at"] = "2026-12-13T06:00:00.000Z";
    t.tables["developments"]![0]!["status"] = "draft";
    t.calls.length = 0;
    expect(await sweepHouseraDevelopments(t.deps)).toMatchObject({ checked: 1, withdrawn: 1 });
    expect(t.calls.map((c) => c.method)).toEqual(["GET", "POST"]);
    expect(t.pub()).toMatchObject({ status: "withdrawn" });
  });

  it("un ansamblu bifat fără stare salvată este trimis la următoarea verificare; unul nebifat nu", async () => {
    const t = setup(created);
    expect(await sweepHouseraDevelopments(t.deps)).toEqual({ checked: 1, sent: 1, withdrawn: 0 });
    expect(t.pub()).toMatchObject({ external_uuid: "HEWPUTA8", status: "pending" });
    const off = setup(created);
    off.tables["development_portal_selections"]![0]!["enabled"] = false;
    expect(await sweepHouseraDevelopments(off.deps)).toEqual({ checked: 0, sent: 0, withdrawn: 0 });
    expect(off.calls).toEqual([]);
  });

  it("evenimentele Housera pe referința ansamblului îi schimbă starea", async () => {
    const t = setup(created);
    await publishHouseraDevelopment(DEV, { force: true }, t.deps);
    const effect = (type: string, data: Record<string, unknown>) => { const e = houseraEventEffect({ id: "evt", type, data }); if (e.kind !== "listing") throw new Error("efect"); return e; };
    const at = "2026-12-13T08:00:00.000Z";
    expect(await applyHouseraDevelopmentEvent(t.deps.admin, ORG, effect("listing.rejected", { external_ref: `dev-${DEV}`, code: "HEWPUTA8", reason: "Titlu neclar" }), at, "production")).toBe(ORG);
    expect(t.pub()).toMatchObject({ status: "rejected", last_error: "Housera a respins ansamblul: Titlu neclar." });
    await applyHouseraDevelopmentEvent(t.deps.admin, ORG, effect("listing.published", { code: "HEWPUTA8", url: "https://housera.ro/ansamblu/nord" }), at, "production");
    expect(t.pub()).toMatchObject({ status: "published", last_error: null, public_url: "https://housera.ro/ansamblu/nord", published_at: at });
    // Alt mediu, alt cod sau un anunț obișnuit: nu este ansamblul nostru.
    expect(await applyHouseraDevelopmentEvent(t.deps.admin, ORG, effect("listing.paused", { code: "HEWPUTA8" }), at, "staging")).toBeNull();
    expect(await applyHouseraDevelopmentEvent(t.deps.admin, ORG, effect("listing.paused", { code: "ALTCOD" }), at, "production")).toBeNull();
    expect(t.pub()).toMatchObject({ status: "published" });
  });
});

describe("comisionul și agentul la publicarea ansamblului (HC1b)", () => {
  const commissionSchema: HouseraSchema = {
    ...schema,
    fields: { ...schema.fields, commission_percent: f("decimal"), commission_note: f("text"), no_commission: f("boolean"), commission_vat: f("boolean") },
  };
  const MISSING = "Ansamblul nu poate fi trimis la Housera: Comisionul lipsește: completează comisionul implicit la vânzare al agenției din Setări → Agenție.";
  const withCommission = (reply: Parameters<typeof setup>[0], org: Row | null, assignedTo: string | null = "agent-1") => {
    const t = setup(reply);
    t.deps.schema = async () => commissionSchema;
    if (org) t.tables["organizations"] = [{ id: ORG, ...org }];
    t.tables["profiles"] = [{ id: "agent-1", email: "agent@example.test" }, { id: "agent-2", email: null }];
    t.tables["developments"]![0]!["assigned_to"] = assignedTo;
    return t;
  };

  it("trimite comisionul implicit la vânzare al agenției, TVA-ul și emailul responsabilului", async () => {
    const t = withCommission(created, { default_commission_sale: "2%", default_commission_rent: "50%", commission_vat: "plus_vat" });
    expect(await publishHouseraDevelopment(DEV, { force: true }, t.deps)).toMatchObject({ ok: true, action: "sent" });
    const body = t.calls[0]!.body as Row;
    expect(body).toMatchObject({ type: "complex", commission_percent: 2, commission_vat: true, agent: "agent@example.test" });
    expect(body).not.toHaveProperty("no_commission");
    expect(body).not.toHaveProperty("complex");
    expect(body).not.toHaveProperty("unit_ref");

    const zero = withCommission(created, { default_commission_sale: "0%", default_commission_rent: null, commission_vat: "plus_vat" }, "agent-2");
    await publishHouseraDevelopment(DEV, { force: true }, zero.deps);
    const zeroBody = zero.calls[0]!.body as Row;
    expect(zeroBody).toMatchObject({ no_commission: true });
    expect(zeroBody).not.toHaveProperty("commission_vat");
    expect(zeroBody).not.toHaveProperty("agent");
    expect((zero.tables["portal_operation_logs"]![0]!["portal_response"] as { note: string }).note).toContain("Ansamblul nu are agent responsabil cu email; rămâne pe contul agenției.");
  });

  it("fără comision implicit la vânzare se blochează local, fără nicio cerere", async () => {
    const t = withCommission(created, { default_commission_sale: null, default_commission_rent: "50%", commission_vat: "plus_vat" });
    expect(await publishHouseraDevelopment(DEV, { force: true }, t.deps)).toEqual({ ok: false, action: "blocked", message: MISSING });
    expect(t.calls).toEqual([]);
    expect(t.pub()).toMatchObject({ status: "error", last_error: MISSING });
    const noOrg = withCommission(created, null);
    expect(await publishHouseraDevelopment(DEV, { force: true }, noOrg.deps)).toMatchObject({ action: "blocked", message: MISSING });
  });

  it("ultima încercare refuzată și payload schimbat: verificarea periodică retrimite singură, o singură dată", async () => {
    let refuse = true;
    const t = setup((c) => (refuse ? refusal("commission_details_required", "commission_percent") : created(c)));
    t.tables["organizations"] = [{ id: ORG, default_commission_sale: "0%", default_commission_rent: null, commission_vat: "plus_vat" }];
    // Înainte de HC1b: payload fără comision, refuzat de Housera cu 422.
    expect(await publishHouseraDevelopment(DEV, { force: true }, t.deps)).toMatchObject({ ok: false, action: "failed" });
    const refusedHash = t.pub()!["payload_hash"];
    expect(t.pub()).toMatchObject({ status: "error", external_uuid: null });
    expect(refusedHash).toBeTruthy();
    expect(t.calls[0]!.body).not.toHaveProperty("no_commission");
    // Același conținut nu se retrimite.
    t.pub()!["updated_at"] = "2026-12-13T06:00:00.000Z";
    t.calls.length = 0;
    expect(await sweepHouseraDevelopments(t.deps)).toEqual({ checked: 1, sent: 0, withdrawn: 0 });
    expect(t.calls).toEqual([]);
    // Cu comisionul în payload, amprenta diferă: verificarea periodică îl trimite fără nicio altă acțiune.
    refuse = false;
    t.deps.schema = async () => commissionSchema;
    t.pub()!["updated_at"] = "2026-12-13T06:00:00.000Z";
    expect(await sweepHouseraDevelopments(t.deps)).toEqual({ checked: 1, sent: 1, withdrawn: 0 });
    expect(t.calls.map((c) => `${c.method} ${c.path}`)).toEqual([`PUT ${REF}`, "PUT listings/HEWPUTA8/photos"]);
    expect(t.calls[0]!.body).toMatchObject({ no_commission: true });
    expect(t.calls[0]!.body).not.toHaveProperty("commission_vat");
    expect(t.pub()).toMatchObject({ status: "pending", external_uuid: "HEWPUTA8", last_error: null });
    expect(t.pub()!["payload_hash"]).not.toBe(refusedHash);
    // Trimis o dată: rularea următoare nu mai trimite nimic.
    t.pub()!["updated_at"] = "2026-12-13T06:00:00.000Z";
    t.calls.length = 0;
    expect(await sweepHouseraDevelopments(t.deps)).toMatchObject({ sent: 0 });
    expect(t.calls.filter((c) => c.method !== "GET")).toEqual([]);
  });
});

describe("Housera în portalurile ansamblului", () => {
  it("este eligibil doar cu conexiune activă în mediul curent", () => {
    const row = { portal_credentials_encrypted: "enc", settings: { housera_env: "production" } };
    expect(houseraDevelopmentConnectionActive(row, "production")).toBe(true);
    expect(houseraDevelopmentConnectionActive(row, "staging")).toBe(false);
    expect(houseraDevelopmentConnectionActive({ ...row, portal_credentials_encrypted: null }, "production")).toBe(false);
    expect(houseraDevelopmentConnectionActive({ ...row, settings: { housera_env: "production", reconnect_required: true } }, "production")).toBe(false);
    expect(houseraDevelopmentConnectionActive(null, "production")).toBe(false);
    expect(eligibleDevelopmentPortalIds(new Set(["housera"]), allPortals())).toContain("housera");
    expect(eligibleDevelopmentPortalIds(new Set<string>(), allPortals())).not.toContain("housera");
  });

  it("bifa nu atinge unitățile: nici la operația de portaluri, nici la copii sau republicarea unităților", async () => {
    expect(unitDevelopmentPortalIds(["clickimob", "housera", "storia"])).toEqual(["clickimob", "storia"]);
    const job: DevelopmentPortalJob = { id: "j", organization_id: ORG, development_id: DEV, portal_key: "housera", enabled: true, requested_by: "a", attempts: 1, total: 1, changes: [{ portal_key: "housera", enabled: true }, { portal_key: "clickimob", enabled: true }] };
    const apply = vi.fn(async (input: Parameters<Parameters<typeof applyDevelopmentPortalChanges>[2]>[0]) => ({ results: input.data.selections.map((s) => ({ portalId: s.portalId, ok: true, message: null })) }));
    const item = { index: 0, propertyId: "unit-1", portals: ["housera", "clickimob"], skip: false, changes: job.changes! };
    await applyDevelopmentPortalChanges(job, item, apply);
    expect(apply.mock.calls.map(([i]) => i.data.selections)).toEqual([[{ portalId: "clickimob", enabled: true }]]);
    // Doar Housera în operație: unitatea trece fără nicio cerere și fără eroare.
    const only = { ...job, changes: [{ portal_key: "housera", enabled: true }] };
    const unitApply = vi.fn();
    const advance = vi.fn();
    await runDevelopmentPortalJob(only, { step: async () => ({ ...item, changes: only.changes }), advance, release: vi.fn(), finish: vi.fn() }, unitApply);
    expect(unitApply).not.toHaveBeenCalled();
    expect(advance).toHaveBeenCalledWith("j", 0, null);
  });

  it("cardul arată starea ansamblului, linkul public și motivul refuzului", () => {
    const row = { status: "pending", public_url: "https://housera.ro/ansamblu/x", last_error: null, portal_env: "production", external_uuid: "X", photos_hash: null };
    expect(summarizeHouseraDevelopment(row, "production")).toMatchObject({ portalId: "housera", parentOnly: true, total: 0, development: { label: "În moderare Housera", url: "https://housera.ro/ansamblu/x", error: null, note: expect.stringContaining("prima poză") } });
    expect(summarizeHouseraDevelopment({ ...row, status: "published", photos_hash: "h" }, "production").development).toMatchObject({ label: "Publicat", note: null });
    expect(summarizeHouseraDevelopment({ ...row, status: "rejected", last_error: "Housera a respins ansamblul: motiv." }, "production")).toMatchObject({ developmentState: "error", development: { label: "Respins de Housera", url: null, error: "Housera a respins ansamblul: motiv." } });
    expect(summarizeHouseraDevelopment({ ...row, status: "withdrawn" }, "production").development?.label).toBe("Retras");
    expect(summarizeHouseraDevelopment({ ...row, status: "error", last_error: "Eroare" }, "production").development?.label).toBe("Eroare");
    expect(summarizeHouseraDevelopment(row, "staging").development).toMatchObject({ label: "Nepublicat", url: null, error: null });
    expect(summarizeHouseraDevelopment(null, "production").development?.label).toBe("Nepublicat");
  });
});
