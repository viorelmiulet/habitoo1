import { beforeAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { INDEXNOW_ENDPOINTS, INDEXNOW_LOCK_MS, INDEXNOW_POLL_ROUNDS, flushOfferIndexNow } from "./indexnow.server";

// SEA13 — nicio cerere IndexNow reală: `net.http_post` este înlocuit în baza de test, iar la `deliver` baza de date este simulată.
const SITE = "https://www.habitoo.ro";
const [MAIN, FALLBACK] = INDEXNOW_ENDPOINTS;
const KEY = "cheie-de-test-0123456789abcdef";
const body = (over: Record<string, unknown> = {}) => ({ host: "www.habitoo.ro", key: KEY, keyLocation: `${SITE}/${KEY}.txt`, urlList: [`${SITE}/dictionar-imobiliar`], ...over });
const lit = (value: unknown) => `'${JSON.stringify(value).replace(/'/g, "''")}'::jsonb`;

describe("funcțiile IndexNow din baza de date", () => {
  let db: PGlite;
  const post = (endpoint: string, payload: unknown) => db.query<{ id: number }>(`select public.seo_indexnow_post('${endpoint}', ${lit(payload)}) as id`);
  const read = (id: number) => db.query<{ arrived: boolean; status: number | null; retry_after: string | null }>(`select * from public.seo_indexnow_response(${id})`);
  const calls = async () => (await db.query<{ url: string; headers: Record<string, string>; timeout_milliseconds: number; body: { urlList: string[] } }>("select * from net.calls order by id")).rows;

  beforeAll(async () => {
    db = new PGlite();
    await db.exec(`create role anon; create role authenticated; create role service_role;
      grant usage on schema public to anon, authenticated, service_role;
      create schema net;
      create table net.calls(id bigserial primary key, url text, body jsonb, headers jsonb, timeout_milliseconds integer);
      create table net._http_response(id bigint, status_code integer, content_type text, headers jsonb, content text, timed_out boolean, error_msg text, created timestamptz default now());
      create function net.http_post(url text, body jsonb default '{}', params jsonb default '{}', headers jsonb default '{"Content-Type": "application/json"}', timeout_milliseconds integer default 5000)
      returns bigint language plpgsql as $$ declare _id bigint; begin
        if headers->>'Content-Type' <> 'application/json' then raise exception 'Content-Type header must be "application/json"'; end if;
        insert into net.calls(url, body, headers, timeout_milliseconds) values (url, body, headers, timeout_milliseconds) returning id into _id; return _id; end $$;`);
    await db.exec(readFileSync("drizzle/migrations/0422_sea13_indexnow_db_delivery.sql", "utf8").replace(/--> statement-breakpoint/g, ""));
  });

  it("cerere validă: pleacă prin pg_net cu JSON și timeout de 8 secunde, pe oricare dintre cele două adrese", async () => {
    for (const endpoint of [MAIN, FALLBACK]) expect((await post(endpoint, body())).rows[0]?.id).toBeGreaterThan(0);
    const sent = await calls();
    expect(sent.map((c) => c.url)).toEqual([MAIN, FALLBACK]);
    expect(sent[0]?.headers).toEqual({ "Content-Type": "application/json" });
    expect(sent[0]?.timeout_milliseconds).toBe(8000);
    expect(sent[0]?.body.urlList).toEqual([`${SITE}/dictionar-imobiliar`]);
  });

  it("adresă de trimitere nepermisă", async () => {
    for (const endpoint of ["https://example.com/indexnow", "https://api.indexnow.org/indexnow?x=1", "http://api.indexnow.org/indexnow", "https://yandex.com/indexnow"]) {
      await expect(post(endpoint, body())).rejects.toThrow(/endpoint not allowed/);
    }
  });

  it("host greșit sau lipsă", async () => {
    await expect(post(MAIN, body({ host: "crm.habitoo.ro" }))).rejects.toThrow(/host not allowed/);
    await expect(post(MAIN, body({ host: undefined }))).rejects.toThrow(/host not allowed/);
  });

  it("adresă din alt domeniu, alt protocol sau care nu e text", async () => {
    for (const bad of ["https://example.com/pagina", "https://www.habitoo.ro.example.com/", "http://www.habitoo.ro/preturi", "https://crm.habitoo.ro/app", 7]) {
      await expect(post(MAIN, body({ urlList: [`${SITE}/preturi`, bad] }))).rejects.toThrow(/url outside the site/);
    }
    await expect(post(MAIN, body({ urlList: [] }))).rejects.toThrow(/urlList missing/);
    await expect(post(MAIN, body({ urlList: "x" }))).rejects.toThrow(/urlList missing/);
  });

  it("peste 1000 de adrese; exact 1000 trec", async () => {
    const urls = (n: number) => Array.from({ length: n }, (_, i) => `${SITE}/oferta/oferta-${i}`);
    await expect(post(MAIN, body({ urlList: urls(1001) }))).rejects.toThrow(/too many urls/);
    expect((await post(MAIN, body({ urlList: urls(1000) }))).rows[0]?.id).toBeGreaterThan(0);
  });

  it("refuzurile nu lasă nicio cerere în urmă", async () => {
    const before = (await calls()).length;
    await expect(post("https://example.com/indexnow", body())).rejects.toThrow();
    await expect(post(MAIN, body({ urlList: ["https://example.com/"] }))).rejects.toThrow();
    expect(await calls()).toHaveLength(before);
  });

  it("apel fără service_role: refuzat pentru anon și authenticated, permis pentru service_role", async () => {
    for (const role of ["anon", "authenticated"]) {
      await db.exec(`set role ${role}`);
      try {
        await expect(post(MAIN, body())).rejects.toThrow(/permission denied/);
        await expect(read(1)).rejects.toThrow(/permission denied/);
        await expect(db.query("select * from public.seo_indexnow_requests")).rejects.toThrow(/permission denied/);
      } finally { await db.exec("reset role"); }
    }
    await db.exec("set role service_role");
    try {
      const id = (await post(MAIN, body())).rows[0]!.id;
      expect((await read(id)).rows).toEqual([{ arrived: false, status: null, retry_after: null }]);
      await expect(db.query("select * from net._http_response")).rejects.toThrow(/permission denied/);
    } finally { await db.exec("reset role"); }
  });

  it("răspunsul propriei cereri: cod de stare și Retry-After, fără conținut", async () => {
    const id = (await post(MAIN, body())).rows[0]!.id;
    expect((await read(id)).rows).toEqual([{ arrived: false, status: null, retry_after: null }]);
    await db.exec(`insert into net._http_response(id, status_code, headers, content) values (${id}, 429, '{"Retry-After": "7200", "x": "y"}', 'corp')`);
    const row = (await read(id)).rows[0];
    expect(row).toEqual({ arrived: true, status: 429, retry_after: "7200" });
    expect(Object.keys(row ?? {})).toEqual(["arrived", "status", "retry_after"]);
    const timedOut = (await post(MAIN, body())).rows[0]!.id;
    await db.exec(`insert into net._http_response(id, timed_out, error_msg) values (${timedOut}, true, 'timeout')`);
    expect((await read(timedOut)).rows).toEqual([{ arrived: true, status: null, retry_after: null }]);
  });

  it("citirea unui răspuns care nu aparține IndexNow este refuzată", async () => {
    await db.exec(`insert into net._http_response(id, status_code, headers, content) values (999999, 200, '{"Retry-After": "1"}', 'date ale altei integrări')`);
    await expect(read(999999)).rejects.toThrow(/unknown request/);
    await expect(read(123456)).rejects.toThrow(/unknown request/);
  });
});

// ---- deliver, cu baza de date simulată ----
const START = new Date("2026-12-26T08:00:00.000Z").getTime();
const HOUR = 3_600_000;
const iso = (ms: number) => new Date(ms).toISOString();
type Reply = number | [number, string] | "none" | "refused";
type Row = { url: string; enqueued_at: string };

/** Răspunsurile vin în ordinea cererilor; `after` = la a câta citire sosește răspunsul. Ceasul înaintează doar prin `sleep`. */
function world(replies: Reply[], opts: { queue?: number; after?: number } = {}) {
  const state = {
    time: START, heldUntil: "-infinity", lockWrites: [] as string[], sleeps: [] as number[],
    posts: [] as { endpoint: string; body: { host: string; key: string; keyLocation: string; urlList: string[] }; at: number }[],
    reads: new Map<number, number>(),
    queue: Array.from({ length: opts.queue ?? 0 }, (_, i): Row => ({ url: `${SITE}/oferta/oferta-${i + 1}`, enqueued_at: `t${String(i).padStart(5, "0")}` })),
    receipts: [] as { url: string; revision: string }[],
  };
  const db = {
    rpc: async (name: string, args?: { _endpoint?: string; _body?: any; _id?: number }) => {
      if (name === "seo_indexnow_claim") {
        const free = state.heldUntil === "-infinity" || new Date(state.heldUntil).getTime() < state.time;
        if (free) state.heldUntil = iso(state.time + 30_000);
        return { data: free, error: null };
      }
      if (name === "seo_indexnow_post") {
        const reply = replies[state.posts.length] ?? 200;
        state.posts.push({ endpoint: args!._endpoint!, body: args!._body, at: state.time });
        return reply === "refused" ? { data: null, error: { message: "indexnow: endpoint not allowed" } } : { data: state.posts.length, error: null };
      }
      const id = args!._id!; const seen = (state.reads.get(id) ?? 0) + 1; state.reads.set(id, seen);
      const reply = replies[id - 1] ?? 200;
      if (reply === "none" || reply === "refused" || seen < (opts.after ?? 1)) return { data: [{ arrived: false, status: null, retry_after: null }], error: null };
      const [status, retryAfter] = Array.isArray(reply) ? reply : [reply, null];
      return { data: [{ arrived: true, status, retry_after: retryAfter }], error: null };
    },
    from: (table: string) => {
      if (table === "seo_indexnow_lock") return {
        update: (v: { held_until: string }) => ({ eq: async () => { state.heldUntil = v.held_until; state.lockWrites.push(v.held_until); return {}; } }),
        select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { held_until: state.heldUntil }, error: null }) }) }),
      };
      if (table === "seo_indexnow_receipts") return {
        select: () => ({ in: async (_c: string, urls: string[]) => ({ data: state.receipts.filter((r) => urls.includes(r.url)), error: null }) }),
        upsert: async (rows: { url: string; revision: string }[]) => { state.receipts.push(...rows.map((r) => ({ url: r.url, revision: r.revision }))); return {}; },
      };
      return {
        select: () => ({ order: () => ({ limit: async (n: number) => ({ data: [...state.queue].slice(0, n), error: null }) }) }),
        delete: () => ({ eq: (_c: string, url: string) => ({ eq: async (_d: string, at: string) => { state.queue = state.queue.filter((r) => !(r.url === url && r.enqueued_at === at)); return {}; } }) }),
      };
    },
  };
  const run = (staticRevisions: { url: string; revision: string }[] = []) => flushOfferIndexNow({
    key: KEY, db, staticRevisions, now: () => new Date(state.time),
    sleep: async (ms) => { state.sleeps.push(ms); state.time += ms; },
  });
  return { state, run };
}

