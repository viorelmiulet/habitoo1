import { useLayoutEffect, useRef, type ReactNode } from "react";
import { prefersReducedMotion } from "./use-in-view-once";

/**
 * Replays the short `.page-in` entrance whenever `pageKey` (the pathname) changes, without
 * remounting the page: layouts keep their state. Wraps only the page content, never fixed
 * elements such as the sidebar or the assistant bubble.
 */
export function PageTransition({ pageKey, children }: { pageKey: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const first = useRef(true);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || prefersReducedMotion()) return;
    if (first.current) {
      first.current = false;
      el.classList.add("page-in");
      return;
    }
    el.classList.remove("page-in");
    void el.offsetWidth; // restart the animation
    el.classList.add("page-in");
  }, [pageKey]);

  return (
    <div ref={ref} data-page-transition className="space-y-6">
      {children}
    </div>
  );
}
