import { useCallback, useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { STATUS_CONFIRM_MS } from "./StatusButton";

/**
 * The one success confirmation: a tick drawn along its outline like a pen stroke (`stroke-dashoffset`
 * from the path length to 0 — the owner-approved exception to "transform and opacity only", see
 * AGENTS.md) and a ring that expands once, all under a second. It is decorative — the toast
 * or status text next to it carries the message — and takes the current text colour and font size
 * (or a `size-*` class). Under reduced motion the finished tick shows at once.
 */
export function SuccessCheck({ className }: { className?: string }) {
  return (
    <span aria-hidden data-success-check className={cn("success-check", className)}>
      <span className="success-check__ring" />
      <svg className="success-check__svg" viewBox="0 0 24 24" fill="none">
        {/* pathLength={1}: the dash array and offset in the stylesheet are the whole path, whatever its real length. */}
        <path className="success-check__path" pathLength={1} d="M5 12.5l4.5 4.5L19 7.5" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </span>
  );
}

/**
 * Short-lived success marks, one per key: `mark(key)` after an action succeeded, `has(key)` while the
 * confirmation should show (as long as `<StatusButton>` keeps its tick). Never call `mark` on error.
 */
export function useSuccessMarks(ms: number = STATUS_CONFIRM_MS): { has: (key?: string) => boolean; mark: (key?: string) => void } {
  const [marks, setMarks] = useState<Readonly<Record<string, number>>>({});
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  useEffect(() => {
    const pending = timers.current;
    return () => {
      for (const timer of pending.values()) clearTimeout(timer);
    };
  }, []);
  const mark = useCallback(
    (key = "") => {
      setMarks((prev) => ({ ...prev, [key]: (prev[key] ?? 0) + 1 }));
      clearTimeout(timers.current.get(key));
      timers.current.set(
        key,
        setTimeout(() => {
          timers.current.delete(key);
          setMarks(({ [key]: _gone, ...rest }) => rest);
        }, ms),
      );
    },
    [ms],
  );
  return { has: (key = "") => key in marks, mark };
}
