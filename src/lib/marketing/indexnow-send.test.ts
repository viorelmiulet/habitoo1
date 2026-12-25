import { describe, expect, it, vi } from "vitest";
import { INDEXNOW_ENDPOINTS, OFFER_INDEXNOW_BATCH, flushOfferIndexNow, notifyIndexNow, rateLimitPauseMs } from "./indexnow.server";

// Nicio cerere IndexNow reală: `send` este mereu simulat, iar baza de date este în memorie.
const NOW = new Date("2026-12-25T12:00:00.000Z");
const KEY = "cheie-de-test-0123456789abcdef";
const HOUR = 3_600_000;
const offerUrl = (n: number) => `https://www.habitoo.ro/oferta/oferta-${n}`;
type Row = { url: string; enqueued_at: string };

function memoryDb(opts: { queue?: number; receipts?: { url: string; revision: string }[]; heldUntil?: string } = {}) {
  const state = {
    queue: Array.from({ length: opts.queue ?? 0 }, (_, i): Row => ({ url: offerUrl(i + 1), enqueued_at: `t${String(i).padStart(5, "0")}` })),
    receipts: [...(opts.receipts ?? [])] as { url: string; revision: string }[],
    heldUntil: opts.heldUntil ?? "-infinity",
    claims: 0,
  };
  const db = {
    rpc: async () => {
      state.claims += 1;
      const free = state.heldUntil === "-infinity" || new Date(state.heldUntil).getTime() < NOW.getTime();
      if (free) state.heldUntil = new Date(NOW.getTime() + 30_000).toISOString();
      return { data: free, error: null };
    },
    from: (table: string) => {
      if (table === "seo_indexnow_lock") return {
        update: (v: { held_until: string }) => ({ eq: async () => { state.heldUntil = v.held_until; return {}; } }),
        select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { held_until: state.heldUntil }, error: null }) }) }),
      };
      if (table === "seo_indexnow_receipts") return {
        select: () => ({ in: async (_c: string, urls: string[]) => ({ data: state.receipts.filter((r) => urls.includes(r.url)), error: null }) }),
        upsert: async (rows: { url: string; revision: string }[]) => { for (const r of rows) { state.receipts = state.receipts.filter((x) => x.url !== r.url); state.receipts.push({ url: r.url, revision: r.revision }); } return {}; },
      };
      return {
        select: () => ({ order: () => ({ limit: async (n: number) => ({ data: [...state.queue].sort((a, b) => a.enqueued_at.localeCompare(b.enqueued_at)).slice(0, n), error: null }) }) }),
        delete: () => ({ eq: (_c: string, url: string) => ({ eq: async (_d: string, at: string) => { state.queue = state.queue.filter((r) => !(r.url === url && r.enqueued_at === at)); return {}; } }) }),
      };
    },
  };
  return { db, state };
}

type Call = { endpoint: string; urls: string[]; body: string };
/** Răspunsuri în ordine: un cod de stare, [cod, Retry-After] sau "network". */
function fakeSend(script: (number | [number, string] | "network")[]) {
  const calls: Call[] = [];
  const send = (async (endpoint: string, init: { body: string }) => {
    calls.push({ endpoint, urls: (JSON.parse(init.body) as { urlList: string[] }).urlList, body: init.body });
    const next = script[calls.length - 1] ?? 200;
    if (next === "network") throw new Error("down");
    const [status, retryAfter] = Array.isArray(next) ? next : [next, null];
    return new Response(null, { status, headers: retryAfter ? { "Retry-After": retryAfter } : {} });
  }) as unknown as typeof fetch;
  return { send, calls };
}
const run = (m: ReturnType<typeof memoryDb>, f: ReturnType<typeof fakeSend>, staticRevisions: { url: string; revision: string }[] = []) =>
  flushOfferIndexNow({ key: KEY, db: m.db, send: f.send, now: () => NOW, staticRevisions });
const [MAIN, FALLBACK] = INDEXNOW_ENDPOINTS;

