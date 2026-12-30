/**
 * Cât urcă robotul lui Habi ca să nu stea peste o bară lipită jos (bara de salvare a unui formular).
 * Barele se marchează cu `data-bottom-save-bar`; regula e pură, ca să poată fi testată fără browser.
 * Se compară locul barei de pe ecran cu locul de odihnă al robotului: o bară care a rămas mai sus,
 * la capătul paginii, nu îl mai ridică.
 */
export const BUBBLE_GAP = 12;
export const SAVE_BAR_SELECTOR = "[data-bottom-save-bar]";

export type StuckBar = {
  left: number;
  right: number;
  /** Marginea de sus a barei, pe ecran. */
  top: number;
  height: number;
  /** Bara e lipită (sticky/fixed) la lățimea asta; una din fluxul paginii nu contează. */
  stuck: boolean;
};

/** Locul robotului pe ecran când nimic nu îl ridică. */
export type RestBox = { left: number; right: number; top: number; bottom: number };

/** Distanța minimă dintre marginea de jos a ecranului și marginea de jos a robotului; 0 = locul obișnuit. */
export function bubbleLift(rest: RestBox, bars: readonly StuckBar[], viewportHeight: number): number {
  let lift = 0;
  for (const bar of bars) {
    if (!bar.stuck || bar.height <= 0) continue;
    if (bar.right <= rest.left || bar.left >= rest.right) continue;
    if (bar.top >= rest.bottom || bar.top + bar.height <= rest.top - BUBBLE_GAP) continue;
    lift = Math.max(lift, viewportHeight - bar.top + BUBBLE_GAP);
  }
  return Math.round(lift);
}

export function measureBars(root: ParentNode = document): StuckBar[] {
  return [...root.querySelectorAll<HTMLElement>(SAVE_BAR_SELECTOR)].map((el) => {
    const rect = el.getBoundingClientRect();
    const position = getComputedStyle(el).position;
    return { left: rect.left, right: rect.right, top: rect.top, height: rect.height, stuck: position === "sticky" || position === "fixed" };
  });
}
