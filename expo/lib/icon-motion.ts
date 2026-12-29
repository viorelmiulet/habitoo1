// The motion of the approved model, as numbers: each drawing's own movement (the model's `m-*` classes), the press,
// the first entrance and the rise of rows. Durations and curves are the model's. No React Native imports: the rules
// run under `bun test`, and the functions marked "worklet" also run on the phone's UI thread.

export type IconMotion = "pop" | "ring" | "spin" | "up" | "l" | "r" | "grow" | "clap" | "draw";

/** CSS `ease`, the model's curve wherever it names none, and `ease-out`. */
export const EASE = [0.25, 0.1, 0.25, 1] as const;
export const EASE_OUT = [0, 0, 0.58, 1] as const;

/** A CSS cubic-bezier timing function: the progress at the time fraction `x`. */
export function cubicBezier(x1: number, y1: number, x2: number, y2: number, x: number): number {
  "worklet";
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const cx = 3 * x1;
  const bx = 3 * (x2 - x1) - cx;
  const ax = 1 - cx - bx;
  const cy = 3 * y1;
  const by = 3 * (y2 - y1) - cy;
  const ay = 1 - cy - by;
  let t = x;
  for (let i = 0; i < 8; i++) {
    const error = ((ax * t + bx) * t + cx) * t - x;
    if (Math.abs(error) < 1e-5) break;
    const slope = (3 * ax * t + 2 * bx) * t + cx;
    if (Math.abs(slope) < 1e-6) break;
    t -= error / slope;
  }
  t = Math.min(1, Math.max(0, t));
  return ((ay * t + by) * t + cy) * t;
}

/** What a moving part looks like at one moment: shifts in grid units, a turn in degrees, scales, and how much of a drawn line is still hidden (1 none of it shown, 0 all). */
export interface IconPose {
  tx: number;
  ty: number;
  rotate: number;
  scaleX: number;
  scaleY: number;
  hidden: number;
}

// Each motion as the model's keyframes: [time fraction, tx, ty, rotate, scaleX, scaleY, hidden].
type Frame = readonly [number, number, number, number, number, number, number];
const REST: Frame = [0, 0, 0, 0, 1, 1, 0];
const at = (time: number, change: Partial<Record<"tx" | "ty" | "rotate" | "scale" | "scaleY" | "hidden", number>>): Frame => [
  time,
  change.tx ?? 0,
  change.ty ?? 0,
  change.rotate ?? 0,
  change.scale ?? 1,
  change.scaleY ?? change.scale ?? 1,
  change.hidden ?? 0,
];

/** The model's `m-*` animations: how long each lasts, in ms, and its frames. `spin` alone eases out. */
export const ICON_MOTIONS: Record<IconMotion, { duration: number; easeOut: boolean; frames: readonly Frame[] }> = {
  pop: { duration: 550, easeOut: false, frames: [REST, at(0.4, { scale: 1.35, rotate: 12 }), at(1, {})] },
  ring: { duration: 600, easeOut: false, frames: [REST, at(0.25, { rotate: 17 }), at(0.5, { rotate: -14 }), at(0.75, { rotate: 8 }), at(1, {})] },
  spin: { duration: 600, easeOut: true, frames: [REST, at(1, { rotate: 360 })] },
  up: { duration: 550, easeOut: false, frames: [REST, at(0.4, { ty: -4 }), at(1, {})] },
  l: { duration: 550, easeOut: false, frames: [REST, at(0.45, { tx: -3.5 }), at(1, {})] },
  r: { duration: 550, easeOut: false, frames: [REST, at(0.45, { tx: 3.5 }), at(1, {})] },
  grow: { duration: 600, easeOut: false, frames: [at(0, { scaleY: 0.15 }), at(0.7, { scaleY: 1.12 }), at(1, {})] },
  clap: { duration: 500, easeOut: false, frames: [REST, at(0.4, { rotate: -24 }), at(1, {})] },
  draw: { duration: 700, easeOut: false, frames: [at(0, { hidden: 1 }), at(1, {})] },
};

/** The longest of them: a drawing's clock runs from 0 to this, and rests there. */
export const ICON_MOTION_END = 700;

/** The pose of a part `ms` after its drawing was set in motion; at rest before 0 and once its motion is over. */
export function iconPose(motion: IconMotion, ms: number): IconPose {
  "worklet";
  const spec = ICON_MOTIONS[motion];
  const frames = spec.frames;
  const time = ms / spec.duration;
  // Before it starts and once it is over the part is as drawn, as in CSS, whatever its last frame says (a full turn).
  let from: Frame = REST;
  let to: Frame = REST;
  let part = 1;
  if (time >= 0 && time < 1) {
    for (let i = 1; i < frames.length; i++) {
      const a = frames[i - 1] as Frame;
      const b = frames[i] as Frame;
      if (time <= b[0]) {
        from = a;
        to = b;
        const span = b[0] - a[0];
        const local = span > 0 ? (time - a[0]) / span : 1;
        part = spec.easeOut ? cubicBezier(0, 0, 0.58, 1, local) : cubicBezier(0.25, 0.1, 0.25, 1, local);
        break;
      }
    }
  }
  return {
    tx: from[1] + (to[1] - from[1]) * part,
    ty: from[2] + (to[2] - from[2]) * part,
    rotate: from[3] + (to[3] - from[3]) * part,
    scaleX: from[4] + (to[4] - from[4]) * part,
    scaleY: from[5] + (to[5] - from[5]) * part,
    hidden: from[6] + (to[6] - from[6]) * part,
  };
}

/** The press on an icon: its tile shrinks to this in `PRESS_MS`, on the model's default curve. */
export const PRESS_SCALE = 0.86;
export const PRESS_MS = 180;

/** The icons' entrance at the app's first opening: each comes `step` ms after the one before, from below, small and clear. */
export const ENTER = { duration: 500, step: 38, rise: 16, scale: 0.6, curve: [0.2, 1.5, 0.4, 1] } as const;

/** The rows of an opened screen: each rises `rise` points and clears, `step` ms after the one before, the first after `wait`. */
export const ROW_RISE = { duration: 450, step: 60, wait: 120, rise: 22, rows: 8 } as const;

/** When the icon at `index` starts to come in, in ms. */
export function enterDelay(index: number): number {
  return Math.max(0, index) * ENTER.step;
}

/** When the row at `index` starts to rise, in ms; rows past the first few come with the last of them. */
export function rowDelay(index: number): number {
  return Math.min(Math.max(0, index), ROW_RISE.rows - 1) * ROW_RISE.step + ROW_RISE.wait;
}

/**
 * Whether anything moves at all: nothing under the phone's „Reducere mișcare”. `first` is whether this is the first
 * time (the app's first opening for the icons, a list's first load for its rows).
 */
export function mayMove(reduceMotion: boolean, first = true): boolean {
  return !reduceMotion && first;
}
