import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useId, useState } from "react";
import { ChevronDown, Copy } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { countLabel } from "@/lib/developments/resync-view";
import { cn } from "@/lib/utils";

export type CopyOf = { id: string; reference: string | null };
export type CopiedIn = { copyId: string; developmentId: string; developmentName: string | null };

/** „Copiat într-un ansamblu”, „Copiat în 10 ansambluri”, „Copiat în 20 de ansambluri”. */
export function copiedInLabel(count: number): string {
  return count === 1 ? "Copiat într-un ansamblu" : `Copiat în ${countLabel(count, "ansamblu", "ansambluri")}`;
}

/** Peste atâtea ansambluri lista extinsă derulează în interior. */
export const COPIED_IN_VISIBLE = 8;

/**
 * „Copie a {ref}” pe copie; pe original, un singur buton „Copiat în N ansambluri” care
 * extinde sub el lista ansamblurilor, fiecare cu link spre copia din acel ansamblu.
 */
export function CloneMarks({ copyOf, copiedIn = [], defaultOpen = false }: {
  copyOf?: CopyOf | null; copiedIn?: CopiedIn[];
  /** Lista este restrânsă implicit; `true` doar pentru previzualizări. */
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const listId = useId();
  if (!copyOf && !copiedIn.length) return null;
  return (
    <div className="mt-1 min-w-0 text-xs" data-testid="clone-marks">
      <div className="flex flex-wrap items-center gap-1.5">
        {copyOf ? (
          <span className="text-muted-foreground">
            Copie a{" "}
            <Link to="/app/properties/$id" params={{ id: copyOf.id }} className="font-mono text-primary hover:underline">
              {copyOf.reference ?? "original"}
            </Link>
          </span>
        ) : null}
        {copiedIn.length ? (
          <button
            type="button"
            aria-expanded={open}
            aria-controls={listId}
            // Apăsarea nu deschide proprietatea și nu bifează rândul sau cardul din jur.
            onClick={(event) => { event.preventDefault(); event.stopPropagation(); setOpen((value) => !value); }}
            onKeyDown={(event) => event.stopPropagation()}
            className="inline-flex min-h-11 items-center gap-1 rounded-full font-medium text-foreground outline-hidden hover:text-primary focus-visible:ring-3 focus-visible:ring-ring sm:min-h-0"
          >
            <span className="inline-flex items-center gap-1 rounded-full border border-border px-2 py-0.5">
              <Copy className="size-3" aria-hidden />
              {copiedInLabel(copiedIn.length)}
              <ChevronDown className={cn("size-3 transition-transform", open && "rotate-180")} aria-hidden />
            </span>
          </button>
        ) : null}
      </div>
      {copiedIn.length && open ? (
        <ul
          id={listId}
          aria-label="Ansamblurile în care este copiat anunțul"
          onClick={(event) => event.stopPropagation()}
          className={cn(
            "mt-1 divide-y divide-border rounded-[10px] border border-border bg-card",
            copiedIn.length > COPIED_IN_VISIBLE && "max-h-[352px] overflow-y-auto overscroll-contain sm:max-h-[288px]",
          )}
        >
          {copiedIn.map((c) => (
            <li key={c.copyId}>
              <Link to="/app/properties/$id" params={{ id: c.copyId }}
                className="flex min-h-11 items-center px-2.5 py-1.5 font-medium break-words text-foreground hover:text-primary sm:min-h-9">
                {c.developmentName || "—"}
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

type Row = { id: string; cloned_from_property_id?: string | null };
/** Încarcă legăturile copie/original pentru rândurile afișate (RLS-ul apelantului). */
export function useCloneLinks(rows: Row[], developmentName: (id: string) => string | null | undefined) {
  const ids = rows.map((r) => r.id);
  const originIds = [...new Set(rows.map((r) => r.cloned_from_property_id).filter((x): x is string => Boolean(x)))];
  const { data } = useQuery({
    queryKey: ["clone-links", ids, originIds],
    enabled: ids.length > 0,
    queryFn: async () => {
      const [copies, origins] = await Promise.all([
        supabase.from("properties").select("id,cloned_from_property_id,development_id").in("cloned_from_property_id", ids).is("deleted_at", null).not("development_id", "is", null),
        originIds.length ? supabase.from("properties").select("id,reference").in("id", originIds) : Promise.resolve({ data: [] as { id: string; reference: string | null }[] }),
      ]);
      return { copies: copies.data ?? [], origins: origins.data ?? [] };
    },
  });
  return (row: Row) => ({
    copyOf: row.cloned_from_property_id
      ? { id: row.cloned_from_property_id, reference: data?.origins.find((o) => o.id === row.cloned_from_property_id)?.reference ?? null }
      : null,
    copiedIn: (data?.copies ?? []).filter((c) => c.cloned_from_property_id === row.id)
      .map((c) => ({ copyId: c.id, developmentId: c.development_id as string, developmentName: developmentName(c.development_id as string) ?? null })),
  });
}
