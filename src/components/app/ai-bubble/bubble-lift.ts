/**
 * Cât urcă bula lui Habi ca să nu stea peste o bară lipită jos (bara de salvare a unui formular).
 * Barele se marchează cu `data-bottom-save-bar`; regula e pură, ca să poată fi testată fără browser.
 */
export const BUBBLE_GAP = 12;
export const SAVE_BAR_SELECTOR = "[data-bottom-save-bar]";

export type StuckBar = {
  left: number;
  right: number;
  height: number;
  /** Distanța la care bara se lipește de marginea de jos a ecranului. */
  bottomOffset: number;
  /** Bara e lipită (sticky/fixed) la lățimea asta; una din fluxul paginii nu contează. */
  stuck: boolean;
};

/** Distanța minimă dintre marginea de jos a ecranului și marginea de jos a bulei; 0 = poziția obișnuită. */
export function bubbleLift(bubble: { left: number; right: number }, bars: readonly StuckBar[]): number {
  let lift = 0;
  for (const bar of bars) {
    if (!bar.stuck || bar.height <= 0) continue;
    if (bar.right <= bubble.left || bar.left >= bubble.right) continue;
    lift = Math.max(lift, bar.bottomOffset + bar.height + BUBBLE_GAP);
  }
  return Math.round(lift);
}

export function measureBars(root: ParentNode = document): StuckBar[] {
  return [...root.querySelectorAll<HTMLElement>(SAVE_BAR_SELECTOR)].map((el) => {
    const rect = el.getBoundingClientRect();
    const style = getComputedStyle(el);
    const offset = Number.parseFloat(style.bottom);
    return {
      left: rect.left,
      right: rect.right,
      height: rect.height,
      bottomOffset: Number.isFinite(offset) ? offset : 0,
      stuck: style.position === "sticky" || style.position === "fixed",
    };
  });
}