describe("SEA13 — deliver prin baza de date (simulată)", () => {
  it("200: o singură cerere, cu același conținut ca înainte, coada golită", async () => {
    const w = world([200], { queue: 3 });
    const r = await w.run();
    expect(r).toEqual({ sent: 3, staticSent: 0, status: 200 });
    expect(w.state.posts.map((p) => p.endpoint)).toEqual([MAIN]);
    expect(w.state.posts[0]?.body).toEqual({ host: "www.habitoo.ro", key: KEY, keyLocation: `${SITE}/${KEY}.txt`, urlList: [1, 2, 3].map((n) => `${SITE}/oferta/oferta-${n}`) });
    expect(w.state.sleeps).toEqual([1000]);
    expect(w.state.queue).toHaveLength(0);
    expect(w.state.heldUntil).toBe(iso(START + 1000));
  });

  it("răspunsul sosit la a patra citire este folosit, fără citiri în plus", async () => {
    const w = world([202], { queue: 1, after: 4 });
    expect((await w.run()).sent).toBe(1);
    expect(w.state.sleeps).toEqual([1000, 1000, 1000, 1000]);
    expect(w.state.posts).toHaveLength(1);
  });

  it("429 apoi 200: a doua adresă, același conținut", async () => {
    const w = world([429, 200], { queue: 2 });
    const r = await w.run();
    expect(w.state.posts.map((p) => p.endpoint)).toEqual([MAIN, FALLBACK]);
    expect(w.state.posts[1]?.body).toEqual(w.state.posts[0]?.body);
    expect(r).toEqual({ sent: 2, staticSent: 0, status: 200 });
    expect(w.state.queue).toHaveLength(0);
  });

  it("429 la ambele: pauză din Retry-After, coada neatinsă", async () => {
    const w = world([429, [429, "7200"]], { queue: 5 });
    const r = await w.run();
    const until = iso(START + 2000 + 2 * HOUR);
    expect(r).toEqual({ sent: 0, staticSent: 0, status: 429, pausedUntil: until });
    expect(w.state.heldUntil).toBe(until);
    expect(w.state.queue).toHaveLength(5);
    expect(w.state.posts).toHaveLength(2);

    const plain = world([429, 429], { queue: 1 });
    expect((await plain.run()).pausedUntil).toBe(iso(START + 2000 + 6 * HOUR));
  });

  it("fără răspuns la timp: 12 citiri, apoi a doua adresă; tot fără răspuns înseamnă eroare de rețea, fără pauză", async () => {
    const w = world(["none", 200], { queue: 1 });
    expect(await w.run()).toEqual({ sent: 1, staticSent: 0, status: 200 });
    expect(w.state.reads.get(1)).toBe(INDEXNOW_POLL_ROUNDS);
    expect(w.state.posts.map((p) => p.endpoint)).toEqual([MAIN, FALLBACK]);

    const down = world(["none", "none"], { queue: 4 });
    const r = await down.run();
    expect(r).toEqual({ sent: 0, staticSent: 0, status: null });
    expect(down.state.sleeps).toHaveLength(2 * INDEXNOW_POLL_ROUNDS);
    expect(down.state.posts).toHaveLength(2);
    expect(down.state.queue).toHaveLength(4);
    expect(down.state.heldUntil).toBe(iso(START + 24_000));
  });

  it("cererea refuzată de baza de date: eroare de rețea, fără citiri", async () => {
    const w = world(["refused", "refused"], { queue: 2 });
    expect(await w.run()).toEqual({ sent: 0, staticSent: 0, status: null });
    expect(w.state.sleeps).toHaveLength(0);
    expect(w.state.queue).toHaveLength(2);
  });

  it("blocajul este prelungit cu 30 de secunde înaintea fiecărei trimiteri și eliberat la final", async () => {
    const pages = [{ url: `${SITE}/preturi`, revision: "2026-12-26" }];
    const w = world(["none", 200, 200, 200], { queue: 250 });
    const r = await w.run(pages);
    expect(r).toEqual({ sent: 250, staticSent: 1, status: 200 });
    expect(INDEXNOW_LOCK_MS).toBe(30_000);
    // Fiecare trimitere pleacă după propria prelungire a blocajului, iar blocajul nu expiră nicio clipă pe parcurs.
    expect(w.state.posts.map((p) => p.at)).toEqual([START, START + 12_000, START + 13_000, START + 14_000]);
    expect(w.state.lockWrites.slice(0, -1)).toEqual(w.state.posts.map((p) => iso(p.at + 30_000)));
    expect(w.state.lockWrites.at(-1)).toBe(iso(START + 15_000));
    expect(w.state.posts.map((p) => p.body.urlList.length)).toEqual([1, 1, 200, 50]);
  });
});
