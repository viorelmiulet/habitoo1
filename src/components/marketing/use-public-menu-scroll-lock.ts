import { useEffect } from "react";

/** Fixed-body locking also prevents background rubber-banding on iOS Safari. */
export function usePublicMenuScrollLock(open: boolean) {
  useEffect(() => {
    if (!open) return;
    const { scrollX, scrollY } = window;
    const body = document.body;
    const properties = ["position", "top", "left", "width"] as const;
    const saved = properties.map((property) => ({
      property,
      value: body.style.getPropertyValue(property),
      priority: body.style.getPropertyPriority(property),
    }));
    // Radix's scroll lock sets body position: relative !important.
    body.style.setProperty("position", "fixed", "important");
    body.style.top = `${-scrollY}px`;
    body.style.left = `${-scrollX}px`;
    body.style.width = "100%";

    return () => {
      for (const { property, value, priority } of saved) {
        if (value) body.style.setProperty(property, value, priority);
        else body.style.removeProperty(property);
      }
      // Restore immediately even if the public page uses smooth scrolling.
      const html = document.documentElement;
      const behavior = html.style.getPropertyValue("scroll-behavior");
      const priority = html.style.getPropertyPriority("scroll-behavior");
      html.style.setProperty("scroll-behavior", "auto", "important");
      window.scrollTo(scrollX, scrollY);
      if (behavior) html.style.setProperty("scroll-behavior", behavior, priority);
      else html.style.removeProperty("scroll-behavior");
    };
  }, [open]);
}