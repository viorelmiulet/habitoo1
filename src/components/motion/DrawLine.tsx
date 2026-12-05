import type { CSSProperties } from "react";
import { cn } from "@/lib/utils";
import { phaseClass, useInViewOnce } from "./use-in-view-once";

/**
 * A small SVG line chart that draws itself once, left to right. The reveal is a pair of opposite
 * transforms (no stroke or size animation); the server render shows the finished line.
 * The line takes the current text colour.
 */
export function DrawLine({
  path,
  viewBox = "0 0 100 40",
  strokeWidth = 2,
  delay,
  immediate = false,
  title,
  className,
  style,
}: {
  /** SVG path data, drawn inside `viewBox`. */
  path: string;
  viewBox?: string;
  strokeWidth?: number;
  /** Milliseconds before drawing starts. */
  delay?: number;
  /** Draws from the server HTML, by CSS alone, instead of waiting to be seen (above-the-fold decoration). */
  immediate?: boolean;
  /** Describes the chart to screen readers; without it the chart is decorative. */
  title?: string;
  className?: string;
  style?: CSSProperties;
}) {
  const { ref, phase } = useInViewOnce<HTMLSpanElement>({ includeVisible: true });
  const merged = delay === undefined ? style : ({ ...style, "--delay": `${delay}ms` } as CSSProperties);

  return (
    <span
      ref={ref}
      data-motion={immediate ? "in" : phase}
      className={cn("draw-line", immediate ? "draw-line--in" : phaseClass(phase, "draw-line--in"), className)}
      style={merged}
    >
      <span className="draw-line__mover">
        <svg
          className="draw-line__inner"
          viewBox={viewBox}
          fill="none"
          preserveAspectRatio="none"
          {...(title ? { role: "img", "aria-label": title } : { "aria-hidden": true })}
        >
          <path
            d={path}
            stroke="currentColor"
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
      </span>
    </span>
  );
}