describe("SEA5 — trimiterea IndexNow (simulată)", () => {
  it("200 la prima adresă: o singură cerere, coada golită, blocaj eliberat", async () => {
    const m = memoryDb({ queue: 3 }); const f = fakeSend([200]);
    const r = await run(m, f);
    expect(r).toEqual({ sent: 3, staticSent: 0, status: 200 });
    expect(f.calls.map((c) => c.endpoint)).toEqual([MAIN]);
    expect(m.state.queue).toHaveLength(0);
    expect(m.state.heldUntil).toBe(NOW.toISOString());
  });

  it("429 apoi 200 la a doua adresă, cu același conținut", async () => {
    const m = memoryDb({ queue: 2 }); const f = fakeSend([429, 200]);
    const r = await run(m, f);
    expect(f.calls.map((c) => c.endpoint)).toEqual([MAIN, FALLBACK]);
    expect(f.calls[1]?.body).toBe(f.calls[0]?.body);
    expect(r).toEqual({ sent: 2, staticSent: 0, status: 200 });
    expect(m.state.queue).toHaveLength(0);
  });

  it("5xx sau eroare de rețea la prima adresă: o singură încercare la a doua", async () => {
    for (const first of [503, "network"] as const) {
      const m = memoryDb({ queue: 1 }); const f = fakeSend([first, 202]);
      expect((await run(m, f)).sent).toBe(1);
      expect(f.calls.map((c) => c.endpoint)).toEqual([MAIN, FALLBACK]);
    }
    const m = memoryDb({ queue: 1 }); const f = fakeSend([503, "network"]);
    const r = await run(m, f);
    expect(f.calls).toHaveLength(2);
    expect(r).toEqual({ sent: 0, staticSent: 0, status: null });
    expect(m.state.queue).toHaveLength(1);
    expect(m.state.heldUntil).toBe(NOW.toISOString());
  });

  it("429 la ambele, fără Retry-After: pauză 6 ore, coada neatinsă", async () => {
    const m = memoryDb({ queue: 5 }); const f = fakeSend([429, 429]);
    const r = await run(m, f);
    const until = new Date(NOW.getTime() + 6 * HOUR).toISOString();
    expect(r).toEqual({ sent: 0, staticSent: 0, status: 429, pausedUntil: until });
    expect(m.state.heldUntil).toBe(until);
    expect(m.state.queue).toHaveLength(5);
    expect(f.calls).toHaveLength(2);
  });

  it("429 la ambele, cu Retry-After: minimum o oră, maximum 24 de ore", async () => {
    for (const [header, hours] of [["7200", 2], ["60", 1], ["999999", 24], [new Date(NOW.getTime() + 3 * HOUR).toUTCString(), 3]] as const) {
      const m = memoryDb({ queue: 2 }); const f = fakeSend([429, [429, header]]);
      const r = await run(m, f);
      expect(r.pausedUntil).toBe(new Date(NOW.getTime() + hours * HOUR).toISOString());
      expect(m.state.heldUntil).toBe(r.pausedUntil);
      expect(m.state.queue).toHaveLength(2);
    }
    expect(rateLimitPauseMs(null, NOW)).toBe(6 * HOUR);
    expect(rateLimitPauseMs("nu-e-numar", NOW)).toBe(6 * HOUR);
  });

  it("403: pauză 24 de ore, fără a doua adresă, iar jurnalul are doar codul de stare", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {}); const info = vi.spyOn(console, "info").mockImplementation(() => {});
    for (const status of [400, 403, 422]) {
      const m = memoryDb({ queue: 4 }); const f = fakeSend([status]);
      const r = await run(m, f);
      expect(f.calls.map((c) => c.endpoint)).toEqual([MAIN]);
      expect(r).toEqual({ sent: 0, staticSent: 0, status, pausedUntil: new Date(NOW.getTime() + 24 * HOUR).toISOString() });
      expect(m.state.queue).toHaveLength(4);
    }
    const logged = [...warn.mock.calls, ...info.mock.calls].flat().join("\n");
    expect(logged).toContain("status 403");
    expect(logged).not.toContain(KEY);
    warn.mockRestore(); info.mockRestore();
  });

  it("rulare în timpul pauzei: nicio cerere, coada neatinsă, pausedUntil în răspuns", async () => {
    const until = new Date(NOW.getTime() + 5 * HOUR).toISOString();
    const m = memoryDb({ queue: 3, heldUntil: until }); const f = fakeSend([]);
    const r = await run(m, f, [{ url: "https://www.habitoo.ro/preturi", revision: "2026-12-25" }]);
    expect(f.calls).toHaveLength(0);
    expect(r).toEqual({ sent: 0, staticSent: 0, status: null, pausedUntil: until });
    expect(m.state.queue).toHaveLength(3);
    expect(m.state.heldUntil).toBe(until);
    await notifyIndexNow([{ url: "https://www.habitoo.ro/preturi", revision: "2026-12-25" }], { key: KEY, db: m.db, send: f.send, now: () => NOW });
    expect(f.calls).toHaveLength(0);
  });

  it("loturi de 200, cel mult două la o rulare", async () => {
    const m = memoryDb({ queue: 450 }); const f = fakeSend([200, 200, 200]);
    const r = await run(m, f);
    expect(OFFER_INDEXNOW_BATCH).toBe(200);
    expect(f.calls.map((c) => c.urls.length)).toEqual([200, 200]);
    expect(f.calls[0]?.urls[0]).toBe(offerUrl(1));
    expect(f.calls[1]?.urls[0]).toBe(offerUrl(201));
    expect(r.sent).toBe(400);
    expect(m.state.queue).toHaveLength(50);
  });

  it("paginile statice au prioritate; ofertele nu pleacă dacă ele sunt refuzate", async () => {
    const pages = [{ url: "https://www.habitoo.ro/preturi", revision: "2026-12-25" }, { url: "https://www.habitoo.ro/despre", revision: "2026-12-01" }];
    const m = memoryDb({ queue: 2, receipts: [{ url: "https://www.habitoo.ro/despre", revision: "2026-12-01" }] }); const f = fakeSend([200, 200]);
    const r = await run(m, f, pages);
    expect(f.calls.map((c) => c.urls)).toEqual([["https://www.habitoo.ro/preturi"], [offerUrl(1), offerUrl(2)]]);
    expect(r).toEqual({ sent: 2, staticSent: 1, status: 200 });
    expect(m.state.receipts).toContainEqual({ url: "https://www.habitoo.ro/preturi", revision: "2026-12-25" });

    const blocked = memoryDb({ queue: 2 }); const g = fakeSend([429, 429]);
    const again = await run(blocked, g, pages);
    expect(g.calls).toHaveLength(2);
    expect(again.sent).toBe(0); expect(again.staticSent).toBe(0); expect(again.pausedUntil).toBeDefined();
    expect(blocked.state.queue).toHaveLength(2); expect(blocked.state.receipts).toHaveLength(0);
  });

  it("notifyIndexNow folosește aceeași trimitere: a doua adresă și pauză la 429 dublu", async () => {
    const page = [{ url: "https://www.habitoo.ro/preturi", revision: "2026-12-25" }];
    const m = memoryDb(); const f = fakeSend([429, 202]);
    await notifyIndexNow(page, { key: KEY, db: m.db, send: f.send, now: () => NOW });
    expect(f.calls.map((c) => c.endpoint)).toEqual([MAIN, FALLBACK]);
    expect(m.state.receipts).toHaveLength(1);
    expect(m.state.heldUntil).toBe(NOW.toISOString());

    const p = memoryDb(); const g = fakeSend([429, [429, "7200"]]);
    await notifyIndexNow(page, { key: KEY, db: p.db, send: g.send, now: () => NOW });
    expect(p.state.receipts).toHaveLength(0);
    expect(p.state.heldUntil).toBe(new Date(NOW.getTime() + 2 * HOUR).toISOString());
  });
});
