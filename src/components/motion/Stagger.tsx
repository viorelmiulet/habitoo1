import { Children, cloneElement, isValidElement, type CSSProperties, type ReactNode } from "react";
import { STAGGER_STEP_MS } from "./tokens";

/**
 * Gives each child element a growing `--delay` (70ms apart), read by `.anim-in`, `<Reveal>` and
 * `<DrawLine>`. Children must pass `style` on to their DOM element.
 */
export function Stagger({
  children,
  step = STAGGER_STEP_MS,
  start = 0,
  className,
}: {
  children: ReactNode;
  step?: number;
  start?: number;
  className?: string;
}) {
  let index = 0;
  return (
    <div className={className}>
      {Children.toArray(children).map((child) => {
        if (!isValidElement<{ style?: CSSProperties }>(child)) return child;
        const delay = `${start + index * step}ms`;
        index += 1;
        return cloneElement(child, { style: { ...child.props.style, "--delay": delay } as CSSProperties });
      })}
    </div>
  );
}
