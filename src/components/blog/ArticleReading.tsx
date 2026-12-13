import { useEffect, useRef, useState } from "react";
import { prefersReducedMotion } from "@/components/motion/use-in-view-once";
import { tocHeading } from "@/lib/marketing/blog-aeo";

/** Runs `measure` now and, at most once per frame, on every scroll, resize or change of page height. */
function onScrollFrame(measure: () => void): () => void {
  let frame = 0;
  const schedule = () => {
    if (!frame) frame = requestAnimationFrame(() => { frame = 0; measure(); });
  };
  measure();
  window.addEventListener("scroll", schedule, { passive: true });
  window.addEventListener("resize", schedule);
  // Late images change the page height without a scroll event.
  const sizes = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(schedule);
  sizes?.observe(document.body);
  return () => {
    sizes?.disconnect();
    cancelAnimationFrame(frame);
    window.removeEventListener("scroll", schedule);
    window.removeEventListener("resize", schedule);
  };
}

/** How much of `rect` has been read: 0 when its top reaches the top of the screen, 1 when its end is on screen. */
export function readingProgress(rect: { top: number; height: number }, viewport: number): number {
  const distance = rect.height - viewport;
  if (distance <= 0) return rect.top <= 0 ? 1 : 0;
  return Math.min(1, Math.max(0, -rect.top / distance));
}

/**
 * Reading progress for the enclosing `<article>`: a fixed bar whose fill is scaled through
 * `--progress` (transform only, written straight to the element, no re-render). Decorative.
 */
export function ReadingBar() {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const bar = ref.current;
    const article = bar?.closest("article");
    if (!bar || !article || prefersReducedMotion()) return;
    return onScrollFrame(() => {
      bar.style.setProperty("--progress", readingProgress(article.getBoundingClientRect(), window.innerHeight).toFixed(4));
    });
  }, []);
  return <span ref={ref} aria-hidden className="read-bar"><span className="read-bar__fill" /></span>;
}

/** Headings count as reached once they pass this distance from the top (clears the fixed header). */
export const TOC_OFFSET_PX = 120;

/** The last heading that has passed the offset; none before the first one. */
export function currentHeading(tops: readonly { id: string; top: number }[], offset = TOC_OFFSET_PX): string | null {
  let current: string | null = null;
  for (const item of tops) if (item.top <= offset) current = item.id;
  return current;
}

/** A heading that already starts with its own number („1. ”, „12. ”) is listed without the automatic one. */
export function hasOwnNumber(text: string): boolean { return /^\d+\.\s/.test(text); }

/** The article's table of contents; marks the section being read once the page is live. */
export function ArticleToc({ toc }: { toc: readonly { id: string; text: string }[] }) {
  const [current, setCurrent] = useState<string | null>(null);
  useEffect(() => {
    if (!toc.length) return;
    return onScrollFrame(() => {
      const tops = toc.flatMap((item) => {
        const el = document.getElementById(item.id);
        return el ? [{ id: item.id, top: el.getBoundingClientRect().top }] : [];
      });
      setCurrent(currentHeading(tops));
    });
  }, [toc]);
  if (!toc.length) return null;
  return (
    <nav aria-label="Cuprins" className="article-toc mt-8 rounded-2xl border border-border p-6">
      <p className="font-semibold text-navy">{tocHeading(toc.length)}</p>
      <ol className="mt-3 list-decimal space-y-2 pl-5">
        {toc.map((item) => (
          <li key={item.id} className={hasOwnNumber(item.text) ? "list-none" : undefined}>
            <a className="toc-link text-gold-dark hover:underline" href={`#${item.id}`} {...(current === item.id ? { "aria-current": "location" as const } : {})}>
              {item.text}
            </a>
          </li>
        ))}
      </ol>
    </nav>
  );
}
