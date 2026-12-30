/* eslint-disable prettier/prettier -- one file, copied byte for byte between the site and the phone app */
/**
 * Habi's answer as it is written (HR2): the wire format between server and screen, and what the screen does when the
 * stream stops, drops or is not there at all. Pure and without imports: `expo/lib/habi-stream.ts` is a byte-for-byte
 * copy of this file (a test compares them), because the phone app cannot import from `src/`.
 */

/** One line of the stream. `status` = what Habi is doing, in our own words; `text` = the next piece of the answer. */
export type HabiStreamEvent =
  | { t: "status"; text: string }
  | { t: "text"; d: string }
  /** What was shown so far is not the answer (the model went on to read data, or the attempt restarts). */
  | { t: "reset" }
  /** The whole turn, in the shape the non-streaming path returns. Always the last line. */
  | { t: "done"; result: unknown }
  | { t: "error"; message: string };

export const HABI_STREAM_PATH = "/api/public/habi/stream";
export const HABI_STOP_PATH = "/api/public/habi/stop";
export const HABI_STREAM_TYPE = "application/x-ndjson";

/** Shown at once after sending, before the server says anything. */
export const HABI_STATUS_START = "Mă gândesc…";
export const HABI_STATUS_DROPPED = "Legătura s-a întrerupt. Caut răspunsul…";
export const HABI_DROPPED_MESSAGE = "Legătura s-a întrerupt înainte ca răspunsul să ajungă. Întrebarea ta este salvată.";
export const HABI_STOPPED_NOTE = "Răspuns oprit.";
export const HABI_STOPPED_EMPTY = "Ai oprit răspunsul înainte ca Habi să scrie ceva.";
export const HABI_RETRY_LABEL = "Încearcă din nou";
export const HABI_STOP_LABEL = "Oprește";

/** How long the screen looks for the saved answer after a dropped connection. */
export const HABI_SAVED_TRIES = 8;
export const HABI_SAVED_WAIT_MS = 2500;

// Declared here because the phone app compiles without the browser's type library; both runtimes have them.
type ByteDecoder = { decode(input?: Uint8Array, options?: { stream?: boolean }): string };
declare const TextDecoder: { new (label?: string): ByteDecoder };
declare const TextEncoder: { new (): { encode(input: string): Uint8Array } };

/** One event as the bytes of its line. */
export function habiEventBytes(event: HabiStreamEvent): Uint8Array {
  return new TextEncoder().encode(encodeHabiEvent(event));
}

export function encodeHabiEvent(event: HabiStreamEvent): string {
  return `${JSON.stringify(event)}\n`;
}

function asEvent(value: unknown): HabiStreamEvent | null {
  if (value === null || typeof value !== "object") return null;
  const row = value as Record<string, unknown>;
  if (row["t"] === "status" && typeof row["text"] === "string") return { t: "status", text: row["text"] };
  if (row["t"] === "text" && typeof row["d"] === "string") return { t: "text", d: row["d"] };
  if (row["t"] === "reset") return { t: "reset" };
  if (row["t"] === "done") return { t: "done", result: row["result"] };
  if (row["t"] === "error" && typeof row["message"] === "string") return { t: "error", message: row["message"] };
  return null;
}

/**
 * Turns the bytes of the stream into events. Pieces may cut a line, or a letter with diacritics, anywhere: the decoder
 * keeps the unfinished bytes and the reader keeps the unfinished line until the rest arrives.
 */
export function createHabiEventReader(onEvent: (event: HabiStreamEvent) => void): { push: (bytes: Uint8Array) => void; end: () => void } {
  const decoder = new TextDecoder("utf-8");
  let buffer = "";
  const line = (raw: string) => {
    const text = raw.trim();
    if (text === "") return;
    try {
      const event = asEvent(JSON.parse(text));
      if (event) onEvent(event);
    } catch {
      /* A line that is not ours is skipped. */
    }
  };
  const drain = () => {
    let at = buffer.indexOf("\n");
    while (at >= 0) {
      line(buffer.slice(0, at));
      buffer = buffer.slice(at + 1);
      at = buffer.indexOf("\n");
    }
  };
  return {
    push(bytes) {
      buffer += decoder.decode(bytes, { stream: true });
      drain();
    },
    end() {
      buffer += decoder.decode();
      drain();
      line(buffer);
      buffer = "";
    },
  };
}

/** What the screen shows while the answer is being written. */
export type HabiLive = { status: string | null; text: string };
export const HABI_LIVE_START: HabiLive = { status: HABI_STATUS_START, text: "" };

export function habiLiveAfter(live: HabiLive, event: HabiStreamEvent): HabiLive {
  if (event.t === "status") return { ...live, status: event.text };
  if (event.t === "text") return { status: null, text: live.text + event.d };
  if (event.t === "reset") return { status: live.status ?? HABI_STATUS_START, text: "" };
  return live;
}

/**
 * The growing text, without the half-written marks at its end, so nothing jumps when the rest arrives: a link shows its
 * name until its address is complete, an unclosed bold mark and a lone list mark wait for their text.
 */
