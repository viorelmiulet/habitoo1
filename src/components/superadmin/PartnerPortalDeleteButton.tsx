import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Trash2 } from "lucide-react";
import { deletePartnerPortal, getPartnerPortalDeletionSummary } from "@/lib/partner-api/admin.functions";
import { isBuiltinPortal, PORTAL_DELETE_SUMMARY_LABELS, type PartnerPortalDeletionSummary } from "@/lib/partner-api/portal-delete";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { toast } from "@/components/ui/sonner";

const ROWS = Object.keys(PORTAL_DELETE_SUMMARY_LABELS) as (keyof PartnerPortalDeletionSummary)[];

/** Only portals created from SuperAdmin get the button; portals integrated in code render nothing. */
export function PartnerPortalDeleteButton({ portal, onDeleted }: { portal: { slug: string; display_name: string }; onDeleted: () => void }) {
  const [open, setOpen] = useState(false), [typed, setTyped] = useState("");
  const readSummary = useServerFn(getPartnerPortalDeletionSummary), remove = useServerFn(deletePartnerPortal);
  const summary = useQuery({ queryKey: ["superadmin", "partner-portal-deletion", portal.slug], queryFn: () => readSummary({ data: { slug: portal.slug } }), enabled: open, staleTime: 0, gcTime: 0 });
  const erase = useMutation({
    mutationFn: () => remove({ data: { slug: portal.slug, confirmation: typed } }),
    onSuccess: result => {
      setOpen(false); setTyped(""); onDeleted();
      if (result.logo_removed) toast.success(`Portalul ${portal.display_name} a fost șters definitiv.`);
      else toast.warning(`Portalul ${portal.display_name} a fost șters, dar logo-ul nu a putut fi eliminat din storage.`);
    },
    onError: error => toast.error(error instanceof Error && error.message ? error.message : "Portalul nu a putut fi șters."),
  });
  if (isBuiltinPortal(portal.slug)) return null;
  const matches = typed === portal.slug, inputId = `delete-portal-${portal.slug}`;
  return <>
    <Button variant="ghost" size="icon" className="text-destructive hover:text-destructive" aria-label={`Șterge definitiv ${portal.display_name}`} title="Șterge definitiv" onClick={() => { setTyped(""); setOpen(true); }}><Trash2 /></Button>
    <AlertDialog open={open} onOpenChange={next => { if (!next && !erase.isPending) { setOpen(false); setTyped(""); } }}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Ștergi definitiv {portal.display_name}?</AlertDialogTitle>
          <AlertDialogDescription>Portalul dispare din index, din feeduri și din lista de portaluri a anunțurilor. Leadurile deja primite, jurnalul de audit și jurnalul de cereri API rămân. Acțiunea nu poate fi anulată.</AlertDialogDescription>
        </AlertDialogHeader>
        {summary.isError ? <p role="alert" className="text-sm text-destructive">Rezumatul ștergerii nu poate fi încărcat.</p>
          : summary.data ? <dl className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1 rounded-md border p-3 text-sm">{ROWS.map(key => <div key={key} className="contents"><dt className="text-muted-foreground">{PORTAL_DELETE_SUMMARY_LABELS[key]}</dt><dd className="text-right font-semibold tabular-nums">{summary.data[key]}</dd></div>)}</dl>
          : <p className="text-sm text-muted-foreground">Se încarcă ce se va șterge…</p>}
        <div className="space-y-2">
          <Label htmlFor={inputId}>Tastează <code className="font-mono">{portal.slug}</code> pentru confirmare</Label>
          <Input id={inputId} value={typed} autoComplete="off" autoCapitalize="none" spellCheck={false} onChange={e => setTyped(e.target.value)} />
        </div>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={erase.isPending}>Renunță</AlertDialogCancel>
          <Button variant="destructive" disabled={!matches || !summary.data || erase.isPending} onClick={() => erase.mutate()}>{erase.isPending ? "Se șterge…" : "Șterge definitiv"}</Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </>;
}
