/** Ce citesc turul și ghidurile de pagină din ecran. */

export function isOnScreen(el: Element): boolean {
  const rect = el.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
}

/** Primul element vizibil care se potrivește; `null` când lipsește la acest utilizator sau pe acest ecran. */
export function visibleTarget(selector: string | undefined): HTMLElement | null {
  if (!selector) return null;
  try {
    return Array.from(document.querySelectorAll<HTMLElement>(selector)).find(isOnScreen) ?? null;
  } catch {
    return null;
  }
}

/** O fereastră, un meniu sau un ghid deschis: Habi nu pornește și nu propune nimic peste ele. */
export function windowOpen(): boolean {
  return Array.from(document.querySelectorAll('[role="dialog"], [role="alertdialog"], [role="menu"], [data-guide]')).some(
    (el) => !el.closest("[data-habi-tour-layer]") && el.getAttribute("data-state") !== "closed",
  );
}
