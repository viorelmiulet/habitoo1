// HR2 on the phone: the same rules as the site (the file is a byte-for-byte copy), checked with the phone's shapes.
// No network and no AI: the stream is simulated. Invented data only.
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

import { answered, asked, type HabiTurn } from "./habi";
import {
  createHabiEventReader, encodeHabiEvent, HABI_DROPPED_MESSAGE, HABI_LIVE_START, HABI_STATUS_START, habiEventBytes, habiLiveAfter, plainStreamText, runHabiStream,
  savedHabiAnswer, type HabiStreamDeps, type HabiStreamEvent,
} from "./habi-stream";

const turn = (content: string): HabiTurn => ({ entries: [{ content, warnings: [], note: null, copyable: false }], conversationId: "99999999-8888-4777-8666-555555555555", approval: null, approvalTouched: true, error: null, opens: null });
async function* lines(list: (HabiStreamEvent | "drop")[]): AsyncGenerator<Uint8Array> {
  for (const item of list) {
    if (item === "drop") throw new Error("legătura a căzut");
    yield habiEventBytes(item);
  }
}
function deps(over: Partial<HabiStreamDeps<HabiTurn>>) {
  const shown: HabiStreamEvent[] = [];
  const count = { legacy: 0, saved: 0 };
  const base: HabiStreamDeps<HabiTurn> = {
    open: async () => ({ status: 200, chunks: lines([]) }),
    legacy: async () => { count.legacy += 1; return turn("calea veche"); },
    saved: async () => { count.saved += 1; return null; },
    wait: async () => undefined,
    stopped: () => false,
    onEvent: (event) => { shown.push(event); },
  };
  return { deps: { ...base, ...over }, shown, count };
}

test("copia este aceeași cu a site-ului și nu aduce nimic din afară", () => {
  const phone = readFileSync(new URL("./habi-stream.ts", import.meta.url), "utf8");
  expect(phone).toBe(readFileSync(new URL("../../src/lib/ai/assistant/habi-stream.ts", import.meta.url), "utf8"));
  expect(phone).not.toMatch(/^import /m);
});

test("bucăți care taie un caracter cu diacritice dau același text", () => {
  const wire = new TextEncoder().encode(encodeHabiEvent({ t: "text", d: "Ștefănuță din Florești, județul Cluj" }) + encodeHabiEvent({ t: "status", text: "Mă uit la activități…" }));
  for (const size of [1, 2, 3, 5]) {
    const got: HabiStreamEvent[] = [];
    const reader = createHabiEventReader((event) => { got.push(event); });
    for (let at = 0; at < wire.length; at += size) reader.push(wire.slice(at, at + size));
    reader.end();
    expect(got).toEqual([{ t: "text", d: "Ștefănuță din Florești, județul Cluj" }, { t: "status", text: "Mă uit la activități…" }]);
  }
});

test("în locul bulei goale: starea, apoi textul simplu, fără semne și cu legătura după nume", () => {
  let live = HABI_LIVE_START;
  expect(live.status).toBe(HABI_STATUS_START);
  live = habiLiveAfter(live, { t: "status", text: "Mă uit la lead-uri…" });
  expect(plainStreamText(live.text)).toBe("");
  live = habiLiveAfter(live, { t: "text", d: "Lead: [Ana Pop](/app/leads?lead=aaaa" });
  expect(live.status).toBeNull();
  expect(plainStreamText(live.text)).toBe("Lead: Ana Pop");
  live = habiLiveAfter(live, { t: "text", d: "aaaa-bbbb) este **priori" });
  expect(plainStreamText(live.text)).toBe("Lead: Ana Pop este priori");
  live = habiLiveAfter(live, { t: "text", d: "tar**." });
  expect(plainStreamText(live.text)).toBe("Lead: Ana Pop este prioritar.");
});

test("server vechi: aplicația folosește operația de până acum, o singură dată", async () => {
  for (const status of [404, 501]) {
    const d = deps({ open: async () => ({ status, chunks: null }) });
    expect(await runHabiStream(d.deps)).toEqual({ kind: "done", result: turn("calea veche"), via: "legacy" });
    expect(d.count).toEqual({ legacy: 1, saved: 0 });
  }
});

test("fluxul întreg: rezultatul are forma operației, deci conversația se completează la fel", async () => {
  const d = deps({ open: async () => ({ status: 200, chunks: lines([{ t: "status", text: "Mă uit la lead-uri…" }, { t: "text", d: "Ai două." }, { t: "done", result: turn("Ai două.") }]) }) });
  const outcome = await runHabiStream(d.deps);
  expect(outcome).toEqual({ kind: "done", result: turn("Ai două."), via: "stream" });
  expect(d.count).toEqual({ legacy: 0, saved: 0 });
  const thread = answered(asked([], "Ce lead-uri am?"), outcome.kind === "done" ? outcome.result : turn(""));
  expect(thread.map((row) => [row.mine, row.content])).toEqual([[true, "Ce lead-uri am?"], [false, "Ai două."]]);
});

test("legătură căzută: întâi răspunsul salvat; dacă nu există, eroarea, fără a doua întrebare", async () => {
  let tries = 0;
  const found = deps({ open: async () => ({ status: 200, chunks: lines([{ t: "text", d: "Ai" }, "drop"]) }), saved: async () => { tries += 1; return tries < 2 ? null : turn("Ai două."); } });
  expect(await runHabiStream(found.deps)).toEqual({ kind: "done", result: turn("Ai două."), via: "saved" });
  expect(found.count.legacy).toBe(0);
  const none = deps({ open: async () => ({ status: 200, chunks: lines(["drop"]) }) });
  expect(await runHabiStream(none.deps)).toEqual({ kind: "failed", message: HABI_DROPPED_MESSAGE });
  expect(none.count.legacy).toBe(0);
});

test("„Oprește”: nimic căutat, nimic retrimis", async () => {
  let stopped = false;
  const d = deps({ open: async () => ({ status: 200, chunks: (async function* () { yield habiEventBytes({ t: "text", d: "Ai " }); stopped = true; throw new Error("închis"); })() }), stopped: () => stopped });
  expect(await runHabiStream(d.deps)).toEqual({ kind: "stopped" });
  expect(d.count).toEqual({ legacy: 0, saved: 0 });
});

test("răspunsul salvat citit din conversație: merge și cu un server care nu trimite marcajele", () => {
  const rows = [{ id: "1", mine: true, content: "Ce lead-uri am?" }, { id: "2", mine: false, content: "Ai două." }];
  expect(savedHabiAnswer(rows, "Ce lead-uri am?")).toEqual({ content: "Ai două.", failed: false, stopped: false });
  expect(savedHabiAnswer([rows[0]!, { id: "intrerupt-1", mine: false, content: "Nu am apucat să răspund" }], "Ce lead-uri am?")).toBeNull();
});

test("apelul direct la server stă într-un singur fișier, iar ecranul trece numai prin store", () => {
  const screen = readFileSync(new URL("../app/habi.tsx", import.meta.url), "utf8");
  expect(screen).not.toMatch(/fetch\(|habi-stream-phone|api\.gen/);
  expect(screen).toContain("streamHabi(");
  const phone = readFileSync(new URL("./habi-stream-phone.ts", import.meta.url), "utf8");
  expect(phone).toContain('from "expo/fetch"');
  // Fără cheie, fără alt drum spre date: numai fluxul și oprirea lui.
  expect(phone).not.toMatch(/supabase\.from|supabase\.rpc|api[-_]?key/i);
});
