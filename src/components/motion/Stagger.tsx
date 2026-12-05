import { Children, cloneElement, isValidElement, type CSSProperties, type ReactNode } from "react";
import { STAGGER_STEP_MS } from "./tokens";

/**
 * Gives each child element a growing `--delay` (70ms apart), read by `.anim-in`, `<Reveal>` and
 * `<DrawLine>`. Children must pass `style` on to their DOM element. `cycle` restarts the count
 * every N children, for grids whose rows scroll in one after another.
 */
export function Stagger({
  children,
  as: Tag = "div",
  step = STAGGER_STEP_MS,
  start = 0,
  cycle,
  className,
}: {
  children: ReactNode;
  as?: "div" | "ul" | "ol";
  step?: number;
  start?: number;
  cycle?: number;
  className?: string;
}) {
  let index = 0;
  return (
    <Tag className={className}>
      {Children.toArray(children).map((child) => {
        if (!isValidElement<{ style?: CSSProperties }>(child)) return child;
        const delay = `${start + (cycle ? index % cycle : index) * step}ms`;
        index += 1;
        return cloneElement(child, { style: { ...child.props.style, "--delay": delay } as CSSProperties });
      })}
    </Tag>
  );
}
