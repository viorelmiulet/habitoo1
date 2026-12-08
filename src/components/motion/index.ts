export { Reveal } from "./Reveal";
export { CountUp } from "./CountUp";
export { Stagger } from "./Stagger";
export { DrawLine } from "./DrawLine";
export { PageTransition } from "./PageTransition";
export { StatValue } from "./StatValue";
export { StatusButton, STATUS_CONFIRM_MS } from "./StatusButton";

/** Lists animate only their first rows; the rest appear at once (large lists must not wait). */
export const ANIMATED_ROWS = 12;
/** Class for the row at `index`: the shared entrance for the first rows, nothing after. */
export function rowIn(index: number): string | undefined {
  return index < ANIMATED_ROWS ? "anim-in" : undefined;
}
export { PulseBadge, useFlipBoard, useFlipList, useFreshKeys, useIncreaseTick, useMovedInto } from "./live-list";
export { TYPED_MAX_MS, typedDuration, typedVisible, typedWords, useTypedText } from "./typed-text";
export { VoiceWave } from "./VoiceWave";
export { SuccessCheck, useSuccessMarks } from "./SuccessCheck";
export { SwapText } from "./SwapText";
