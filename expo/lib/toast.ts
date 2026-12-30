// Rules of the short confirmation and error messages (SA3), without interface: the queue, how long a message stays,
// where it stands and its colours. No React Native imports: `bun test` runs this file. The one component that draws
// them is components/ui/Toast.tsx.

export type ToastKind = "info" | "error";
export type ToastAction = { label: string; onPress: () => void };

export type ToastOptions = {
  /** The whole message; it is shown on as many lines as it needs. */
  message: string;
  /** `error` stays until it is closed or until the next action; `info` (the default) leaves by itself. */
  kind?: ToastKind;
  /** A way back, such as „Anulează”. */
  action?: ToastAction;
  /** Milliseconds on screen for an `info` message; by default it follows the length of the text. */
  duration?: number;
};

/** `duration: null` = stays until closed. */
export type ToastItem = { id: number; message: string; kind: ToastKind; action?: ToastAction; duration: number | null };
export type ToastSnapshot = { item: ToastItem | null; waiting: number; leaving: boolean };

export const TOAST_MIN_MS = 4000;
export const TOAST_ACTION_MIN_MS = 6000;
export const TOAST_MAX_MS = 15000;
/** Reading time: a start-up second and 65 ms a character, about 180 words a minute in Romanian. */
export const TOAST_START_MS = 1000;
export const TOAST_MS_PER_CHAR = 65;
/** A message that a newer one replaces still stays this long, so it can be read. */
export const TOAST_MIN_HOLD_MS = 1200;
/** The gap between a message and whatever stands under it: the bottom bar, fixed buttons, the keyboard. */
export const TOAST_GAP = 8;
export const TOAST_CLOSE = "Închide";
/** A host inside a window waits this long before drawing: the window may be closing in the same step. */
export const TOAST_WINDOW_WAIT_MS = 120;

/** How long a message stays: by its length, never under the minimum; an error does not leave by itself. */
export function toastDuration(options: ToastOptions): number | null {
  if (options.kind === "error") return null;
  if (options.duration !== undefined) return options.duration;
  const floor = options.action ? TOAST_ACTION_MIN_MS : TOAST_MIN_MS;
  const spoken = options.message.trim().length + (options.action ? options.action.label.length : 0);
  return Math.min(TOAST_MAX_MS, Math.max(floor, TOAST_START_MS + spoken * TOAST_MS_PER_CHAR));
}

/** What the screen reader says. */
export function toastSpoken(item: Pick<ToastItem, "message" | "kind" | "action">): string {
  const body = item.kind === "error" ? `Eroare. ${item.message}` : item.message;
  return item.action ? `${body} Buton: ${item.action.label}.` : body;
}

/**
 * Distance from the bottom edge of the screen to the bottom edge of the message. `clearance` is what the bottom bar or
 * the fixed buttons of the shown screen claimed, counted from the safe-area edge; an open keyboard pushes those up
 * with it, so its height is added, never taken instead.
 */
export function toastBottom(at: { inset: number; clearance: number; keyboard: number; gap?: number }): number {
  return Math.max(0, at.keyboard) + Math.max(0, at.inset) + Math.max(0, at.clearance) + (at.gap ?? TOAST_GAP);
}

type Tokens = { secondary: string; foreground: string; plate: string; destructive: string };
export type ToastColors = { surface: string; text: string; accent: string; danger: string; line: string };

/**
 * Opaque, from the theme: the navy plate with its light lettering in the light appearance, the raised step with the
 * theme's lettering in the dark one. Brass marks the action and the dark appearance's red marks an error on both.
 */
export function toastColors(
  scheme: "light" | "dark",
  palette: Record<"light" | "dark", Tokens>,
  brand: { brass: string; onPlate: string },
  chrome: Record<"light" | "dark", { line: string }>,
): ToastColors {
  const danger = palette.dark.destructive;
  if (scheme === "dark") return { surface: palette.dark.secondary, text: palette.dark.foreground, accent: brand.brass, danger, line: chrome.dark.line };
  return { surface: palette.light.plate, text: brand.onPlate, accent: brand.brass, danger, line: palette.light.plate };
}

