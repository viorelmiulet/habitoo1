import type { ReactNode } from "react";
import { Link, type LinkProps } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { cn } from "@/lib/utils";
import { HbIcon } from "@/components/icons/HbIcon";
import { usePageGlyph } from "@/components/app/page-glyph";
import { PageSectionTabs } from "@/components/app/SectionTabs";

/**
 * Antetul unic al paginilor, după funcția `head` din modelul aprobat: iconița mare a funcției,
 * titlul, o linie scurtă și acțiunile în dreapta (butonul principal devine auriu prin `.hb-hd-x`).
 * Fișele (cu „Înapoi”) păstrează eyebrow și meta, fără iconiță. Filele paginii (Contacte, Cereri…) stau sub titlu.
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
    <div className={cn("hb-hdw flex flex-col gap-3", className)}>
      {backTo ? (
        <Link
          to={backTo}
          className="inline-flex w-fit items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="size-3.5" /> {backLabel}
        </Link>
      ) : null}
      <div className="hb-hd">
        {glyph ? <HbIcon glyph={glyph} go /> : null}
        <div>
          {eyebrow ? (
            <p className="mb-1 text-[11px] font-semibold text-navy-muted uppercase">
              {eyebrow}
            </p>
          ) : null}
          <h1 className="hb-h1 text-balance break-words">{title}</h1>
          {description ? <p className="hb-hd-sub">{description}</p> : null}
          {meta ? <div className="mt-2.5 flex flex-wrap items-center gap-2">{meta}</div> : null}
        </div>
        {actions ? <div className="hb-hd-x">{actions}</div> : null}
      </div>
      <PageSectionTabs />
    </div>
  );
}
