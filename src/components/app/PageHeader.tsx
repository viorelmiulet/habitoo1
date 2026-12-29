import type { ReactNode } from "react";
import { Link, type LinkProps } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { cn } from "@/lib/utils";
import { HbIcon } from "@/components/icons/HbIcon";
import { usePageGlyph } from "@/components/app/AppShell";

/**
 * Antet de pagină standard: (link înapoi) · eyebrow · titlu · descriere ·
 * meta (badge-uri) · acțiuni. Compatibil cu utilizarea existentă
 * `<PageHeader title description actions />`.
 */
export function PageHeader({
  title,
  description,
  actions,
  eyebrow,
  meta,
  backTo,
  backLabel = "Înapoi",
  className,
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  /** Text mic deasupra titlului (ex. „Proprietate · RF-1001”). */
  eyebrow?: ReactNode;
  /** Rând de badge-uri / informații scurte sub titlu. */
  meta?: ReactNode;
  backTo?: LinkProps["to"];
  backLabel?: string;
  className?: string;
}) {
  // Paginile din meniu își arată desenul lângă titlu, ca în model; fișele (cu „Înapoi”) nu.
  const menuGlyph = usePageGlyph();
  const glyph = backTo ? null : menuGlyph;
  return (
    <div className={cn("flex flex-col gap-3", className)}>
      {backTo ? (
        <Link
          to={backTo}
          className="inline-flex w-fit items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="size-3.5" /> {backLabel}
        </Link>
      ) : null}
      <div className="flex flex-col gap-x-6 gap-y-3 sm:flex-row sm:items-center sm:justify-between">
        <div className={cn("min-w-0 sm:flex-1", glyph && "flex items-center gap-4")}>
          {glyph ? <HbIcon glyph={glyph} go className="max-sm:hidden" /> : null}
          <div className="min-w-0">
          {eyebrow ? (
            <p className="mb-1 text-[11px] font-semibold text-navy-muted uppercase">
              {eyebrow}
            </p>
          ) : null}
          <h1 className="hb-h1 text-balance break-words">{title}</h1>
          {description ? (
            <p className="mt-[3px] max-w-2xl text-[15px] text-muted-foreground">{description}</p>
          ) : null}
          {meta ? <div className="mt-2.5 flex flex-wrap items-center gap-2">{meta}</div> : null}
          </div>
        </div>
        {actions ? <div className="flex w-full min-w-0 flex-wrap items-center gap-2 [&>*]:max-w-full sm:w-auto sm:justify-end">{actions}</div> : null}
      </div>
    </div>
  );
}