export function stableStreamText(text: string): string {
  let out = text;
  // "[Nume](/app/lea" → "Nume"; "[Num" → "Num".
  out = out.replace(/\[([^\]\n]*)\]\([^)\n]*$/, "$1");
  out = out.replace(/\[([^\]\n]*)\]?$/, "$1");
  // A single "*" at the very end may be the first half of "**".
  out = out.replace(/(^|[^*])\*$/, "$1");
  // An odd number of "**": the last one has no pair yet.
  const marks = out.match(/\*\*/g)?.length ?? 0;
  if (marks % 2 === 1) {
    const at = out.lastIndexOf("**");
    out = out.slice(0, at) + out.slice(at + 2);
  }
  // A list mark alone on the last line has no text yet.
  out = out.replace(/(^|\n)[ \t]*(?:[-•]|\d+\.)?[ \t]*$/, "$1");
  return out;
}

/** The same text as the phone shows it: plain, a link by its name only. */
export function plainStreamText(text: string): string {
  return stableStreamText(text)
    .replace(/\[([^\]\n]+)\]\((?:[^()\n]|\([^()\n]*\))*\)/g, "$1")
    .replace(/\*\*([^*\n]+)\*\*/g, "$1")
    .replace(/^#{1,6}\s+/gm, "");
}

/** Whether new text should pull the view down: only when the reader is already at the end. */
export function habiFollows(distanceFromEnd: number): boolean {
  return distanceFromEnd <= 48;
}

export type HabiStreamOpen = { status: number; chunks: AsyncIterable<Uint8Array> | null };

export type HabiStreamDeps<R> = {
  /** Opens the stream. Throws when the server could not be reached. */
  open: () => Promise<HabiStreamOpen>;
  /** The path installed apps use: one request, the whole answer at the end. */
  legacy: () => Promise<R>;
  /** The answer saved for this question, if the server finished it; `null` while there is none. */
  saved: () => Promise<R | null>;
  wait: (ms: number) => Promise<void>;
  /** True once the user pressed „Oprește”. */
  stopped: () => boolean;
  onEvent: (event: HabiStreamEvent) => void;
};

export type HabiStreamOutcome<R> =
  | { kind: "done"; result: R; via: "stream" | "legacy" | "saved" }
  /** The user stopped it: what is on screen stays, marked as stopped. */
  | { kind: "stopped" }
  /** Nothing to show: the error, with „Încearcă din nou”. The question is not sent twice. */
  | { kind: "failed"; message: string };

/**
 * One turn. The stream when it works; the old path when the server has no stream (an older server) or refuses to open
 * it; and after a connection dropped midway, the saved answer, never a second question.
 */
export async function runHabiStream<R>(deps: HabiStreamDeps<R>): Promise<HabiStreamOutcome<R>> {
  let opened: HabiStreamOpen;
  try {
    opened = await deps.open();
  } catch {
    if (deps.stopped()) return { kind: "stopped" };
    return { kind: "done", result: await deps.legacy(), via: "legacy" };
  }
  if (opened.status !== 200 || !opened.chunks) {
    if (deps.stopped()) return { kind: "stopped" };
    return { kind: "done", result: await deps.legacy(), via: "legacy" };
  }

  let done: { result: R } | null = null;
  let failed: string | null = null;
  const reader = createHabiEventReader((event) => {
    if (event.t === "done") done = { result: event.result as R };
    else if (event.t === "error") failed = event.message;
    else deps.onEvent(event);
  });
  try {
    for await (const chunk of opened.chunks) {
      reader.push(chunk);
      if (done || failed) break;
    }
    reader.end();
  } catch {
    /* The connection dropped: decided below. */
  }
  const finished = done as { result: R } | null;
  if (finished) return { kind: "done", result: finished.result, via: "stream" };
  if (failed !== null) return { kind: "failed", message: failed };
  if (deps.stopped()) return { kind: "stopped" };

  // The stream ended without its last line. The server goes on and saves the answer: ask for it, do not ask again.
  deps.onEvent({ t: "status", text: HABI_STATUS_DROPPED });
  for (let attempt = 0; attempt < HABI_SAVED_TRIES; attempt += 1) {
    if (deps.stopped()) return { kind: "stopped" };
    try {
      const result = await deps.saved();
      if (result !== null) return { kind: "done", result, via: "saved" };
    } catch {
      /* Still offline: try again. */
    }
    if (attempt < HABI_SAVED_TRIES - 1) await deps.wait(HABI_SAVED_WAIT_MS);
  }
  return { kind: "failed", message: HABI_DROPPED_MESSAGE };
}

/** A row of the saved conversation, as both screens read it. */
export type HabiSavedRow = { id: string; mine: boolean; content: string; failed?: boolean | undefined; stopped?: boolean | undefined };

/**
 * What the server saved after this question: the answer, the error shown in its place, or the text written before a
 * stop. `null` while nothing was saved yet (the notice a screen shows for an old unanswered question is not a save).
 */
export function savedHabiAnswer(rows: readonly HabiSavedRow[], question: string): { content: string; failed: boolean; stopped: boolean } | null {
  let asked = -1;
  for (let index = rows.length - 1; index >= 0; index -= 1) {
    const row = rows[index];
    if (row && row.mine && row.content.trim() === question.trim()) {
      asked = index;
      break;
    }
  }
  if (asked < 0) return null;
  const answer = rows.slice(asked + 1).find((row) => !row.mine && !row.id.startsWith("intrerupt-"));
  return answer ? { content: answer.content, failed: answer.failed === true, stopped: answer.stopped === true } : null;
}
