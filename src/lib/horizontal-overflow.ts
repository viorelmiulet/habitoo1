export interface HorizontalScrollMetrics {
  scrollWidth: number;
  clientWidth: number;
  scrollLeft: number;
}

/** Arată dacă mai există conținut de derulat spre dreapta, cu toleranță pentru poziții fracționare. */
export function hasRightOverflow(element: HorizontalScrollMetrics): boolean {
  return element.scrollWidth - element.clientWidth - element.scrollLeft > 1;
}
