import { useEffect, useState } from "react";

/** True once the page is scrolled: the public header then turns into the floating pill (desktop, by CSS). */
export function useHeaderPill(threshold = 24): boolean {
  const [pill, setPill] = useState(false);

  useEffect(() => {
    const update = () => setPill(window.scrollY > threshold);
    update();
    window.addEventListener("scroll", update, { passive: true });
    return () => window.removeEventListener("scroll", update);
  }, [threshold]);

  return pill;
}
