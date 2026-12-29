import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "@/components/ui/sonner";
import { supabase } from "@/integrations/supabase/client";
import {
  CONTACT_DELETE_FINAL,
  CONTACT_DELETE_KEEPS,
  blockedReason,
  deleteOutcome,
  deleteTotals,
  linkLines,
  needsTypedCount,
  parseDeleteLinks,
  parseDeleteResult,
  typedCountMatches,
  typedCountPrompt,
  type ContactDeleteResult,
} from "@/lib/contact-delete";
import { countLabel } from "@/lib/developments/resync-view";
import { toastError } from "@/lib/errors";

/** Citirile care arată contacte: lista, numărătorile ei și fișa. */
export const CONTACT_QUERY_KEYS = [["contacts"], ["contacts-meta"], ["contacts-lead-counts"], ["contact"]] as const;

/**
 * CT1: fereastra dinaintea ștergerii. Arată ce este legat de contactele alese, contractele nefinalizate care opresc
 * ștergerea și, la peste 10 contacte, cere scrierea numărului lor. Drepturile se verifică în baza de date.
 */
export function ContactDeleteDialog({ ids, names, open, onOpenChange, onDone }: {
  ids: string[];
  /** Numele contactelor alese, pentru cele care nu se pot șterge. */
  names: Record<string, string>;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDone?: (result: ContactDeleteResult) => void;
}) {
  const queryClient = useQueryClient();
  const [typed, setTyped] = useState("");
  useEffect(() => { if (open) setTyped(""); }, [open]);
  const one = ids.length === 1;

  const preview = useQuery({
    queryKey: ["contact-delete-preview", ids],
    enabled: open && ids.length > 0,
    staleTime: 0,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("contact_delete_preview", { _ids: ids });
      if (error) throw error;
      return parseDeleteLinks(data);
    },
  });
  const rows = preview.data ?? [];
  const totals = deleteTotals(rows);
  const blocked = rows.filter((row) => row.blocking);
  const deletable = totals.contacts - totals.blocked;
  const typedNeeded = needsTypedCount(ids.length);

  const remove = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.rpc("delete_contacts", { _ids: ids, ...(typedNeeded ? { _confirm_count: Number(typed.trim()) } : {}) });
      if (error) throw error;
      return parseDeleteResult(data);
    },
    onSuccess: (result) => {
      for (const queryKey of CONTACT_QUERY_KEYS) void queryClient.invalidateQueries({ queryKey });
      const outcome = deleteOutcome(result, ids.length);
      toast[outcome.tone](outcome.message);
      onOpenChange(false);
      onDone?.(result);
    },
    onError: (error: Error) => toastError(error),
  });

  const ready = preview.isSuccess && deletable > 0 && (!typedNeeded || typedCountMatches(typed, ids.length));
  return (
    <AlertDialog open={open} onOpenChange={(next) => { if (!remove.isPending) onOpenChange(next); }}>
      <AlertDialogContent data-testid="contact-delete-dialog" className="max-h-[90dvh] overflow-y-auto">
        <AlertDialogHeader>
          <AlertDialogTitle>{one ? "Ștergi contactul?" : `Ștergi ${countLabel(ids.length, "contact", "contacte")}?`}</AlertDialogTitle>
          <AlertDialogDescription>{CONTACT_DELETE_FINAL}</AlertDialogDescription>
        </AlertDialogHeader>
        {preview.isLoading ? <p className="text-sm text-muted-foreground">Se numără legăturile…</p> : null}
        {preview.isError ? <p role="alert" className="text-sm text-destructive">Legăturile nu au putut fi citite. Închide fereastra și încearcă din nou.</p> : null}
        {preview.isSuccess ? (
          <div className="space-y-4 text-sm">
            <div>
              <p className="font-medium">{one ? "Legat de acest contact:" : "Legat de contactele alese:"}</p>
              <dl data-testid="contact-delete-links" className="mt-2 grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1">
                {linkLines(totals).map((line) => (
                  <div key={line.label} className="contents">
                    <dt className="text-muted-foreground">{line.label}</dt>
                    <dd className="text-right font-medium tabular-nums">{line.value}</dd>
                  </div>
                ))}
              </dl>
              <p className="mt-2 text-xs text-muted-foreground">{CONTACT_DELETE_KEEPS}</p>
            </div>
            {blocked.length > 0 ? (
              <div data-testid="contact-delete-blocked" className="space-y-2 rounded-md border border-border p-3">
                <p className="font-medium">
                  {one ? "Contactul nu poate fi șters acum." : `${countLabel(blocked.length, "contact nu se șterge", "contacte nu se șterg")}; restul se șterg.`}
                </p>
                <ul className="max-h-40 space-y-2 overflow-y-auto text-xs">
                  {blocked.map((row) => row.blocking ? (
                    <li key={row.contactId} className="break-words">
                      {one ? null : <span className="font-medium">{names[row.contactId] ?? "Contact"}: </span>}
                      {blockedReason(row.blocking)}{" "}
                      <Link to="/app/contracts/$id" params={{ id: row.blocking.id }} className="underline underline-offset-2">Deschide contractul</Link>
                    </li>
                  ) : null)}
                </ul>
              </div>
            ) : null}
            {typedNeeded && deletable > 0 ? (
              <div className="space-y-1">
                <Label htmlFor="contact-delete-count">{typedCountPrompt(ids.length)}</Label>
                <Input id="contact-delete-count" inputMode="numeric" autoComplete="off" value={typed} onChange={(event) => setTyped(event.target.value)} />
              </div>
            ) : null}
          </div>
        ) : null}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={remove.isPending}>{preview.isSuccess && deletable === 0 ? "Închide" : "Anulează"}</AlertDialogCancel>
          {preview.isSuccess && deletable === 0 ? null : (
            <Button type="button" variant="destructive" disabled={!ready || remove.isPending} onClick={() => remove.mutate()}>
              {remove.isPending ? "Se șterge…" : one || !preview.isSuccess ? "Șterge definitiv" : `Șterge definitiv ${countLabel(deletable, "contact", "contacte")}`}
            </Button>
          )}
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
