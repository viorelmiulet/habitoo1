import { useEffect, useRef, useState, type ReactNode } from "react";
import { LoaderCircle } from "lucide-react";
import { Button, type ButtonProps } from "@/components/ui/button";
import { SuccessCheck } from "./SuccessCheck";

/** How long the confirmation tick stays after a successful save. */
export const STATUS_CONFIRM_MS = 1500;

/**
 * A save/publish button that shows its own progress: a spinner with `pendingLabel` while
 * `pending`, then the shared `<SuccessCheck>` for 1.5s when the action ended without error.
 */
export function StatusButton({
  pending,
  failed = false,
  pendingLabel = "Se salvează…",
  children,
  disabled,
  ...props
}: Omit<ButtonProps, "asChild"> & {
  pending: boolean;
  /** The last run ended in error: no confirmation tick. */
  failed?: boolean;
  pendingLabel?: string;
  children: ReactNode;
}) {
  const wasPending = useRef(false);
  const [confirmed, setConfirmed] = useState(false);

  useEffect(() => {
    if (pending) {
      wasPending.current = true;
      setConfirmed(false);
      return;
    }
    if (!wasPending.current) return;
    wasPending.current = false;
    if (failed) return;
    setConfirmed(true);
    const timer = setTimeout(() => setConfirmed(false), STATUS_CONFIRM_MS);
    return () => clearTimeout(timer);
  }, [pending, failed]);

  return (
    <Button {...props} disabled={disabled || pending} data-status={pending ? "pending" : confirmed ? "done" : "idle"}>
      {pending ? (
        <>
          <LoaderCircle className="status-spin" aria-hidden />
          {pendingLabel}
        </>
      ) : confirmed ? (
        <>
          <SuccessCheck className="size-4" />
          {children}
        </>
      ) : (
        children
      )}
    </Button>
  );
}
