/**
 * Cât Habi arată ceva (turul sau ghidul unei pagini), pagina de dedesubt nu primește apăsări sau taste:
 * nimic nu se salvează, nu se trimite și nu se șterge. Focusul rămâne în replică.
 */
import { useCallback, useEffect, useRef, type RefObject } from "react";

export function useTourGuard(options: {
  on: boolean;
  layerRef: RefObject<HTMLElement | null>;
  sayRef: RefObject<HTMLElement | null>;
  /** Se schimbă la fiecare replică nouă: focusul intră în ea. */
  focusKey: string;
  onEscape: () => void;
  onNext: () => void;
  onPrev: () => void;
  /** Apăsarea pe o opțiune din meniu sau din bara de sus, în afara replicii. */
  onOption?: (key: string) => void;
}) {
  const { on, layerRef, sayRef, focusKey } = options;
  const handlers = useRef(options);
  handlers.current = options;

  const focusSay = useCallback(() => {
    const say = sayRef.current;
    if (!say) return;
    const target = say.querySelector<HTMLElement>("input") ?? say.querySelector<HTMLElement>("[data-primary]") ?? say.querySelector<HTMLElement>("button");
    target?.focus({ preventScroll: true });
  }, [sayRef]);
  useEffect(() => {
    if (on) focusSay();
  }, [focusKey, focusSay, on]);

  useEffect(() => {
    if (!on) return;
    const inside = (target: EventTarget | null) => target instanceof Node && !!layerRef.current?.contains(target);
    const block = (event: Event) => {
      if (inside(event.target)) return;
      event.preventDefault();
      event.stopPropagation();
      if (event.type !== "click" || !(event.target instanceof Element)) return;
      const optionKey = event.target.closest<HTMLElement>("[data-tour-key]")?.getAttribute("data-tour-key");
      if (optionKey) handlers.current.onOption?.(optionKey);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        handlers.current.onEscape();
        return;
      }
      if (event.key === "Tab") {
        const items = Array.from(sayRef.current?.querySelectorAll<HTMLElement>("button, input, a[href]") ?? []).filter((el) => !el.hasAttribute("disabled"));
        const first = items[0];
        const last = items[items.length - 1];
        if (!first || !last) return;
        const active = document.activeElement;
        event.stopPropagation();
        if (!inside(active)) {
          event.preventDefault();
          first.focus({ preventScroll: true });
        } else if (event.shiftKey && active === first) {
          event.preventDefault();
          last.focus({ preventScroll: true });
        } else if (!event.shiftKey && active === last) {
          event.preventDefault();
          first.focus({ preventScroll: true });
        }
        return;
      }
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return;
      if (!inside(event.target)) {
        // Tastele nu ajung la pagina de dedesubt.
        event.stopPropagation();
        if (event.key === "Enter" || event.key === " ") event.preventDefault();
      }
      if (event.key === "ArrowRight") {
        event.preventDefault();
        handlers.current.onNext();
      } else if (event.key === "ArrowLeft") {
        event.preventDefault();
        handlers.current.onPrev();
      }
    };
    const onFocus = (event: FocusEvent) => {
      if (!inside(event.target)) focusSay();
    };
    const mouse = ["pointerdown", "mousedown", "click", "dblclick", "contextmenu"] as const;
    for (const type of mouse) window.addEventListener(type, block, true);
    window.addEventListener("keydown", onKey, true);
    document.addEventListener("focusin", onFocus);
    return () => {
      for (const type of mouse) window.removeEventListener(type, block, true);
      window.removeEventListener("keydown", onKey, true);
      document.removeEventListener("focusin", onFocus);
    };
  }, [focusSay, layerRef, on, sayRef]);
}