function luminance(hex: string): number {
  const value = hex.replace("#", "");
  const channel = (at: number) => {
    const c = parseInt(value.slice(at, at + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(0) + 0.7152 * channel(2) + 0.0722 * channel(4);
}
/** WCAG contrast of two opaque `#rrggbb` colours. */
export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

// ───── the one queue ─────

let snapshot: ToastSnapshot = { item: null, waiting: 0, leaving: false };
const queue: ToastItem[] = [];
const listeners = new Set<() => void>();
let nextId = 1;
/** When the message on screen got there. */
let since = 0;

function publish(next: Partial<ToastSnapshot>, now = Date.now()) {
  if (next.item && next.item !== snapshot.item) since = now;
  snapshot = { ...snapshot, ...next, waiting: queue.length };
  for (const notify of listeners) notify();
}
export function subscribeToasts(notify: () => void) {
  listeners.add(notify);
  return () => {
    listeners.delete(notify);
  };
}
export const readToasts = () => snapshot;

/** Shows a message, or queues it behind the one on screen; a message identical to the one on screen or last in the queue is not repeated. */
function show(options: ToastOptions): number {
  const kind = options.kind ?? "info";
  const last = queue[queue.length - 1] ?? (snapshot.leaving ? null : snapshot.item);
  if (last && last.message === options.message && last.kind === kind && !options.action && !last.action) return last.id;
  const item: ToastItem = { id: nextId++, message: options.message, kind, action: options.action, duration: toastDuration(options) };
  if (snapshot.item) {
    queue.push(item);
    publish({});
  } else {
    publish({ item, leaving: false });
  }
  return item.id;
}

/** An error: stays until closed, until the next message or until the user moves to another screen. */
function error(message: string): number {
  return show({ message, kind: "error" });
}

/** Closes the message on screen, or the one with `id` wherever it is in the queue. */
function dismiss(id?: number) {
  if (snapshot.item && (id === undefined || snapshot.item.id === id)) {
    if (!snapshot.leaving) publish({ leaving: true });
    return;
  }
  const at = queue.findIndex((q) => q.id === id);
  if (at >= 0) {
    queue.splice(at, 1);
    publish({});
  }
}

/**
 * The user went on (opened another screen): an error on screen has been seen and leaves; a confirmation keeps its
 * time. An error raised a moment ago belongs to this very step (a failed save that also closes its screen) and stays.
 */
function acted(now = Date.now()) {
  if (snapshot.item?.kind === "error" && now - since >= TOAST_MIN_HOLD_MS) dismiss(snapshot.item.id);
}

/** Called by the component once the message has left the screen. */
export function toastGone(id: number) {
  if (snapshot.item?.id !== id) return;
  publish({ item: queue.shift() ?? null, leaving: false });
}

export const toast = { show, error, dismiss, acted };

/** For tests only. */
export function resetToasts() {
  queue.length = 0;
  snapshot = { item: null, waiting: 0, leaving: false };
  nextId = 1;
  since = 0;
  hosts.length = 0;
}

// ───── where it is drawn ─────
// A window opened over the app (a confirmation with a reason, a contract step) covers the root; the host mounted
// last, inside that window, is the one that draws, so a message is never hidden behind it and never drawn twice.

const hosts: object[] = [];
const hostListeners = new Set<() => void>();
function hostsChanged() {
  for (const notify of hostListeners) notify();
}
export function claimToastHost(host: object) {
  hosts.push(host);
  hostsChanged();
  return () => {
    const at = hosts.indexOf(host);
    if (at >= 0) hosts.splice(at, 1);
    hostsChanged();
  };
}
export function subscribeToastHosts(notify: () => void) {
  hostListeners.add(notify);
  return () => {
    hostListeners.delete(notify);
  };
}
export const topToastHost = () => hosts[hosts.length - 1] ?? null;
