// Rules of the „Astăzi” screen without interface: what Acasă used to show about the day. No React Native imports:
// they run under `bun test`.
import { isSameDay, nextViewing, type Viewing } from "./schedule";

export const TODAY_TITLE = "Astăzi";
export const VIEWING_TICKED = "Vizionare bifată";
export const VIEWING_UNDO = "Anulează";
export const VIEWING_NOT_SAVED = "Vizionarea nu a putut fi salvată";

export interface TodayParts {
  /** The viewing on the plate: the next one not done, today or later. */
  next: Viewing | undefined;
  /** The rest of today, without the one on the plate. */
  rest: Viewing[];
  /** Whether everything in `rest` is still ahead: the list is then „Mai târziu azi”, otherwise „Programul de azi”. */
  allAhead: boolean;
  /** Whether today has any viewing at all, done or not. */
  hasToday: boolean;
  /** How many viewings today has: the figure „vizionări azi” of Acasă. */
  count: number;
}

export function todayParts(viewings: readonly Viewing[], now: Date): TodayParts {
  const next = nextViewing(viewings, now);
  const all = viewings.filter((v) => isSameDay(v.at, now));
  const rest = all.filter((v) => v.id !== next?.id);
  return { next, rest, allAhead: rest.every((v) => !v.done && v.at.getTime() >= now.getTime()), hasToday: all.length > 0, count: all.length };
}

export interface TickDeps {
  setViewingDone: (id: string, done: boolean) => Promise<unknown>;
  /** Shows a short message, with an action when there is one. */
  show: (toast: { message: string; kind?: "error"; action?: { label: string; onPress: () => void } }) => void;
  /** The CRM's sentence for a failure, or the fallback. */
  problemText: (error: unknown, fallback: string) => string;
}

/**
 * Ticks a viewing as done, or clears the tick. A tick is saved at once and offers „Anulează”, which clears it again;
 * clearing shows nothing; a failure says so in the CRM's words.
 */
export function tickViewing(id: string, done: boolean, deps: TickDeps): Promise<void> {
  return deps
    .setViewingDone(id, done)
    .then(() => {
      if (!done) return;
      deps.show({ message: VIEWING_TICKED, action: { label: VIEWING_UNDO, onPress: () => void deps.setViewingDone(id, false).catch(() => undefined) } });
    })
    .catch((error: unknown) => deps.show({ message: deps.problemText(error, VIEWING_NOT_SAVED), kind: "error" }));
}
